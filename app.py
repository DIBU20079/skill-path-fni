"""Punto de entrada minimalista del servidor Flask para Skill-Path."""

from __future__ import annotations

import logging
import os
import secrets
from datetime import timedelta

import sentry_sdk
from dotenv import load_dotenv
from flask import Flask, jsonify
from flask_cors import CORS
from sentry_sdk.integrations.flask import FlaskIntegration
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.middleware.proxy_fix import ProxyFix

from routes import api_ai_bp, api_auth_bp, api_skills_bp, views_bp
from services.limiter import limiter

load_dotenv()

VALORES_VERDADEROS = ("1", "true", "yes")


def _es_produccion() -> bool:
    """Indica si la app corre en un entorno de producción (Render o FLASK_ENV=production)."""
    return bool(os.getenv("RENDER")) or os.getenv("FLASK_ENV") == "production"


def init_sentry() -> bool:
    """Inicializa Sentry de forma segura solo cuando `SENTRY_DSN` tiene un valor no vacío."""
    dsn = (os.getenv("SENTRY_DSN") or "").strip()
    if not dsn:
        return False
    try:
        sentry_sdk.init(
            dsn=dsn,
            integrations=[FlaskIntegration()],
            traces_sample_rate=float(os.getenv("SENTRY_TRACES_SAMPLE_RATE", "0.1")),
            environment=os.getenv("SENTRY_ENVIRONMENT", "production"),
        )
    except Exception as exc:
        logging.warning(
            "No se pudo inicializar Sentry; la aplicación continuará sin él: %s",
            exc,
        )
        return False
    return True


def _resolver_secret_key() -> str:
    """Obtiene `SECRET_KEY`; en producción es obligatoria y en desarrollo es efímera."""
    secret = (os.getenv("SECRET_KEY") or "").strip()
    if secret:
        return secret
    if _es_produccion():
        raise RuntimeError(
            "Falta la variable de entorno SECRET_KEY: es obligatoria en producción "
            "para firmar las cookies de sesión."
        )
    return secrets.token_hex(32)


def _cookie_segura() -> bool:
    """Activa cookies solo-HTTPS en Render o cuando SESSION_COOKIE_SECURE lo solicita."""
    return bool(os.getenv("RENDER")) or (
        os.getenv("SESSION_COOKIE_SECURE", "").strip().lower() in VALORES_VERDADEROS
    )


def _limitador_habilitado() -> bool:
    """Respeta RATELIMIT_ENABLED (config o entorno); por defecto se desactiva en TESTING."""
    configurado = app.config.get("RATELIMIT_ENABLED")
    if configurado is not None:
        return bool(configurado)
    entorno = (os.getenv("RATELIMIT_ENABLED") or "").strip().lower()
    if entorno:
        return entorno in VALORES_VERDADEROS
    return not app.config.get("TESTING")


init_sentry()

app = Flask(__name__, template_folder="templates", static_folder="static")
app.secret_key = _resolver_secret_key()
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SECURE"] = _cookie_segura()
app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(days=30)
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024  # Límite de 10 MB por solicitud
app.json.ensure_ascii = False
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

_cors_origins = [
    origen.strip()
    for origen in (os.getenv("CORS_ORIGINS") or "").split(",")
    if origen.strip()
]
if _cors_origins:
    CORS(app, origins=_cors_origins, supports_credentials=True)


@app.before_request
def _sincronizar_limitador() -> None:
    """Actualiza el estado del limitador antes de que evalúe los límites de la ruta."""
    limiter.enabled = _limitador_habilitado()


limiter.init_app(app)
# Flask-Limiter fija este valor en True; se restablece para decidirlo por solicitud
# (desactivado en TESTING salvo habilitación explícita con RATELIMIT_ENABLED).
app.config["RATELIMIT_ENABLED"] = None


@app.after_request
def agregar_cabeceras_seguras(response):
    """Añade cabeceras básicas contra sniffing de contenido y embebido en otros sitios."""
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    return response


@app.errorhandler(RequestEntityTooLarge)
def handle_file_too_large(_error: RequestEntityTooLarge):
    """Devuelve un JSON claro cuando la imagen supera el tamaño permitido."""
    return (
        jsonify(
            {
                "error": "Archivo demasiado grande",
                "detalle": "La imagen supera el límite máximo permitido de 10 MB.",
            }
        ),
        413,
    )


@app.errorhandler(429)
def handle_rate_limit(_error):
    """Devuelve un JSON limpio cuando se excede el límite de solicitudes."""
    return (
        jsonify(
            {
                "error": "Demasiadas solicitudes en poco tiempo. Espera un momento antes de volver a intentarlo.",
                "code": "rate_limit_exceeded",
            }
        ),
        429,
    )


app.register_blueprint(views_bp)
app.register_blueprint(api_skills_bp)
app.register_blueprint(api_ai_bp)
app.register_blueprint(api_auth_bp)


if __name__ == "__main__":
    host = os.environ.get("HOST", "0.0.0.0").strip() or "0.0.0.0"
    port = int(os.environ.get("PORT", 5000))
    debug = os.environ.get("FLASK_DEBUG", "false").strip().lower() in {
        "1",
        "true",
        "yes",
    }
    app.run(host=host, port=port, debug=debug, threaded=True)
