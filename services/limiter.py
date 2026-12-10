"""Limitador de tasa compartido (Flask-Limiter) sin dependencia circular con `app`."""

from __future__ import annotations

import os

from dotenv import load_dotenv
from flask import session
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

load_dotenv(override=False)


def _clave_limite() -> str:
    """Identifica por usuario autenticado y, si es anónimo, por dirección IP."""
    username = session.get("username")
    if username:
        return f"user:{username}"
    return get_remote_address()


limiter = Limiter(
    key_func=_clave_limite,
    storage_uri=os.getenv("RATELIMIT_STORAGE_URI", "memory://"),
    headers_enabled=True,
)
