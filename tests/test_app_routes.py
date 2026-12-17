"""Pruebas de rutas Flask completamente aisladas de Supabase y Gemini."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
import requests
from google import genai

import routes.api_ai as api_ai_module
import services.ai_client as ai_client_module
import services.db_cloud as db_cloud_module
from app import app


@pytest.fixture(autouse=True)
def aislar_servicios_externos(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """Impide llamadas reales a Supabase/Gemini y redirige fallback local a tmp_path."""
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_KEY", "")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setattr(db_cloud_module, "_supabase_credentials", lambda: ("", ""))
    monkeypatch.setattr(
        db_cloud_module,
        "FALLBACK_DB_PATH",
        tmp_path / "usuarios_fallback.json",
    )

    def _bloquear_red(*_args: Any, **_kwargs: Any) -> Any:
        raise AssertionError("Los tests no deben realizar llamadas de red reales.")

    monkeypatch.setattr(requests, "get", _bloquear_red)
    monkeypatch.setattr(requests, "post", _bloquear_red)
    monkeypatch.setattr(requests, "patch", _bloquear_red)
    monkeypatch.setattr(requests, "put", _bloquear_red)
    monkeypatch.setattr(requests, "delete", _bloquear_red)
    monkeypatch.setattr(genai, "Client", _bloquear_red)
    monkeypatch.setattr(ai_client_module, "_get_client", _bloquear_red)


@pytest.fixture()
def client():
    """Entrega un test_client de Flask en modo testing."""
    app.config["TESTING"] = True
    with app.test_client() as test_client:
        yield test_client


def test_index_devuelve_200(client) -> None:
    """GET / debe renderizar la interfaz principal simplificada con HTTP 200."""
    resp = client.get("/")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)
    assert "Skill-Path" in html
    assert "main.js" in html
    assert '<h1 class="hero-title mt-2 mb-3">Skill-Path</h1>' in html
    assert (
        "Domina cada tema paso a paso con práctica guiada y sincronización en la nube."
        in html
    )
    assert "btn-auth-demo-login" not in html
    assert "o prueba al instante" not in html.lower()
    assert 'name="auth_reg_stage"' not in html
    assert "Valeria Quispe" not in html
    assert "valeria_ing" not in html
    assert "Ingresa con tu usuario y contraseña" in html
    assert "Crea tu cuenta gratis en segundos para guardar tu progreso" in html
    assert "btn-auth-go-register" in html
    assert "btn-toggle-login-password" in html
    assert "btn-toggle-reg-password" in html

    # Validación estructural del modal de tema (Issue #4)
    modal_partial = (
        Path(__file__).resolve().parent.parent
        / "templates"
        / "partials"
        / "challenge_modal.html"
    ).read_text(encoding="utf-8")
    assert "style=" not in modal_partial
    assert "onclick=" not in modal_partial
    assert '<details id="learn-receta-details"' in modal_partial
    assert '<details id="learn-traps-details"' in modal_partial
    assert 'id="btn-close-lesson-modal"' in modal_partial
    assert 'aria-label="Cerrar ventana"' in modal_partial
    assert "Regenerar toda la práctica (IA)" in modal_partial
    assert "Generando práctica..." in modal_partial
    assert "Cambiar solo este reto foto (IA)" in modal_partial
    assert "Generando reto..." in modal_partial
    assert modal_partial.index('id="modal-pane-practice"') < modal_partial.index(
        'id="btn-generate-ai-exercise"'
    )
    for required_id in (
        "modal-node-meta",
        "modal-node-title",
        "modal-node-xp",
        "learn-idea-clave",
        "learn-formulas-grid",
        "learn-receta-list",
        "learn-traps-list",
        "btn-learn-go-practice",
    ):
        assert f'id="{required_id}"' in modal_partial

    # Validación de controles de tema claro/oscuro (Issue #8)
    assert 'id="btn-topbar-theme-toggle"' in html
    assert 'id="btn-profile-theme-light"' in html
    assert 'id="btn-profile-theme-dark"' in html
    base_css = (
        Path(__file__).resolve().parent.parent / "static" / "css" / "base.css"
    ).read_text(encoding="utf-8")
    assert ':root[data-theme="dark"]' in base_css


def test_perfil_y_modal_ajustes_limpios_y_modulares(client) -> None:
    """Valida limpieza de tarjetas obsoletas (#20), rediseño de Perfil y modal de Ajustes (#21)."""
    root_dir = Path(__file__).resolve().parent.parent
    profile_html = (root_dir / "templates" / "partials" / "profile.html").read_text(
        encoding="utf-8"
    )
    settings_html = (
        root_dir / "templates" / "partials" / "settings_modal.html"
    ).read_text(encoding="utf-8")
    skilltree_js = (root_dir / "static" / "js" / "skilltree.js").read_text(
        encoding="utf-8"
    )

    # Arquitectura modular estricta y diseño agnóstico
    for partial in (profile_html, settings_html):
        lowered = partial.lower()
        assert "onclick=" not in lowered
        assert "style=" not in lowered
        assert "fni" not in lowered
        assert "ingenier" not in lowered
        assert "las 5 materias" not in lowered

    # Issue #20: tarjetas heredadas y controles obsoletos eliminados de Perfil
    for removed_fragment in (
        "Punto de Partida Sugerido",
        "Herramientas y Modo Demostración",
        "Repetir Examen de Ubicación",
        "Cargar Perfil Demo",
        "Opciones avanzadas",
        'id="btn-profile-stage-preu"',
        'id="btn-profile-stage-facultad"',
        'id="btn-profile-repeat-diag"',
        'id="btn-load-demo-profile"',
        'id="btn-profile-reset-all"',
        'id="btn-profile-logout"',
        'id="profile-avatar"',
    ):
        assert removed_fragment not in profile_html

    # Issue #21: Hero limpio con Ony, métricas 2x2 y botón de Ajustes en Perfil
    for required_profile_id in (
        "btn-open-settings",
        "profile-hero-avatar-frame",
        "profile-hero-avatar",
        "profile-display-name",
        "profile-username-handle",
        "profile-rank-badge",
        "profile-xp",
        "profile-streak",
        "profile-completed",
        "profile-medals-kpi",
        "profile-mascot-card",
        "profile-medals-grid",
        "profile-subjects-progress-list",
    ):
        assert f'id="{required_profile_id}"' in profile_html

    # Issue #21: Medallas con badge compacto en esquina sin píldora ancha desbordante
    assert "medal-tile-status-badge" in skilltree_js
    assert "🔒 Por desbloquear" not in skilltree_js

    # Escala universal de rangos y medallas agnósticas
    state_js = (root_dir / "static" / "js" / "state.js").read_text(encoding="utf-8")
    for rango in ("Explorador", "Aprendiz", "Analista", "Estratega", "Maestro"):
        assert f'titulo: "{rango}"' in state_js
    for rango_antiguo in (
        "Postulante",
        "Ingresante",
        "Estudiante Nivelado",
        "Aspirante a Auxiliar",
        "Auxiliar de Ciencias Básicas",
    ):
        assert rango_antiguo not in state_js
        assert rango_antiguo not in profile_html
    assert "Simulacro de Parcial" not in state_js
    assert "51/100" not in state_js

    # Centrado geométrico de Ony en Perfil y píldora de nivel en una sola línea
    mascot_css = (root_dir / "static" / "css" / "mascot.css").read_text(encoding="utf-8")
    skilltree_css = (root_dir / "static" / "css" / "skilltree.css").read_text(
        encoding="utf-8"
    )
    assert "object-position: center;" in mascot_css
    assert "white-space: nowrap;" in skilltree_css

    # Issue #21: Modal de Ajustes incluido en GET / con sus 3 bloques funcionales
    resp = client.get("/")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)

    for required_settings_fragment in (
        'id="settingsModal"',
        'id="btn-close-settings-modal"',
        'id="profile-name-form"',
        'id="profile-name-input"',
        'id="profile-name-saved-msg"',
        'id="btn-profile-theme-light"',
        'id="btn-profile-theme-dark"',
        'id="profile-theme-status"',
        'id="btn-profile-logout"',
        "Cuenta",
        "Preferencias",
        "Sesión",
    ):
        assert required_settings_fragment in settings_html
        assert required_settings_fragment in html


def test_api_skills_devuelve_catalogo_unificado(client) -> None:
    """GET /api/skills debe responder 200 con materias, red_conocimientos y etapas."""
    resp = client.get("/api/skills")
    assert resp.status_code == 200

    data = resp.get_json()
    assert isinstance(data, dict)
    assert {"materias", "red_conocimientos", "pre_u", "facultad"} <= set(data.keys())

    materias = data["materias"]
    assert isinstance(materias, list)
    assert len(materias) == 22

    ids_esperados = {
        "aritmetica_inicial",
        "aritmetica",
        "algebra_base",
        "algebra_ecuaciones",
        "algebra_lineal",
        "geometria_plana",
        "trigonometria",
        "geometria_analitica",
        "precalculo_funciones",
        "calculo_1",
        "calculo_integral",
        "calculo_series",
        "calculo_multivariable",
        "ecuaciones_diferenciales",
        "fisica_1",
        "fisica_dinamica",
        "fisica_fluidos_ondas",
        "fisica_termo",
        "fisica_electro",
        "estadistica_descriptiva",
        "probabilidad_combinatoria",
        "estadistica_inferencial",
    }
    assert {m["id"] for m in materias} == ids_esperados

    red = data["red_conocimientos"]
    assert isinstance(red, dict)
    assert len(red.get("materias", [])) == 22
    assert len(red.get("conexiones", [])) >= 1
    assert isinstance(data.get("grupos"), list) and len(data["grupos"]) == 6
    assert isinstance(red.get("grupos"), list) and len(red["grupos"]) == 6

    grupo_ids = {g["id"] for g in red["grupos"]}
    for mat in materias:
        assert mat.get("grupo_id") in grupo_ids
        assert isinstance(mat.get("orden_en_grupo"), int) and mat["orden_en_grupo"] > 0
    for red_mat in red["materias"]:
        assert red_mat.get("grupo_id") in grupo_ids
        assert isinstance(red_mat.get("orden_en_grupo"), int) and red_mat["orden_en_grupo"] > 0

    assert data["pre_u"]["id"] == "pre_u"
    assert len(data["pre_u"]["materias"]) == 4
    assert len(data["pre_u"]["diagnostico"]) > 0

    assert data["facultad"]["id"] == "facultad"
    assert len(data["facultad"]["materias"]) == 18
    assert len(data["facultad"]["diagnostico"]) > 0


def test_api_auth_aislada_en_fallback_temporal(client) -> None:
    """Valida estado de almacenamiento sin Supabase y flujo de sesión en tmp_path."""
    status_resp = client.get("/api/auth/status")
    assert status_resp.status_code == 200
    status_data = status_resp.get_json()
    assert status_data["cloud_enabled"] is False
    assert status_data["mode"] == "local_fallback"

    me_unauth = client.get("/api/me")
    assert me_unauth.status_code == 401

    reg_resp = client.post(
        "/api/register",
        json={
            "nombre": "Estudiante Test",
            "username": "estudiante_test",
            "password": "password123",
            "etapa": "pre_u",
        },
    )
    assert reg_resp.status_code == 201
    reg_data = reg_resp.get_json()
    assert reg_data["username"] == "estudiante_test"
    assert "password_hash" not in reg_data

    me_auth = client.get("/api/me")
    assert me_auth.status_code == 200
    assert me_auth.get_json()["username"] == "estudiante_test"

    # Registro sin selector de etapa debe usar el valor por defecto "pre_u"
    client.post("/api/logout")
    reg_sin_etapa = client.post(
        "/api/register",
        json={
            "nombre": "Nuevo Usuario",
            "username": "nuevo_usuario",
            "password": "password123",
        },
    )
    assert reg_sin_etapa.status_code == 201
    reg_sin_etapa_data = reg_sin_etapa.get_json()
    assert reg_sin_etapa_data["etapa"] == "pre_u"
    assert reg_sin_etapa_data["estado_json"]["etapa"] == "pre_u"

    # La ruta /api/demo-login sigue operativa en backend
    client.post("/api/logout")
    demo_resp = client.post("/api/demo-login")
    assert demo_resp.status_code == 200
    assert demo_resp.get_json()["username"] == "jurado_demo"


def test_api_evaluar_mockeada_sin_gemini(client, monkeypatch: pytest.MonkeyPatch) -> None:
    """POST /api/evaluar valida entrada y responde usando un mock en lugar de Gemini."""
    bad_resp = client.post("/api/evaluar", json={"texto_usuario": "x = 2"})
    assert bad_resp.status_code == 400

    respuesta_simulada = {
        "aprobado": False,
        "tipo_error": "error_operativo",
        "progreso_detectado": "",
        "ubicacion_error": "Línea 2",
        "explicacion_error": "Signo invertido al despejar.",
        "pista_socratica": "¿Qué ocurre con el signo cuando pasas el término al otro miembro?",
        "requiere_repetir_modulo": False,
        "resumen_baul": "Error de signo al despejar",
    }

    monkeypatch.setattr(
        api_ai_module,
        "auditar_resolucion",
        lambda **_kwargs: respuesta_simulada,
    )

    ok_resp = client.post(
        "/api/evaluar",
        json={
            "enunciado": "Resuelve 2x - 4 = 0",
            "texto_usuario": "2x = -4 -> x = -2",
        },
    )
    assert ok_resp.status_code == 200
    assert ok_resp.get_json() == respuesta_simulada


def test_api_generar_ejercicio_mockeada_sin_gemini(
    client, monkeypatch: pytest.MonkeyPatch
) -> None:
    """POST /api/generar-ejercicio usa mock y nunca llama a la API de Gemini."""
    ejercicio_simulado = {
        "dificultad": "base",
        "paso1_concepto": {
            "titulo": "Concepto",
            "enunciado_latex": "¿Cuál es la derivada de $x^2$?",
            "opciones": ["$2x$", "$x$"],
            "respuesta_correcta": 0,
            "explicacion": "Por regla de la potencia.",
        },
        "paso2_practica": {
            "titulo": "Práctica",
            "enunciado_latex": "Calcula $d/dx(3x^2)$ en $x=1$.",
            "respuesta_correcta": "6",
            "respuestas_aceptadas": ["6"],
            "pista": "Multiplica coeficiente por exponente.",
        },
        "paso3_reto_foto": {
            "titulo": "Reto",
            "enunciado_latex": "Deriva $f(x)=x^3-2x$ paso a paso.",
            "prerrequisito_evaluado": "Potencias",
            "instrucciones": "Muestra cada paso en tu hoja.",
        },
    }

    monkeypatch.setattr(
        api_ai_module,
        "generar_ejercicio_dinamico",
        lambda **_kwargs: ejercicio_simulado,
    )

    resp = client.post(
        "/api/generar-ejercicio",
        json={"materia": "Cálculo Diferencial", "tema": "Derivadas"},
    )
    assert resp.status_code == 200
    assert resp.get_json() == ejercicio_simulado


def test_api_generar_ejercicio_normaliza_desafio_y_alias_parcial_fni(
    client, monkeypatch: pytest.MonkeyPatch
) -> None:
    """POST /api/generar-ejercicio acepta 'desafio' y normaliza el alias heredado 'parcial_fni'."""
    import services.ai_generator as ai_gen_module

    payload_gemini = {
        "paso1_concepto": {
            "titulo": "Concepto",
            "enunciado_latex": "¿Cuál es la derivada de $x^2$?",
            "opciones": ["$2x$", "$x$", "$x^2$", "$2$"],
            "respuesta_correcta": "$2x$",
            "explicacion": "Por regla de la potencia.",
        },
        "paso2_practica": {
            "titulo": "Práctica",
            "enunciado_latex": "Calcula $d/dx(3x^2)$ en $x=1$.",
            "respuesta_correcta": "6",
            "respuestas_aceptadas": ["6"],
            "pista": "Multiplica coeficiente por exponente.",
        },
        "paso3_reto_foto": {
            "titulo": "Reto",
            "enunciado_latex": "Deriva $f(x)=x^3-2x$ paso a paso.",
            "prerrequisito_evaluado": "Potencias",
            "instrucciones": "Muestra cada paso en tu hoja.",
        },
    }

    prompts_capturados: list[str] = []

    def fake_invocar_gemini_json(contents, _config):
        prompts_capturados.append(str(contents[0]))
        return payload_gemini

    monkeypatch.setattr(ai_gen_module, "_invocar_gemini_json", fake_invocar_gemini_json)

    for diff_entrada in ("desafio", "parcial_fni"):
        resp = client.post(
            "/api/generar-ejercicio",
            json={
                "materia": "Cálculo Diferencial",
                "tema": "Derivadas",
                "dificultad": diff_entrada,
            },
        )
        assert resp.status_code == 200
        body = resp.get_json()
        assert body["dificultad"] == "desafio"

    assert len(prompts_capturados) == 2
    for prompt in prompts_capturados:
        assert "NIVEL DESAFÍO" in prompt
        assert "parcial" not in prompt.lower()
        assert "fni" not in prompt.lower()


def test_vocabulario_agnostico_frontend_y_limpieza_heredada() -> None:
    """Verifica el refactor agnóstico de etiquetas e identificadores en templates, CSS y JS."""
    root_dir = Path(__file__).resolve().parents[1]
    challenge_html = (
        root_dir / "templates" / "partials" / "challenge_modal.html"
    ).read_text(encoding="utf-8")
    skills_stats_html = (
        root_dir / "templates" / "partials" / "skills_stats.html"
    ).read_text(encoding="utf-8")
    skilltree_html = (
        root_dir / "templates" / "partials" / "skilltree.html"
    ).read_text(encoding="utf-8")
    modals_css = (root_dir / "static" / "css" / "modals.css").read_text(encoding="utf-8")
    challenge_js = (root_dir / "static" / "js" / "challenge.js").read_text(encoding="utf-8")
    diagnostic_js = (root_dir / "static" / "js" / "diagnostic.js").read_text(encoding="utf-8")
    main_js = (root_dir / "static" / "js" / "main.js").read_text(encoding="utf-8")
    skilltree_js = (root_dir / "static" / "js" / "skilltree.js").read_text(encoding="utf-8")
    state_js = (root_dir / "static" / "js" / "state.js").read_text(encoding="utf-8")

    # Nuevas etiquetas e identificadores obligatorios
    assert 'id="btn-diff-desafio"' in challenge_html
    assert 'data-diff="desafio"' in challenge_html
    assert "🔥 Nivel Desafío" in challenge_html
    assert "⚠️ Puntos clave que debes reforzar:" in skills_stats_html
    assert "Importancia del tema y tu progreso real por tema." in skilltree_html
    assert '.difficulty-pill.active[data-diff="desafio"]' in modals_css
    assert "🔥 +35 XP Nivel Desafío" in challenge_js
    assert "🏆 EVALUACIÓN FINAL" in diagnostic_js
    assert "Sigue reforzando estos temas" in diagnostic_js
    assert "¡Dominio alcanzado!" in diagnostic_js
    assert 'dom["btn-diff-desafio"]' in main_js
    assert "🏆 Evaluación Final" in skilltree_js
    assert '"🔥 Tema Esencial"' in state_js
    assert '"btn-diff-desafio"' in state_js

    # Sin vocabulario antiguo de parcial ni identificadores obsoletos
    for contenido in (
        challenge_html,
        skills_stats_html,
        skilltree_html,
        modals_css,
        challenge_js,
        diagnostic_js,
        main_js,
        skilltree_js,
    ):
        assert "Nivel Parcial" not in contenido
        assert "Fijo en Parcial" not in contenido
        assert "Simulacro de Parcial" not in contenido
        assert "SIMULACRO DE PARCIAL" not in contenido
        assert "btn-diff-parcial" not in contenido
        assert "¡Listo para el parcial!" not in contenido
        assert "Sigue reforzando para tu parcial" not in contenido
        assert "Dominio Parcial" not in contenido

    # Conserva limpieza heredada en state.js
    assert "delete cleanState.nota_parcial;" in state_js
    assert "delete cleanState.notas_parciales;" in state_js


def test_evaluacion_final_escalable_y_temporizador_proporcional() -> None:
    """Verifica selección balanceada (hasta 20), temporizador proporcional (300..1500s) y copy de Evaluación Final."""
    root_dir = Path(__file__).resolve().parents[1]
    diagnostic_js = (root_dir / "static" / "js" / "diagnostic.js").read_text(
        encoding="utf-8"
    )
    skilltree_js = (root_dir / "static" / "js" / "skilltree.js").read_text(
        encoding="utf-8"
    )

    # Constantes y funciones de Evaluación Final escalable
    assert "const SIMULACRO_MAX_QUESTIONS = 20;" in diagnostic_js
    assert "const SIMULACRO_SECONDS_PER_QUESTION = 60;" in diagnostic_js
    assert "const SIMULACRO_MIN_DURATION_SECONDS = 300;" in diagnostic_js
    assert "const SIMULACRO_MAX_DURATION_SECONDS = 1500;" in diagnostic_js
    assert "export function computeSimulacroDurationSeconds(" in diagnostic_js
    assert "export function buildSimulacroQuestionsForMateria(" in diagnostic_js
    assert "const SIMULACRO_DURATION_SECONDS = 300;" not in diagnostic_js
    assert "picked.slice(0, Math.min(5" not in diagnostic_js
    assert "if (picked.length >= 5) return;" not in diagnostic_js

    # Copy actualizado en resultados y preservación de claves persistidas
    assert "🏆 ¡EVALUACIÓN FINAL APROBADA!" in diagnostic_js
    assert "📝 EVALUACIÓN FINAL COMPLETADA" in diagnostic_js
    assert "¡Evaluación Final Aprobada!" in diagnostic_js
    assert "Temas de la Evaluación Final" in diagnostic_js
    assert "Tema acertado en la evaluación" in diagnostic_js
    assert "¡SIMULACRO APROBADO!" not in diagnostic_js
    assert "SIMULACRO FINALIZADO" not in diagnostic_js
    assert "¡Simulacro Aprobado!" not in diagnostic_js
    assert "Temas del Simulacro" not in diagnostic_js
    assert "Tema acertado en el simulacro" not in diagnostic_js
    assert "state.simulacros_mejor_nota" in diagnostic_js
    assert '"simulacros_aprobados"' in diagnostic_js

    # Tarjeta del nodo final en Camino refleja conteo dinámico y copy actualizado
    assert "4-5 preguntas · 05:00 min" not in skilltree_js
    assert "🏆 Iniciar Evaluación Final (+100 XP)" in skilltree_js

    # Confirmar bancos de preguntas clave para cálculo de duración
    aritmetica = json.loads(
        (root_dir / "data" / "materias" / "aritmetica.json").read_text(encoding="utf-8")
    )
    calculo_1 = json.loads(
        (root_dir / "data" / "materias" / "calculo_1.json").read_text(encoding="utf-8")
    )
    assert len(aritmetica["preguntas_examen"]) == 20
    assert len(calculo_1["preguntas_examen"]) == 20


def test_helper_rich_math_y_css_responsivo_badges() -> None:
    """Verifica el helper XSS-safe formatRichMathHtml/renderRichMath y wrapping responsivo de badges."""
    root_dir = Path(__file__).resolve().parents[1]
    state_js = (root_dir / "static" / "js" / "state.js").read_text(encoding="utf-8")
    diagnostic_js = (root_dir / "static" / "js" / "diagnostic.js").read_text(
        encoding="utf-8"
    )
    challenge_js = (root_dir / "static" / "js" / "challenge.js").read_text(
        encoding="utf-8"
    )
    modals_css = (root_dir / "static" / "css" / "modals.css").read_text(encoding="utf-8")
    base_css = (root_dir / "static" / "css" / "base.css").read_text(encoding="utf-8")

    # Helper compartido en state.js
    assert "export function formatRichMathHtml(" in state_js
    assert "export function renderRichMath(" in state_js
    assert "escapeHtml(rawText" in state_js
    assert "@@MATHBLOCK_" in state_js

    # Integrado en diagnostic.js y challenge.js
    assert "formatRichMathHtml" in diagnostic_js
    assert "renderRichMath" in diagnostic_js
    assert "formatRichMathHtml" in challenge_js

    # Reglas responsivas para badges largos y KaTeX en móvil
    assert "#ai-result-prereq-badge" in modals_css
    assert "overflow-wrap: anywhere;" in modals_css
    assert "white-space: normal;" in modals_css
    assert ".option-label {" in base_css
    assert ".math-prompt-box .katex" in base_css


def test_primer_nodo_materia_nueva_siempre_activo() -> None:
    """Verifica que ensureMateriaFirstNodeActive active el nodo #1 en materias nuevas sin romper progreso."""
    root_dir = Path(__file__).resolve().parents[1]
    state_js = (root_dir / "static" / "js" / "state.js").read_text(encoding="utf-8")
    skilltree_js = (root_dir / "static" / "js" / "skilltree.js").read_text(
        encoding="utf-8"
    )
    main_js = (root_dir / "static" / "js" / "main.js").read_text(encoding="utf-8")

    assert "export function ensureMateriaFirstNodeActive(" in state_js
    assert 'st === "active" || st === "unlocked" || st === "blocker"' in state_js
    assert 'state.nodos_estado[firstNodeId] = "active";' in state_js
    assert "state.nodos_pasos[firstNodeId] = 0;" in state_js
    assert "ensureConsistentNodeStatesForStage(state.etapa, { persist: false });" in state_js
    assert "ensureMateriaFirstNodeActive(materia, { markInitiated: isTester });" in skilltree_js
    assert "ensureMateriaFirstNodeActive(activeMat" in main_js
    assert 'else if (status === "active") iconClass = "bi-star-fill";' in skilltree_js
    assert 'floatTag.textContent = status === "blocker" ? "¡REFUERZO!" : "¡EMPEZAR!";' in skilltree_js


def test_vista_materias_dos_niveles_y_selector_agrupado(client) -> None:
    """Verifica la navegación Materias Grandes -> Submaterias, selector topbar agrupado y mapa curricular."""
    root_dir = Path(__file__).resolve().parent.parent
    materias_html = (root_dir / "templates" / "partials" / "materias.html").read_text(
        encoding="utf-8"
    )
    navbar_html = (root_dir / "templates" / "partials" / "navbar.html").read_text(
        encoding="utf-8"
    )
    skilltree_js = (root_dir / "static" / "js" / "skilltree.js").read_text(encoding="utf-8")
    main_js = (root_dir / "static" / "js" / "main.js").read_text(encoding="utf-8")
    state_js = (root_dir / "static" / "js" / "state.js").read_text(encoding="utf-8")
    network_js = (root_dir / "static" / "js" / "network.js").read_text(encoding="utf-8")
    mapa_md = root_dir / "docs" / "MAPA_CURRICULAR.md"

    skilltree_css = (root_dir / "static" / "css" / "skilltree.css").read_text(encoding="utf-8")

    assert "onclick=" not in materias_html.lower()
    assert "onclick=" not in navbar_html.lower()
    assert 'id="topbar-subject-menu"' in navbar_html
    assert "export function getActiveCurriculumGroups(" in state_js
    assert "renderMateriasGroupsOverview" in skilltree_js
    assert "renderMateriaGroupDetail" in skilltree_js
    assert "Volver a materias" in skilltree_js
    assert "subject-group-detail-topbar" in skilltree_js
    assert "subject-group-context-panel" in skilltree_js
    assert "subject-group-routes-divider" in skilltree_js
    assert "onboarding-syllabus-unit" in skilltree_js
    assert "onboarding-meta-chip" in skilltree_js
    assert ".subject-group-context-panel {" in skilltree_css
    assert ".onboarding-syllabus-details {" in skilltree_css
    assert "renderTopbarSubjectMenu" in main_js
    assert "findGroupForMateria" in network_js
    assert mapa_md.exists()

    resp = client.get("/")
    assert resp.status_code == 200
    assert 'id="topbar-subject-menu"' in resp.get_data(as_text=True)


def test_barajado_opciones_radar_materia_y_ux_movil_mis_skills(client) -> None:
    """Verifica Fisher-Yates en examen/Paso 1, radar acotado por materia/grupo, resumen limpio y UX móvil."""
    root_dir = Path(__file__).resolve().parent.parent
    state_js = (root_dir / "static" / "js" / "state.js").read_text(encoding="utf-8")
    diagnostic_js = (root_dir / "static" / "js" / "diagnostic.js").read_text(encoding="utf-8")
    challenge_js = (root_dir / "static" / "js" / "challenge.js").read_text(encoding="utf-8")
    skilltree_js = (root_dir / "static" / "js" / "skilltree.js").read_text(encoding="utf-8")
    main_js = (root_dir / "static" / "js" / "main.js").read_text(encoding="utf-8")
    diagnostic_html = (root_dir / "templates" / "partials" / "diagnostic.html").read_text(
        encoding="utf-8"
    )
    skills_html = (root_dir / "templates" / "partials" / "skills_stats.html").read_text(
        encoding="utf-8"
    )
    base_css = (root_dir / "static" / "css" / "base.css").read_text(encoding="utf-8")
    skilltree_css = (root_dir / "static" / "css" / "skilltree.css").read_text(encoding="utf-8")

    # 1. Barajado puro Fisher-Yates en state.js y uso en diagnostic.js y challenge.js
    assert "export function shuffleArrayFisherYates(" in state_js
    assert "export function shuffleQuestionOptions(" in state_js
    assert "export function formatMathTitleHtml(" in state_js
    assert "attachShuffledOptions" in diagnostic_js
    assert "shuffleQuestionOptions" in diagnostic_js
    assert "prepareShuffledPaso1" in challenge_js
    assert "shuffleQuestionOptions" in challenge_js

    # 2. Radar estrictamente limitado por materia (4-6 ejes) y formato multilínea móvil
    assert "const RADAR_MAX_AXES = 6;" in diagnostic_js
    assert "export function formatRadarAxisLabel(" in diagnostic_js
    assert "export function buildMateriaRadarData(" in diagnostic_js
    assert "buildMateriaRadarData(materia," in diagnostic_js

    # 3. Resumen final escaneable (métricas, chips de repaso, filtros y KaTeX)
    assert "onclick=" not in diagnostic_html.lower()
    assert 'id="diag-result-metrics"' in diagnostic_html
    assert 'id="diag-breakdown-filters"' in diagnostic_html
    assert "renderSimulacroBreakdownList" in diagnostic_js
    assert "diag-review-chip" in diagnostic_js
    assert "formatMathTitleHtml" in diagnostic_js
    assert ".diag-result-metrics {" in base_css
    assert ".diag-review-chip {" in base_css

    # 4. Mis Skills: radar enfocado por materia / áreas globales y responsividad móvil
    assert "onclick=" not in skills_html.lower()
    assert 'id="btn-skills-radar-subject"' in skills_html
    assert 'id="btn-skills-radar-groups"' in skills_html
    assert "buildCurriculumGroupsRadarData" in skilltree_js
    assert "export function setSkillsRadarMode(" in skilltree_js
    assert "setSkillsRadarMode" in main_js
    assert ".skills-radar-toggle {" in skilltree_css
    assert ".skills-subject-selector {" in skilltree_css

    resp = client.get("/")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)
    assert 'id="diag-result-metrics"' in html
    assert 'id="btn-skills-radar-subject"' in html
    assert 'id="btn-skills-radar-groups"' in html


def test_mis_skills_selector_agrupado_acordeones_filtros_y_orden_prioritario(client) -> None:
    """Valida el rediseño escalable de Mis Skills: selector en 2 niveles, orden prioritario, acordeones y filtros."""
    root_dir = Path(__file__).resolve().parent.parent
    skills_html = (root_dir / "templates" / "partials" / "skills_stats.html").read_text(
        encoding="utf-8"
    )
    skilltree_js = (root_dir / "static" / "js" / "skilltree.js").read_text(encoding="utf-8")
    main_js = (root_dir / "static" / "js" / "main.js").read_text(encoding="utf-8")
    state_js = (root_dir / "static" / "js" / "state.js").read_text(encoding="utf-8")
    skilltree_css = (root_dir / "static" / "css" / "skilltree.css").read_text(encoding="utf-8")

    # Cero JS o CSS inline en HTML
    assert "onclick=" not in skills_html.lower()
    assert "style=" not in skills_html.lower()

    # 1. Selector agrupado en 2 niveles (Materias Grandes -> Submaterias)
    assert 'id="skills-subject-selector"' in skills_html
    assert 'id="skills-group-selector"' in skills_html
    assert 'id="skills-subsubject-selector"' in skills_html
    assert "skills-group-chip" in skilltree_js
    assert "skills-subsubject-pill" in skilltree_js
    assert "selectSkillsMateria" in skilltree_js
    assert "skillsSelectedGroupId" in state_js
    assert "skillsSelectedGroupId" in main_js

    # 2. Orden vertical prioritario:
    # Selector -> KPIs -> Radar -> Puntos clave + Baúl de Errores -> Desglose por Unidades
    idx_selector = skills_html.index('id="skills-subject-selector"')
    idx_kpis = skills_html.index('id="skills-kpi-mastery"')
    idx_radar = skills_html.index('id="card-skills-radar"')
    idx_warnings = skills_html.index('id="card-pre-exam-warnings"')
    idx_vault = skills_html.index('id="card-error-vault"')
    idx_breakdown = skills_html.index('id="card-skills-breakdown"')
    assert idx_selector < idx_kpis < idx_radar < idx_warnings < idx_vault < idx_breakdown

    # 3. Acordeones por unidad, botón Expandir/Colapsar y filtros rápidos de estado
    assert 'id="btn-skills-toggle-all-units"' in skills_html
    assert 'id="skills-topic-filters"' in skills_html
    for filter_key, label in (
        ("all", "Todos"),
        ("pending", "Pendientes"),
        ("unlocked", "Dominados"),
        ("error", "Con error"),
    ):
        assert f'data-topic-filter="{filter_key}"' in skills_html
        assert label in skills_html

    assert "export function setSkillsTopicFilter(" in skilltree_js
    assert "export function toggleAllSkillsUnits(" in skilltree_js
    assert "skills-unit-accordion" in skilltree_js
    assert "skills-topic-row" in skilltree_js
    assert "setSkillsTopicFilter" in main_js
    assert "toggleAllSkillsUnits" in main_js

    # 4. CSS responsivo sin desbordamiento horizontal y controles táctiles >= 44px
    assert ".skills-group-selector {" in skilltree_css
    assert ".skills-subsubject-selector {" in skilltree_css
    assert ".skills-unit-accordion {" in skilltree_css
    assert ".skills-topic-row {" in skilltree_css
    assert ".skills-filter-chip {" in skilltree_css
    assert "min-height: 44px;" in skilltree_css

    # 5. Renderizado completo en GET /
    resp = client.get("/")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)
    for required_id in (
        "skills-group-selector",
        "skills-subsubject-selector",
        "btn-skills-toggle-all-units",
        "skills-topic-filters",
        "card-error-vault",
        "card-skills-breakdown",
    ):
        assert f'id="{required_id}"' in html


def test_materias_buscador_rapido_y_grafo_enfocado_controles_externos(client) -> None:
    """Valida buscador rápido en Materias, grafo enfocado (Mi ruta + grupos sin Mapa global) y punto de partida colapsable."""
    root_dir = Path(__file__).resolve().parent.parent
    materias_html = (root_dir / "templates" / "partials" / "materias.html").read_text(
        encoding="utf-8"
    )
    skilltree_html = (root_dir / "templates" / "partials" / "skilltree.html").read_text(
        encoding="utf-8"
    )
    skilltree_js = (root_dir / "static" / "js" / "skilltree.js").read_text(encoding="utf-8")
    network_js = (root_dir / "static" / "js" / "network.js").read_text(encoding="utf-8")
    main_js = (root_dir / "static" / "js" / "main.js").read_text(encoding="utf-8")
    state_js = (root_dir / "static" / "js" / "state.js").read_text(encoding="utf-8")
    skilltree_css = (root_dir / "static" / "css" / "skilltree.css").read_text(encoding="utf-8")

    # Cero JS o CSS inline en materias.html y en el bloque de inicio de materia
    assert "onclick=" not in materias_html.lower()
    assert "style=" not in materias_html.lower()
    assert "onclick=" not in skilltree_html.lower()
    onboarding_start = skilltree_html.index('id="subject-onboarding-card"')
    onboarding_end = skilltree_html.index('id="camino-main-row"')
    onboarding_block = skilltree_html[onboarding_start:onboarding_end]
    assert "style=" not in onboarding_block.lower()

    # 1. Rediseño de "Configura tu punto de partida": hero compacto + 2 tarjetas arriba + temario colapsable abajo
    assert 'id="onboarding-meta-row"' in onboarding_block
    assert '<details id="onboarding-syllabus-details"' in onboarding_block
    assert 'id="onboarding-syllabus-content"' in onboarding_block
    assert 'id="onboarding-topics-preview"' not in onboarding_block
    assert onboarding_block.index('id="btn-start-from-scratch"') < onboarding_block.index(
        'id="onboarding-syllabus-details"'
    )
    assert onboarding_block.index('id="btn-start-placement-exam"') < onboarding_block.index(
        'id="onboarding-syllabus-details"'
    )
    assert "Ver temario del curso" in skilltree_js
    assert "is-subject-onboarding" in skilltree_js
    assert "max-width: 820px;" in skilltree_css
    assert "#view-camino.is-subject-onboarding #camino-main-row {" in skilltree_css

    # 2. Buscador rápido en Materias
    assert 'id="materias-search-input"' in materias_html
    assert 'id="btn-materias-search-clear"' in materias_html
    assert "export function setMateriasSearchQuery(" in skilltree_js
    assert "renderMateriasSearchResults" in skilltree_js
    assert "setMateriasSearchQuery" in main_js
    assert "materiasSearchQuery" in state_js
    assert ".materias-search-input {" in skilltree_css

    # 3. Barra de modos del grafo enfocados (Mi ruta + Materias Grandes, SIN Mapa global)
    assert 'id="network-mode-bar"' in materias_html
    assert 'networkFilterMode: "my_route"' in state_js
    assert "export function setNetworkFilterMode(" in network_js
    assert "getFilteredNetworkData" in network_js
    assert "renderNetworkModeBar" in network_js
    assert "fitNetworkComfortably" in network_js
    assert '"Mi ruta"' in network_js
    assert 'chipMode: "group"' in network_js
    assert '"Mapa global"' not in network_js
    assert 'chipMode: "global"' not in network_js
    assert "getActiveCurriculumGroups" in network_js
    assert "dimOpacity: 0.18" in network_js

    # Sin nombres legacy hardcodeados en network.js
    assert "Álgebra de\\nSupervivencia" not in network_js
    assert "Trigonometría\\nAplicada" not in network_js

    # 4. Controles de zoom/navegación ubicados FUERA del contenedor .network-canvas-shell
    idx_shell_open = materias_html.index('<div class="network-canvas-shell">')
    idx_canvas = materias_html.index('id="knowledge-network-canvas"')
    idx_controls_toolbar = materias_html.index('<div class="network-controls-toolbar')
    idx_btn_zoom = materias_html.index('id="btn-net-zoom-in"')
    assert idx_shell_open < idx_canvas < idx_controls_toolbar < idx_btn_zoom
    # Verificar que .network-canvas-shell se cierra antes de .network-controls-toolbar
    shell_segment = materias_html[idx_shell_open:idx_controls_toolbar]
    assert 'id="btn-net-zoom-in"' not in shell_segment
    assert ".network-controls-toolbar {" in skilltree_css
    assert ".network-mode-bar {" in skilltree_css

    # 5. Renderizado completo en GET /
    resp = client.get("/")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)
    for required_id in (
        "onboarding-meta-row",
        "onboarding-syllabus-details",
        "onboarding-syllabus-content",
        "materias-search-input",
        "btn-materias-search-clear",
        "network-mode-bar",
        "knowledge-network-canvas",
        "btn-net-zoom-in",
        "btn-net-fit",
    ):
        assert f'id="{required_id}"' in html
