"""Pruebas de seguridad y observabilidad: límites de tasa, Sentry, progreso e IA."""

from __future__ import annotations

import io
import logging
from pathlib import Path
from typing import Any

import pytest
import requests
from google import genai
from PIL import Image

import app as app_module
import routes.api_ai as api_ai_module
import services.ai_auditor as ai_auditor_module
import services.ai_client as ai_client_module
import services.db_cloud as db_cloud_module
from app import app
from services.limiter import limiter

RESPUESTA_AUDITORIA = {
    "aprobado": True,
    "tipo_error": "ninguno",
    "progreso_detectado": "",
    "ubicacion_error": "",
    "explicacion_error": "",
    "pista_socratica": "Buen procedimiento.",
    "requiere_repetir_modulo": False,
    "resumen_baul": "",
}


@pytest.fixture(autouse=True)
def aislar_servicios_externos(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """Impide llamadas reales a Supabase/Gemini y redirige el respaldo local a tmp_path."""
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_KEY", "")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.delenv("REQUIRE_AUTH_FOR_AI", raising=False)
    monkeypatch.delenv("ENABLE_TESTER", raising=False)
    monkeypatch.delenv("RENDER", raising=False)
    monkeypatch.setattr(db_cloud_module, "_supabase_credentials", lambda: ("", ""))
    monkeypatch.setattr(
        db_cloud_module, "FALLBACK_DB_PATH", tmp_path / "usuarios_fallback.json"
    )

    def _bloquear_red(*_args: Any, **_kwargs: Any) -> Any:
        raise AssertionError("Los tests no deben realizar llamadas de red reales.")

    for metodo in ("get", "post", "patch", "put", "delete"):
        monkeypatch.setattr(requests, metodo, _bloquear_red)
    monkeypatch.setattr(genai, "Client", _bloquear_red)
    monkeypatch.setattr(ai_client_module, "_get_client", _bloquear_red)


@pytest.fixture()
def client():
    """Entrega un test_client de Flask en modo testing (limitador desactivado)."""
    app.config["TESTING"] = True
    limiter.reset()
    with app.test_client() as test_client:
        yield test_client
    limiter.reset()


def _registrar(client, username: str = "alumno_seguro") -> None:
    resp = client.post(
        "/api/register",
        json={
            "nombre": "Alumno Seguro",
            "username": username,
            "password": "password123",
            "etapa": "pre_u",
        },
    )
    assert resp.status_code == 201


def test_rate_limit_devuelve_429_con_codigo(
    client, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Con el limitador habilitado, el undécimo /api/evaluar del minuto devuelve 429."""
    monkeypatch.setitem(app.config, "RATELIMIT_ENABLED", True)
    monkeypatch.setattr(api_ai_module, "auditar_resolucion", lambda **_k: RESPUESTA_AUDITORIA)
    payload = {"enunciado": "Resuelve 2x = 4", "texto_usuario": "x = 2"}

    codigos = [client.post("/api/evaluar", json=payload).status_code for _ in range(10)]
    assert codigos == [200] * 10

    limitada = client.post("/api/evaluar", json=payload)
    assert limitada.status_code == 429
    assert limitada.get_json()["code"] == "rate_limit_exceeded"
    assert "Demasiadas solicitudes" in limitada.get_json()["error"]


def test_limitador_desactivado_en_testing(client, monkeypatch: pytest.MonkeyPatch) -> None:
    """En TESTING el limitador no bloquea salvo habilitación explícita."""
    monkeypatch.setattr(api_ai_module, "auditar_resolucion", lambda **_k: RESPUESTA_AUDITORIA)
    payload = {"enunciado": "Resuelve 2x = 4", "texto_usuario": "x = 2"}
    codigos = {client.post("/api/evaluar", json=payload).status_code for _ in range(12)}
    assert codigos == {200}


def test_init_sentry_sin_dsn_no_inicializa(monkeypatch: pytest.MonkeyPatch) -> None:
    llamadas: list[dict[str, Any]] = []
    monkeypatch.setattr(app_module.sentry_sdk, "init", lambda **kw: llamadas.append(kw))
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    assert app_module.init_sentry() is False
    monkeypatch.setenv("SENTRY_DSN", "   ")
    assert app_module.init_sentry() is False
    assert llamadas == []


def test_init_sentry_con_dsn_no_pasa_send_default_pii(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    llamadas: list[dict[str, Any]] = []
    monkeypatch.setattr(app_module.sentry_sdk, "init", lambda **kw: llamadas.append(kw))
    monkeypatch.setenv("SENTRY_DSN", "https://publica@example.invalid/1")
    monkeypatch.setenv("SENTRY_TRACES_SAMPLE_RATE", "0.25")
    monkeypatch.setenv("SENTRY_ENVIRONMENT", "staging")

    assert app_module.init_sentry() is True
    assert len(llamadas) == 1
    config = llamadas[0]
    assert "send_default_pii" not in config
    assert config["traces_sample_rate"] == 0.25
    assert config["environment"] == "staging"
    assert config["dsn"] == "https://publica@example.invalid/1"
    assert len(config["integrations"]) == 1


def test_init_sentry_captura_type_error_sin_romper_arranque(
    client,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    def _fallar_init(**_kwargs: Any) -> None:
        raise TypeError("Unknown option 'send_default_pii'")

    monkeypatch.setattr(app_module.sentry_sdk, "init", _fallar_init)
    monkeypatch.setenv("SENTRY_DSN", "https://publica@example.invalid/1")

    with caplog.at_level(logging.WARNING):
        resultado = app_module.init_sentry()

    assert resultado is False
    assert any(
        record.levelno == logging.WARNING and "Sentry" in record.getMessage()
        for record in caplog.records
    )
    assert client.get("/api/auth/status").status_code == 200


def test_secret_key_obligatoria_en_produccion(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SECRET_KEY", raising=False)
    monkeypatch.setenv("RENDER", "true")
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        app_module._resolver_secret_key()

    monkeypatch.delenv("RENDER")
    assert len(app_module._resolver_secret_key()) >= 32
    assert "fni" not in app_module._resolver_secret_key().lower()


def test_cabeceras_seguras_presentes(client) -> None:
    resp = client.get("/api/auth/status")
    assert resp.headers["X-Content-Type-Options"] == "nosniff"
    assert resp.headers["X-Frame-Options"] == "SAMEORIGIN"


def test_progreso_ignora_is_tester_del_cliente(client) -> None:
    _registrar(client)
    resp = client.post(
        "/api/progreso",
        json={"estado_json": {"is_tester": True, "xp": 10, "campo_extra": "x"}},
    )
    assert resp.status_code == 200

    guardado = db_cloud_module.obtener_usuario("alumno_seguro")["estado_json"]
    assert guardado["is_tester"] is False
    assert guardado["xp"] == 10
    assert "campo_extra" not in guardado

    sync = client.post("/api/tester/sync", json={})
    assert sync.status_code == 403


def test_progreso_protege_regla_de_oro_de_xp(client) -> None:
    _registrar(client)
    assert client.post("/api/progreso", json={"estado_json": {"xp": 100}}).status_code == 200

    client.post("/api/progreso", json={"estado_json": {"xp": 5}})
    assert db_cloud_module.obtener_usuario("alumno_seguro")["estado_json"]["xp"] == 100

    client.post("/api/progreso", json={"estado_json": {"xp": 10**8}})
    xp = db_cloud_module.obtener_usuario("alumno_seguro")["estado_json"]["xp"]
    assert 100 < xp <= 100 + 2000


@pytest.mark.parametrize(
    "estado",
    [
        {"xp": "mucho"},
        {"xp": -5},
        {"xp": True},
        {"racha": -1},
        {"nodos_estado": ["no", "es", "dict"]},
        {"historial_errores": {"no": "lista"}},
        {"onboarding_completado": "si"},
        {"etapa": "otra"},
    ],
)
def test_progreso_rechaza_tipos_invalidos(client, estado: dict[str, Any]) -> None:
    _registrar(client)
    resp = client.post("/api/progreso", json={"estado_json": estado})
    assert resp.status_code == 400


def test_progreso_rechaza_payload_demasiado_grande(client) -> None:
    _registrar(client)
    grande = {"nombre": "a", "nodos_estado": {f"n{i}": "x" * 100 for i in range(3000)}}
    resp = client.post("/api/progreso", json={"estado_json": grande})
    assert resp.status_code == 413


def test_progreso_requiere_sesion(client) -> None:
    assert client.post("/api/progreso", json={"estado_json": {}}).status_code == 401


def test_tester_deshabilitado_por_entorno(client, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENABLE_TESTER", "0")
    resp = client.post("/api/login", json={"username": "tester", "password": "1234"})
    assert resp.status_code == 401

    monkeypatch.setenv("ENABLE_TESTER", "1")
    resp = client.post("/api/login", json={"username": "tester", "password": "1234"})
    assert resp.status_code == 200


def test_demo_deshabilitada_por_entorno(client, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENABLE_DEMO_ACCOUNT", "0")
    assert client.post("/api/demo-login").status_code == 403


def test_login_rechaza_username_inseguro(client) -> None:
    resp = client.post(
        "/api/login", json={"username": "a b'; drop", "password": "password123"}
    )
    assert resp.status_code == 401


def test_ia_rechaza_enunciado_demasiado_largo(client, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(api_ai_module, "auditar_resolucion", lambda **_k: RESPUESTA_AUDITORIA)
    resp = client.post(
        "/api/evaluar", json={"enunciado": "x" * 4001, "texto_usuario": "x = 2"}
    )
    assert resp.status_code == 400

    resp = client.post(
        "/api/evaluar", json={"enunciado": "ok", "texto_usuario": "y" * 4001}
    )
    assert resp.status_code == 400

    resp = client.post(
        "/api/evaluar",
        json={
            "enunciado": "ok",
            "texto_usuario": "x = 2",
            "intentos_previos_ejercicio": ["e"] * 11,
        },
    )
    assert resp.status_code == 400

    resp = client.post(
        "/api/evaluar",
        json={
            "enunciado": "ok",
            "texto_usuario": "x = 2",
            "intentos_previos_ejercicio": ["e" * 1001],
        },
    )
    assert resp.status_code == 400


@pytest.mark.parametrize(
    ("excepcion", "estado"),
    [(RuntimeError("clave-secreta-proveedor"), 502), (KeyError("traza-interna"), 500)],
)
def test_ia_no_filtra_detalle_de_excepciones(
    client, monkeypatch: pytest.MonkeyPatch, excepcion: Exception, estado: int
) -> None:
    def _fallar(**_kwargs: Any) -> Any:
        raise excepcion

    monkeypatch.setattr(api_ai_module, "auditar_resolucion", _fallar)
    monkeypatch.setattr(api_ai_module, "generar_ejercicio_dinamico", _fallar)

    for ruta, payload in (
        ("/api/evaluar", {"enunciado": "Resuelve", "texto_usuario": "x = 2"}),
        ("/api/generar-ejercicio", {"materia": "Álgebra", "tema": "Factorización"}),
    ):
        resp = client.post(ruta, json=payload)
        assert resp.status_code == estado
        cuerpo = resp.get_data(as_text=True)
        assert "clave-secreta-proveedor" not in cuerpo
        assert "traza-interna" not in cuerpo


def test_require_auth_for_ai_devuelve_401_sin_sesion(
    client, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("REQUIRE_AUTH_FOR_AI", "1")
    monkeypatch.setattr(
        api_ai_module, "generar_ejercicio_dinamico", lambda **_k: {"ok": True}
    )
    payload = {"materia": "Álgebra", "tema": "Factorización"}

    assert client.post("/api/generar-ejercicio", json=payload).status_code == 401
    _registrar(client)
    assert client.post("/api/generar-ejercicio", json=payload).status_code == 200


def test_auditor_maneja_bomba_de_descompresion(monkeypatch: pytest.MonkeyPatch) -> None:
    def _abrir_bomba(*_args: Any, **_kwargs: Any) -> Any:
        raise Image.DecompressionBombError("imagen excesiva")

    monkeypatch.setattr(ai_auditor_module.Image, "open", _abrir_bomba)
    with pytest.raises(ai_auditor_module.ImagenInvalidaError):
        ai_auditor_module._preparar_imagen(b"cualquier-cosa", "image/png")


def test_auditor_rechaza_resolucion_excesiva_antes_de_cargar(
    client, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(ai_auditor_module, "MAX_IMAGE_PIXELS", 10_000)
    buffer = io.BytesIO()
    Image.new("L", (200, 200), 255).save(buffer, format="PNG")
    buffer.seek(0)

    resp = client.post(
        "/api/evaluar",
        data={
            "enunciado": "Resuelve 2x = 4",
            "foto": (buffer, "hoja.png", "image/png"),
        },
        content_type="multipart/form-data",
    )
    assert resp.status_code == 400
    assert "resolución" in resp.get_json()["detalle"]
