"""Endpoints de inteligencia artificial: auditoría socrática y generación de ejercicios."""

from __future__ import annotations

import json
import os
from typing import Any

from flask import Blueprint, current_app, jsonify, request, session

from services.ai_auditor import ImagenInvalidaError, auditar_resolucion
from services.ai_generator import (
    explicar_paso_algebraico,
    generar_ejemplo_analogo,
    generar_ejemplo_guiado,
    generar_ejercicio_dinamico,
    generar_ejercicio_error,
)
from services.limiter import limiter

api_ai_bp = Blueprint("api_ai", __name__)

LIMITE_EVALUAR = "10 per minute; 60 per day"
LIMITE_GENERACION = "20 per minute; 150 per day"

MAX_CHARS_TEXTO = 4000
MAX_CHARS_ETIQUETA = 200
MAX_INTENTOS_PREVIOS = 10
MAX_CHARS_INTENTO = 1000
MAX_ITEMS_HISTORIAL = 50

MENSAJE_SOLICITUD_INVALIDA = "Revisa los datos enviados e inténtalo de nuevo."
MENSAJE_ERROR_PROVEEDOR = "El servicio de IA no está disponible por ahora. Inténtalo de nuevo en unos minutos."
MENSAJE_ERROR_INTERNO = "Ocurrió un problema inesperado. Inténtalo de nuevo en unos minutos."


class EntradaInvalidaError(ValueError):
    """Entrada fuera de los límites permitidos; su mensaje es seguro para el cliente."""


def _decodificar_lista_json(valor: Any) -> Any:
    """Si valor es un string que representa una lista JSON, lo decodifica sin fallar ante texto plano."""
    if isinstance(valor, str) and valor.strip().startswith("["):
        try:
            return json.loads(valor)
        except json.JSONDecodeError:
            return valor
    return valor


def _obtener_datos_solicitud(detalle_error: str) -> dict[str, Any]:
    """Extrae el diccionario de campos desde JSON o multipart/form-data."""
    if request.is_json:
        json_body = request.get_json(silent=True)
        if not isinstance(json_body, dict):
            raise ValueError(detalle_error)
        return json_body
    return request.form


def _requiere_sesion_para_ia() -> bool:
    """Indica si el entorno exige sesión activa para usar los endpoints de IA."""
    return os.getenv("REQUIRE_AUTH_FOR_AI", "0").strip().lower() in ("1", "true", "yes")


def _bloquear_si_requiere_sesion():
    """Devuelve una respuesta 401 JSON cuando se exige sesión y no existe una activa."""
    if _requiere_sesion_para_ia() and not session.get("username"):
        return (
            jsonify(
                {
                    "error": "No autenticado",
                    "detalle": "Inicia sesión para usar las herramientas de IA.",
                }
            ),
            401,
        )
    return None


def _texto_acotado(
    datos: Any, campo: str, maximo: int = MAX_CHARS_TEXTO
) -> str:
    """Lee un campo de texto y rechaza valores que superen el máximo de caracteres."""
    valor = str(datos.get(campo) or "").strip()
    if len(valor) > maximo:
        raise EntradaInvalidaError(
            f"El campo '{campo}' supera el máximo de {maximo} caracteres."
        )
    return valor


def _validar_intentos_previos(valor: Any) -> Any:
    """Limita cantidad y longitud de los intentos previos enviados por el cliente."""
    if valor is None or valor == "":
        return valor
    if isinstance(valor, list):
        if len(valor) > MAX_INTENTOS_PREVIOS:
            raise EntradaInvalidaError(
                f"El campo 'intentos_previos_ejercicio' admite como máximo {MAX_INTENTOS_PREVIOS} elementos."
            )
        for item in valor:
            largo = len(item) if isinstance(item, str) else len(json.dumps(item, default=str))
            if largo > MAX_CHARS_INTENTO:
                raise EntradaInvalidaError(
                    f"Cada elemento de 'intentos_previos_ejercicio' admite como máximo {MAX_CHARS_INTENTO} caracteres."
                )
        return valor
    if len(str(valor)) > MAX_CHARS_TEXTO:
        raise EntradaInvalidaError(
            f"El campo 'intentos_previos_ejercicio' supera el máximo de {MAX_CHARS_TEXTO} caracteres."
        )
    return valor


def _validar_historial(valor: Any) -> Any:
    """Acota el historial de errores para evitar prompts desproporcionados."""
    if isinstance(valor, list):
        if len(valor) > MAX_ITEMS_HISTORIAL:
            raise EntradaInvalidaError(
                f"El campo 'historial_errores' admite como máximo {MAX_ITEMS_HISTORIAL} elementos."
            )
        if len(json.dumps(valor, default=str)) > MAX_CHARS_TEXTO * 4:
            raise EntradaInvalidaError(
                "El campo 'historial_errores' es demasiado extenso."
            )
        return valor
    if valor is not None and len(str(valor)) > MAX_CHARS_TEXTO * 4:
        raise EntradaInvalidaError("El campo 'historial_errores' es demasiado extenso.")
    return valor


def _responder_error(exc: Exception, contexto: str, mensaje_502: str):
    """Registra la excepción en el servidor y devuelve únicamente mensajes genéricos al cliente."""
    if isinstance(exc, (EntradaInvalidaError, ImagenInvalidaError)):
        return jsonify({"error": "Solicitud inválida", "detalle": str(exc)}), 400
    current_app.logger.exception("Fallo en %s", contexto)
    if isinstance(exc, ValueError):
        return (
            jsonify(
                {"error": "Solicitud inválida", "detalle": MENSAJE_SOLICITUD_INVALIDA}
            ),
            400,
        )
    if isinstance(exc, RuntimeError):
        return (
            jsonify({"error": mensaje_502, "detalle": MENSAJE_ERROR_PROVEEDOR}),
            502,
        )
    return (
        jsonify(
            {
                "error": f"Error interno inesperado en {contexto}",
                "detalle": MENSAJE_ERROR_INTERNO,
            }
        ),
        500,
    )


def _datos_incompletos(detalle: str):
    return jsonify({"error": "Datos incompletos", "detalle": detalle}), 400


@api_ai_bp.post("/api/evaluar")
@limiter.limit(LIMITE_EVALUAR)
def evaluar_resolucion():
    """Recibe desarrollo escrito y/o foto de hoja para auditoría socrática con IA."""
    bloqueo = _bloquear_si_requiere_sesion()
    if bloqueo is not None:
        return bloqueo
    try:
        datos = _obtener_datos_solicitud(
            "Envía un objeto JSON válido o multipart/form-data."
        )

        enunciado = _texto_acotado(datos, "enunciado")
        prerrequisito = _texto_acotado(datos, "prerrequisito", MAX_CHARS_ETIQUETA)
        prerrequisito_id = _texto_acotado(datos, "prerrequisito_id", MAX_CHARS_ETIQUETA)
        texto_usuario = _texto_acotado(datos, "texto_usuario")
        historial_errores = _validar_historial(
            _decodificar_lista_json(datos.get("historial_errores"))
        )
        intentos_previos_ejercicio = _validar_intentos_previos(
            _decodificar_lista_json(datos.get("intentos_previos_ejercicio"))
        )

        imagen_bytes: bytes | None = None
        mime_type: str | None = None

        archivo_foto = request.files.get("foto")
        if archivo_foto is not None and (archivo_foto.filename or "").strip():
            mime_subido = (archivo_foto.mimetype or "").split(";")[0].strip().lower()
            if mime_subido and not (
                mime_subido.startswith("image/")
                or mime_subido == "application/octet-stream"
            ):
                return (
                    jsonify(
                        {
                            "error": "Formato de archivo no permitido",
                            "detalle": "El archivo 'foto' debe ser una imagen válida (JPG, PNG o WEBP).",
                        }
                    ),
                    400,
                )

            imagen_bytes = archivo_foto.read()
            if not imagen_bytes:
                return (
                    jsonify(
                        {
                            "error": "Imagen vacía",
                            "detalle": "El archivo 'foto' adjunto no contiene datos.",
                        }
                    ),
                    400,
                )
            mime_type = mime_subido or None

        if not enunciado:
            return _datos_incompletos("El campo 'enunciado' es obligatorio.")

        if not texto_usuario and imagen_bytes is None:
            return (
                jsonify(
                    {
                        "error": "Evidencia faltante",
                        "detalle": "Debes escribir tu procedimiento en 'texto_usuario' o adjuntar una imagen en 'foto'.",
                    }
                ),
                400,
            )

        resultado = auditar_resolucion(
            enunciado=enunciado,
            prerrequisito=prerrequisito,
            texto_usuario=texto_usuario,
            imagen_bytes=imagen_bytes,
            mime_type=mime_type,
            historial_errores=historial_errores,
            intentos_previos_ejercicio=intentos_previos_ejercicio,
            prerrequisito_id=prerrequisito_id,
        )
        return jsonify(resultado), 200

    except Exception as exc:
        return _responder_error(
            exc, "la evaluación de la resolución", "Error en el servicio de tutoría IA"
        )


@api_ai_bp.post("/api/generar-ejercicio")
@limiter.limit(LIMITE_GENERACION)
def api_generar_ejercicio():
    """Genera un ejercicio dinámico de 3 pasos con Gemini para el tema solicitado."""
    bloqueo = _bloquear_si_requiere_sesion()
    if bloqueo is not None:
        return bloqueo
    try:
        datos = _obtener_datos_solicitud(
            "Envía un objeto JSON válido con 'materia' y 'tema'."
        )

        materia = _texto_acotado(datos, "materia", MAX_CHARS_ETIQUETA)
        tema = _texto_acotado(datos, "tema", MAX_CHARS_ETIQUETA)
        raw_dificultad = (_texto_acotado(datos, "dificultad", 50) or "base").strip().lower()
        dificultad = "desafio" if raw_dificultad in ("desafio", "parcial_fni") else "base"
        historial_errores = _validar_historial(
            _decodificar_lista_json(datos.get("historial_errores"))
        )

        if not materia or not tema:
            return _datos_incompletos("Los campos 'materia' y 'tema' son obligatorios.")

        ejercicio = generar_ejercicio_dinamico(
            materia=materia,
            tema=tema,
            historial_errores=historial_errores,
            dificultad=dificultad,
        )
        return jsonify(ejercicio), 200

    except Exception as exc:
        return _responder_error(
            exc, "la generación del ejercicio", "Error al generar ejercicio dinámico con IA"
        )


@api_ai_bp.post("/api/ejemplo-analogo")
@limiter.limit(LIMITE_GENERACION)
def api_ejemplo_analogo():
    """Genera un ejemplo parecido resuelto paso a paso (andamiaje gratuito)."""
    bloqueo = _bloquear_si_requiere_sesion()
    if bloqueo is not None:
        return bloqueo
    try:
        datos = _obtener_datos_solicitud(
            "Envía un objeto JSON válido con 'materia', 'tema' y 'ejercicio_actual'."
        )

        materia = _texto_acotado(datos, "materia", MAX_CHARS_ETIQUETA)
        tema = _texto_acotado(datos, "tema", MAX_CHARS_ETIQUETA)
        ejercicio_actual = _texto_acotado(datos, "ejercicio_actual")

        if not materia or not tema or not ejercicio_actual:
            return _datos_incompletos(
                "Los campos 'materia', 'tema' y 'ejercicio_actual' son obligatorios."
            )

        ejemplo = generar_ejemplo_analogo(
            materia=materia,
            tema=tema,
            ejercicio_actual=ejercicio_actual,
        )
        return jsonify(ejemplo), 200

    except Exception as exc:
        return _responder_error(
            exc, "la generación del ejemplo análogo", "Error al generar ejemplo análogo con IA"
        )


@api_ai_bp.post("/api/generar-ejercicio-error")
@limiter.limit(LIMITE_GENERACION)
def api_generar_ejercicio_error():
    """Genera un ejercicio focalizado para superar un error concreto del Baúl."""
    bloqueo = _bloquear_si_requiere_sesion()
    if bloqueo is not None:
        return bloqueo
    try:
        datos = _obtener_datos_solicitud(
            "Envía un objeto JSON válido con 'materia', 'tema', 'tipo_error' y 'detalle_error'."
        )

        materia = _texto_acotado(datos, "materia", MAX_CHARS_ETIQUETA)
        tema = _texto_acotado(datos, "tema", MAX_CHARS_ETIQUETA)
        tipo_error = _texto_acotado(datos, "tipo_error", MAX_CHARS_ETIQUETA)
        detalle_error = _texto_acotado(datos, "detalle_error")

        if not tema or not detalle_error:
            return _datos_incompletos(
                "Los campos 'tema' y 'detalle_error' son obligatorios."
            )

        ejercicio = generar_ejercicio_error(
            materia=materia,
            tema=tema,
            tipo_error=tipo_error,
            detalle_error=detalle_error,
        )
        return jsonify(ejercicio), 200

    except Exception as exc:
        return _responder_error(
            exc,
            "la generación del ejercicio correctivo",
            "Error al generar ejercicio correctivo con IA",
        )


@api_ai_bp.post("/api/explicar-paso")
@limiter.limit(LIMITE_GENERACION)
def api_explicar_paso():
    """Explica brevemente qué transformación ocurrió entre dos pasos de un ejemplo guiado."""
    bloqueo = _bloquear_si_requiere_sesion()
    if bloqueo is not None:
        return bloqueo
    try:
        datos = _obtener_datos_solicitud(
            "Envía un objeto JSON válido con 'materia', 'tema', 'paso_anterior' y 'paso_actual'."
        )

        materia = _texto_acotado(datos, "materia", MAX_CHARS_ETIQUETA)
        tema = _texto_acotado(datos, "tema", MAX_CHARS_ETIQUETA)
        paso_anterior = _texto_acotado(datos, "paso_anterior")
        paso_actual = _texto_acotado(datos, "paso_actual")
        explicacion_actual = _texto_acotado(datos, "explicacion_actual")

        if not paso_actual:
            return _datos_incompletos("El campo 'paso_actual' es obligatorio.")

        aclaracion = explicar_paso_algebraico(
            materia=materia,
            tema=tema,
            paso_anterior=paso_anterior,
            paso_actual=paso_actual,
            explicacion_actual=explicacion_actual,
        )
        return jsonify(aclaracion), 200

    except Exception as exc:
        return _responder_error(
            exc, "la explicación del paso", "Error al explicar paso con IA"
        )


@api_ai_bp.post("/api/generar-ejemplo-guiado")
@limiter.limit(LIMITE_GENERACION)
def api_generar_ejemplo_guiado():
    """Genera un nuevo ejemplo guiado paso a paso para estudiar un tema."""
    bloqueo = _bloquear_si_requiere_sesion()
    if bloqueo is not None:
        return bloqueo
    try:
        datos = _obtener_datos_solicitud(
            "Envía un objeto JSON válido con 'materia' y 'tema'."
        )

        materia = _texto_acotado(datos, "materia", MAX_CHARS_ETIQUETA)
        tema = _texto_acotado(datos, "tema", MAX_CHARS_ETIQUETA)
        enunciado_previo = _texto_acotado(datos, "enunciado_previo")

        if not materia or not tema:
            return _datos_incompletos("Los campos 'materia' y 'tema' son obligatorios.")

        ejemplo = generar_ejemplo_guiado(
            materia=materia,
            tema=tema,
            enunciado_previo=enunciado_previo,
        )
        return jsonify(ejemplo), 200

    except Exception as exc:
        return _responder_error(
            exc, "la generación del ejemplo guiado", "Error al generar ejemplo guiado con IA"
        )
