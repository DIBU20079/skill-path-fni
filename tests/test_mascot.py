"""Pruebas de assets, plantillas, estilos y reglas modulares de la mascota Ony (Issue #9)."""

from __future__ import annotations

from pathlib import Path

import pytest

from app import app

ROOT_DIR = Path(__file__).resolve().parent.parent
MASCOT_IMG_DIR = ROOT_DIR / "static" / "img" / "mascot"
STAGES = ("brote", "bulbo", "sabio")
MOODS = ("neutral", "active", "mentor", "warning", "roast", "celebrate")
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


@pytest.fixture()
def client():
    """Entrega un test_client de Flask en modo testing."""
    app.config["TESTING"] = True
    with app.test_client() as test_client:
        yield test_client


def test_mascot_all_18_png_assets_exist_and_are_valid_pngs() -> None:
    """Valida los 18 archivos PNG en static/img/mascot/{stage}/{mood}.png."""
    encontrados = 0
    for stage in STAGES:
        for mood in MOODS:
            asset_path = MASCOT_IMG_DIR / stage / f"{mood}.png"
            assert asset_path.is_file(), f"Falta el sprite obligatorio: {asset_path}"
            data = asset_path.read_bytes()
            assert len(data) > 0, f"Sprite vacío: {asset_path}"
            assert data.startswith(PNG_SIGNATURE), (
                f"El archivo no tiene firma PNG válida: {asset_path}"
            )
            encontrados += 1

    assert encontrados == 18


def test_index_loads_mascot_containers_and_assets(client) -> None:
    """GET / y endpoints estáticos deben cargar contenedores, CSS, JS y sprites de Ony."""
    resp = client.get("/")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)

    for required_fragment in (
        "css/mascot.css",
        'id="mascot-streak-anchor"',
        'id="btn-topbar-streak"',
        'id="mascot-popover"',
        'id="mascot-popover-avatar"',
        'id="mascot-popover-message"',
        'id="mascot-popover-day-status"',
        'id="btn-mascot-poke"',
        'id="profile-mascot-card"',
        'id="profile-mascot-avatar"',
        'id="profile-mascot-progress-bar"',
        'id="profile-mascot-stages"',
    ):
        assert required_fragment in html, (
            f"Falta contenedor o recurso de Ony en la página principal: {required_fragment}"
        )

    assert client.get("/static/css/mascot.css").status_code == 200
    assert client.get("/static/js/mascot.js").status_code == 200
    assert client.get("/static/img/mascot/brote/neutral.png").status_code == 200


def test_mascot_partials_and_assets_follow_architecture_and_agnostic_rules() -> None:
    """Verifica arquitectura modular (sin inline JS/CSS), tema oscuro y copy agnóstico."""
    widget_html = (
        ROOT_DIR / "templates" / "partials" / "mascot_widget.html"
    ).read_text(encoding="utf-8")
    assert "onclick=" not in widget_html.lower()
    assert "style=" not in widget_html.lower()

    profile_html = (ROOT_DIR / "templates" / "partials" / "profile.html").read_text(
        encoding="utf-8"
    )
    assert "onclick=" not in profile_html.lower()
    mascot_card_idx = profile_html.index('id="profile-mascot-card"')
    mascot_card_end = profile_html.index(
        "<!-- Rango y Medallas y Logros", mascot_card_idx
    )
    assert "style=" not in profile_html[mascot_card_idx:mascot_card_end].lower()

    navbar_html = (ROOT_DIR / "templates" / "partials" / "navbar.html").read_text(
        encoding="utf-8"
    )
    assert "onclick=" not in navbar_html.lower()
    assert "{% include 'partials/mascot_widget.html' %}" in navbar_html

    mascot_css = (ROOT_DIR / "static" / "css" / "mascot.css").read_text(
        encoding="utf-8"
    )
    assert ':root[data-theme="dark"]' in mascot_css
    assert "prefers-reduced-motion" in mascot_css
    for size_cls in (".ony-size-sm", ".ony-size-md", ".ony-size-lg", ".ony-size-xl"):
        assert size_cls in mascot_css

    mascot_js = (ROOT_DIR / "static" / "js" / "mascot.js").read_text(encoding="utf-8")
    for symbol in (
        "export const MASCOT_STAGES",
        "export const MASCOT_MOODS",
        "export function getMascotStage",
        "export function getMascotProgress",
        "export function getMascotMood",
        "export function getMascotMessage",
        "export function renderMascot",
        "export function initMascotUI",
    ):
        assert symbol in mascot_js, f"Falta símbolo exportado en mascot.js: {symbol}"

    for content in (mascot_js, widget_html):
        lowered = content.lower()
        assert "fni" not in lowered, "El copy de Ony debe ser agnóstico (sin 'FNI')."
        assert "ingenier" not in lowered, (
            "El copy de Ony debe ser agnóstico (sin 'ingeniería')."
        )
