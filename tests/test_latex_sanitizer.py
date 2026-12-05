"""Pruebas unitarias para el sanitizador de expresiones LaTeX generadas por IA."""

from __future__ import annotations

from services.ai_generator import (
    _normalizar_ejemplo_analogo,
    _normalizar_ejemplo_guiado,
    _normalizar_ejercicio_dinamico,
)
from services.latex_sanitizer import sanitizar_texto_latex


def test_corrige_left_cerrado_con_llave_escapada() -> None:
    """Debe corregir `\\left( \\frac{8}{27} \\}` cerrando con `\\right)` y delimitando con `$`."""
    entrada = r"\left( \frac{8}{27} \}"
    resultado = sanitizar_texto_latex(entrada)
    assert resultado == r"$\left( \frac{8}{27} \right)$"

    entrada_delimitada = r"$\left( \frac{8}{27} \}$"
    assert sanitizar_texto_latex(entrada_delimitada) == r"$\left( \frac{8}{27} \right)$"


def test_recupera_caracteres_de_control_json_en_comandos_latex() -> None:
    """Debe recuperar `\\x0crac`, `\\x0dight` y `\\x09imes` producidos por escapes JSON."""
    entrada = "Calcula $\\left( \x0crac{8}{27} \x0dight) \x09imes 3$."
    resultado = sanitizar_texto_latex(entrada)
    assert resultado == r"Calcula $\left( \frac{8}{27} \right) \times 3$."

    solo_control = "\x0crac{8}{27}"
    assert sanitizar_texto_latex(solo_control) == r"$\frac{8}{27}$"


def test_envuelve_expresiones_latex_sueltas_sin_delimitadores() -> None:
    """Debe envolver en `$ ... $` comandos LaTeX sueltos sin alterar el texto en español."""
    entrada = r"Simplifica \sqrt{x^2 + 1} + \frac{1}{x} paso a paso."
    resultado = sanitizar_texto_latex(entrada)
    assert resultado == r"Simplifica $\sqrt{x^2 + 1} + \frac{1}{x}$ paso a paso."


def test_cierra_left_huerfano_sin_right() -> None:
    """Si un bloque tiene `\\left(` sin `\\right)`, agrega `\\right)` automáticamente."""
    entrada = r"Evalúa $\left( \frac{x + 1}{x - 1}$ para $x > 1$."
    resultado = sanitizar_texto_latex(entrada)
    assert resultado == r"Evalúa $\left( \frac{x + 1}{x - 1}\right)$ para $x > 1$."


def test_preserva_respuestas_cortas_y_texto_plano() -> None:
    """No debe envolver números simples, fracciones planas ni oraciones sin comandos LaTeX."""
    assert sanitizar_texto_latex("1/2") == "1/2"
    assert sanitizar_texto_latex("-8") == "-8"
    assert sanitizar_texto_latex("Aplica factor común antes de simplificar.") == (
        "Aplica factor común antes de simplificar."
    )


def test_normalizar_ejercicio_dinamico_aplica_sanitizador_y_mantiene_respuesta_paso1() -> None:
    """Valida que enunciados, opciones, respuesta_correcta y pistas queden sanitizados y consistentes."""
    payload_crudo = {
        "paso1_concepto": {
            "titulo": "Potencia fraccionaria",
            "enunciado_latex": "Simplifica \\left( \x0crac{8}{27} \\}",
            "opciones": [
                "\\left( \x0crac{8}{27} \\}",
                "\x0crac{2}{3}",
                "1",
                "0",
            ],
            "respuesta_correcta": "\\left( \x0crac{8}{27} \\}",
            "explicacion": "Se agrupa con \\sqrt{x} correctamente.",
        },
        "paso2_practica": {
            "titulo": "Cálculo rápido",
            "enunciado_latex": "Halla \x0crac{16}{2}.",
            "respuesta_correcta": "8",
            "respuestas_aceptadas": ["8", "8.0"],
            "pista": "Divide usando \x0crac{a}{b}.",
        },
        "paso3_reto_foto": {
            "titulo": "Reto escrito",
            "enunciado_latex": r"Demuestra \int_0^1 x^2 dx = \frac{1}{3}",
            "prerrequisito_evaluado": "Regla de potencias",
            "instrucciones": r"Escribe \sum_{k=1}^n k si aplica.",
        },
    }

    normalizado = _normalizar_ejercicio_dinamico(payload_crudo)
    p1 = normalizado["paso1_concepto"]
    p2 = normalizado["paso2_practica"]
    p3 = normalizado["paso3_reto_foto"]

    assert p1["enunciado_latex"] == r"Simplifica $\left( \frac{8}{27} \right)$"
    assert p1["opciones"][0] == r"$\left( \frac{8}{27} \right)$"
    assert p1["opciones"][1] == r"$\frac{2}{3}$"
    assert p1["respuesta_correcta"] == p1["opciones"][0]
    assert r"$\sqrt{x}$" in p1["explicacion"]

    assert p2["enunciado_latex"] == r"Halla $\frac{16}{2}$."
    assert p2["respuesta_correcta"] == "8"
    assert r"$\frac{a}{b}$" in p2["pista"]

    assert p3["enunciado_latex"] == r"Demuestra $\int_0^1 x^2 dx = \frac{1}{3}$"


def test_normalizadores_ejemplos_aplican_sanitizador() -> None:
    """Verifica sanitización en ejemplo análogo y ejemplo guiado."""
    analogo = _normalizar_ejemplo_analogo(
        {
            "enunciado": "Resuelve \x0crac{9}{3}",
            "pasos": [r"Paso 1: \left( \frac{9}{3} \}"],
            "conclusion": r"Resultado \sqrt{9} = 3",
        }
    )
    assert analogo["enunciado"] == r"Resuelve $\frac{9}{3}$"
    assert analogo["pasos"][0] == r"Paso 1: $\left( \frac{9}{3} \right)$"
    assert analogo["conclusion"] == r"Resultado $\sqrt{9} = 3$"

    guiado = _normalizar_ejemplo_guiado(
        {
            "enunciado": r"Deriva \frac{1}{x}",
            "pasos": [
                {
                    "titulo": "Paso 1",
                    "expresion": r"$$\left( x^{-1} \}$$",
                    "explicacion": "Reescribimos \x0crac{1}{x} con exponente negativo.",
                }
            ],
            "resultado_final": "-\x0crac{1}{x^2}",
        }
    )
    assert guiado["enunciado"] == r"Deriva $\frac{1}{x}$"
    assert guiado["pasos"][0]["expresion"] == r"$$\left( x^{-1} \right)$$"
    assert r"$\frac{1}{x}$" in guiado["pasos"][0]["explicacion"]
    assert guiado["resultado_final"] == r"$-\frac{1}{x^2}$"
