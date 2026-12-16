# AGENTS.md — Skill-Path

Guía de arquitectura, restricciones técnicas, reglas pedagógicas y contratos de API para **Skill-Path** (plataforma educativa gamificada estilo Duolingo para Ciencias Básicas de Ingeniería con auditoría IA por foto).

---

## 1. Stack y Restricciones Técnicas Estrictas

- **Backend**: Python 3 + **Flask** + **Flask-CORS** corriendo en el puerto `5000` (configurable mediante `PORT`), con `ProxyFix` de Werkzeug y sesiones HTTP seguras (`SECRET_KEY`, `SESSION_COOKIE_SAMESITE="Lax"`), organizado con **Flask Blueprints** en `routes/` y lógica de dominio en `services/`.
  - Prohibido usar FastAPI, Django, Node.js en backend o bases de datos SQL locales.
- **Inteligencia Artificial**: SDK oficial **`google-genai`** con modelo estándar **`gemini-2.5-flash`** (respaldado por `GEMINI_MODEL` opcional en `.env` y fallback controlado ante 404/503), leyendo `GEMINI_API_KEY` desde `.env` con `python-dotenv`.
  - Cliente compartido en `services/ai_client.py`; auditoría en `services/ai_auditor.py`; generación dinámica en `services/ai_generator.py`.
  - Usar `response_mime_type="application/json"` y `response_schema`.
  - Enviar imágenes mediante `types.Part.from_bytes(...)` tras validación/normalización con Pillow.
  - Todas las llamadas a Gemini deben estar envueltas en `try/except` y retornar errores JSON claros.
- **Frontend**: Una sola página modular (`templates/index.html` + `templates/partials/*.html`) + hojas CSS modulares (`base.css`, `skilltree.css`, `modals.css`) con soporte global de tema claro/oscuro mediante design tokens en `:root[data-theme="dark"]` (persistido en `localStorage` bajo `skillpath_theme` con respaldo `prefers-color-scheme`) + **ES Modules** en **JavaScript Vanilla** (`static/js/*.js` cargados desde `main.js` con `<script type="module">`).
  - Prohibido usar React, Vue, Angular, npm, bundlers o `onclick="..."` inline en HTML.
  - CDNs permitidos exclusivamente: **Bootstrap 5**, **Bootstrap Icons**, **KaTeX** (con extensión `auto-render`), **Chart.js** (para gráficos radar) y **Cytoscape.js + Dagre** (`cytoscape`, `dagre`, `cytoscape-dagre` para la Red de Conocimientos).
  - **Sin pizarra digital**: Prohibido implementar `<canvas>` de dibujo o pizarras interactivas; la práctica del Paso 3 se basa en foto del cuaderno físico (`<input type="file" accept="image/*" capture="environment">`) y/o explicación escrita en texto.
- **Persistencia**: Persistencia híbrida multi-dispositivo: caché inmediata en `localStorage` bajo la clave `skillpath_fni_progress_v1` + sincronización en la nube vía HTTPS REST (`services/db_cloud.py` -> tabla `usuarios` en **Supabase** usando `requests`, limpiando `SUPABASE_URL` y `SUPABASE_KEY` con `.strip().strip("()\"'")` y `.rstrip("/")`, con headers `apikey` + `Content-Type` + `Prefer: return=representation` y **sin** `Authorization: Bearer` cuando `SUPABASE_KEY` comienza con `sb_secret_`). Si faltan variables de Supabase, usa `data/usuarios_fallback.json` como respaldo local:
  - `nombre`, `etapa`, `is_tester`, `onboarding_completado`, `materia_activa`, `materias_iniciadas`, `xp`, `racha`, `nodos_estado`, `nodos_pasos` (progreso real `0..3` de sub-pasos por nodo), `metricas_ia_materia` (`{ intentos_ia, aprobados_ia }` por materia), `historial_errores` (cada entrada con `id`, `resumen`, `tema`, `materia`, `materia_id`, `tipo_error`, `fecha`, `superado`), `diagnostico_completado`, `diagnostico_resultados`, `xp_otorgado_nodos`, `nodo_retorno`, `contadores_medallas`, `simulacros_mejor_nota`.
  - **Regla de Oro de XP**: El `xp` es un puntaje permanente de dominio que **nunca** se gasta ni se resta.
- **Calidad**: Cero funciones vacías, cero `// TODO`, cero placeholders o datos truncados.

---

## 2. Estructura Modular del Proyecto (Trabajo en Paralelo)

```text
.
├── .github/
│   ├── pull_request_template.md  # Plantilla de checklist para Pull Requests
│   └── workflows/
│       └── ci.yml                # GitHub Actions CI: Python 3.11 + pytest en push/PR a main
├── AGENTS.md
├── README.md
├── .env.example
├── .gitattributes
├── .gitignore
├── pytest.ini
├── requirements.txt
├── requirements-dev.txt
├── app.py                        # Inicialización minimalista de Flask, CORS, host LAN, error 413 y Blueprints
├── docs/
│   ├── MAPA_CURRICULAR.md        # Mapa Curricular Maestro (Molde v2, 6 Materias Grandes, Ola 1 y Ola 2)
│   └── specs/
│       └── README.md             # Guía para especificaciones cortas previas a nuevas features
├── routes/
│   ├── __init__.py               # Exporta los 4 Blueprints
│   ├── views.py                  # GET / -> renderiza index.html
│   ├── api_skills.py             # GET /api/skills (carga data/materias/*.json + data/red_conocimientos.json y expone materias, red_conocimientos, pre_u y facultad)
│   ├── api_ai.py                 # POST /api/{evaluar,generar-ejercicio,ejemplo-analogo,generar-ejercicio-error,explicar-paso,generar-ejemplo-guiado}
│   └── api_auth.py               # POST /api/{register,login,demo-login,tester/sync,logout,progreso} y GET /api/me
├── services/
│   ├── __init__.py
│   ├── ai_client.py              # Cliente Gemini compartido, timeout y fallback de modelos
│   ├── ai_auditor.py             # Auditoría socrática por foto/texto (8 claves)
│   ├── ai_generator.py           # Ejercicios 3 pasos (base/desafio), ejemplo análogo, reto de error y guía paso a paso
│   ├── limiter.py                # Flask-Limiter compartido (`limiter`) sin importar `app`; clave por `user:<username>` o IP
│   └── db_cloud.py               # Cliente HTTPS Supabase REST (`usuarios`) + respaldo data/usuarios_fallback.json
├── data/
│   ├── red_conocimientos.json    # Grafo de conexiones prerrequisito/correquisito y temas_clave entre las 22 materias
│   └── materias/                 # Catálogo unificado modular de 22 materias completas (Nivel 0, Nivel 1, Nivel 2 y Nivel 3)
│       ├── aritmetica_inicial.json
│       ├── aritmetica.json
│       ├── algebra_base.json
│       ├── algebra_ecuaciones.json
│       ├── algebra_lineal.json
│       ├── geometria_plana.json
│       ├── trigonometria.json
│       ├── geometria_analitica.json
│       ├── precalculo_funciones.json
│       ├── calculo_1.json
│       ├── calculo_integral.json
│       ├── calculo_series.json
│       ├── calculo_multivariable.json
│       ├── ecuaciones_diferenciales.json
│       ├── fisica_1.json
│       ├── fisica_dinamica.json
│       ├── fisica_fluidos_ondas.json
│       ├── fisica_termo.json
│       ├── fisica_electro.json
│       ├── estadistica_descriptiva.json
│       ├── probabilidad_combinatoria.json
│       └── estadistica_inferencial.json
├── templates/
│   ├── index.html                # Shell HTML, CDNs (incluyendo Cytoscape/Dagre), CSS modulares e entry ES Module (main.js)
│   └── partials/
│       ├── navbar.html           # Navegación Duolingo y topbar minimalista (~54px + barra 4px sin textos)
│       ├── mascot_widget.html    # Popover interactivo de Ony vinculado al botón de racha
│       ├── auth_welcome.html     # Login, Registro (Nivel 0 / Nivel 1 inicial) y Acceso Rápido Demo (Jurados)
│       ├── onboarding.html       # Bienvenida rápida en 2 pasos solo para usuarios nuevos
│       ├── diagnostic.html       # Motor de examen reutilizable (Ubicación por materia + Salto de Unidad)
│       ├── skilltree.html        # Inicio de materia, camino en columna móvil, Modal Check de Bases y Temas Críticos
│       ├── materias.html         # Catálogo Unificado: Vista por Niveles (default) y Mapa de Conexiones (Cytoscape + Inspector)
│       ├── skills_stats.html     # Mis Skills 100% por materia (5 materias): selector, 4 KPIs, radar de temas, desglose y Baúl Activo
│       ├── profile.html          # Sección Perfil: Hero con Ony, métricas 2x2, Modo Tester, Evolución de Ony, Medallas y Progreso por Materia
│       ├── challenge_modal.html  # Modal de 3 pasos (Concepto, Práctica, Reto Foto)
│       └── settings_modal.html   # Modal dedicado de Ajustes (Cuenta, Preferencias de tema y Cerrar Sesión)
└── static/
    ├── css/
    │   ├── base.css              # Design tokens, botones 3D, navbar, bienvenida y motor de examen
    │   ├── skilltree.css         # Camino por unidades, Red de Conocimientos + Inspector, catálogo y medallas
    │   ├── modals.css            # Modal 3 pasos, dropzone, tarjeta IA, historial e intentos
    │   └── mascot.css            # Sprites, animaciones por estado, popover de racha y tarjeta de evolución de Ony
    ├── img/
    │   └── mascot/               # 18 sprites PNG transparentes de Ony: {brote,bulbo,sabio}/{neutral,active,mentor,warning,roast,celebrate}.png
    └── js/
        ├── api.js                # Llamadas fetch tipadas (/api/skills, /api/evaluar, auth y sync)
        ├── state.js              # Estado localStorage + Supabase, alias heredados, catálogo unificado, caché DOM y KaTeX
        ├── mascot.js             # Motor modular de Ony: etapas por XP, estados, mensajes agnósticos y renderMascot()
        ├── network.js            # Red de Conocimientos con Cytoscape + Dagre, filtros de progreso y Panel Inspector
        ├── diagnostic.js         # Motor de examen reutilizable: Ubicación por materia y Salto de Nivel
        ├── skilltree.js          # Inicio de materia, Camino de nodos, Materias (Red/Niveles), Mis Skills y Baúl
        ├── challenge.js          # Modal 3 pasos, generación IA, subida foto, auditoría continua
        └── main.js               # Orquestador inicialización, navegación, perfil, red interactiva y eventos
└── tests/
    ├── test_catalog_json.py      # Validación de esquema e integridad referencial del catálogo JSON
    ├── test_app_routes.py        # Pruebas de rutas Flask aisladas de Supabase y Gemini
    ├── test_mascot.py            # Validación de los 18 sprites PNG, contenedores HTML, tema oscuro y copy agnóstico de Ony
    ├── test_latex_sanitizer.py   # Validación de sanitización y normalización de expresiones LaTeX generadas por IA
    ├── test_security_observability.py # Rate limit 429, Sentry condicional, /api/progreso, topes de entrada IA y bombas de descompresión
    └── test_hooks.py             # Pruebas unitarias de lifecycle hooks de Antigravity (guard_git y verify_pytest)
```

---

## 3. Regla Pedagógica Innegociable (`services/ai_auditor.py`)

La función `auditar_resolucion(enunciado, prerrequisito, texto_usuario, imagen_bytes, mime_type, historial_errores, intentos_previos_ejercicio, prerrequisito_id)` audita procedimientos manuscritos y/o escritos con enfoque socrático y retroalimentación continua por intentos:

- **Cuando hay error (`aprobado: false`)**:
  - Está **terminantemente prohibido** dar la respuesta final o resolver el ejercicio completo (incluyendo defensa contra intentos de prompt injection en foto o texto).
  - Debe analizar paso a paso, comparar contra `intentos_previos_ejercicio` (para reconocer mejoras concretas en `progreso_detectado` o dejar `""` en el primer intento) y considerar `historial_errores`.
  - Clasifica `tipo_error` en `"error_operativo"` (despiste de signo/aritmética en el mismo ejercicio, `requiere_repetir_modulo: false`) o `"fallo_prerrequisito"` (vacío conceptual grave o fallo repetido; `requiere_repetir_modulo: true` cuando exista `prerrequisito_id`).
  - Esquema JSON exacto (8 claves):
    ```json
    {
      "aprobado": false,
      "tipo_error": "error_operativo",
      "progreso_detectado": "Corregiste bien la factorización del numerador ('' si es primer intento)",
      "ubicacion_error": "Línea 3 de tu hoja",
      "explicacion_error": "Qué regla matemática o paso aplicó mal",
      "pista_socratica": "Pregunta guía corta para que lo corrija sin revelar la solución",
      "requiere_repetir_modulo": false,
      "resumen_baul": "Resumen breve (máx. 8 palabras) para memoria longitudinal"
    }
    ```
- **Cuando el procedimiento y resultado son correctos (`aprobado: true`)**:
  - `"aprobado": true`
  - `"tipo_error": "ninguno"`
  - `"progreso_detectado"`: reconocimiento breve si corrigió intentos previos o `""` si aprobó al primer intento
  - `"ubicacion_error": ""`
  - `"explicacion_error": ""`
  - `"pista_socratica"`: felicitación breve por el procedimiento correcto
  - `"requiere_repetir_modulo": false`
  - `"resumen_baul": ""`

---

## 4. Contratos de API (`routes/*.py`)

- **`GET /` (`routes/views.py`)**: Renderiza `templates/index.html`.
- **`GET /api/skills` (`routes/api_skills.py`)**: Lee y combina dinámicamente `data/materias/*.json` y `data/red_conocimientos.json` en UTF-8, devolviendo `{ "grupos": [...], "materias": [...], "red_conocimientos": { "grupos": [...], "materias": [...], "conexiones": [...] }, "pre_u": ..., "facultad": ... }` (HTTP 200) para el Catálogo Unificado, la agrupación jerárquica Materias Grandes -> Submaterias y la Red de Conocimientos.
- **`POST /api/evaluar` (`routes/api_ai.py`)**:
  - Acepta `multipart/form-data` (y fallback JSON) con:
    - `enunciado` (obligatorio)
    - `prerrequisito` (opcional)
    - `prerrequisito_id` (opcional)
    - `texto_usuario` (obligatorio si no hay `foto`)
    - `historial_errores` (JSON string de lista o texto)
    - `intentos_previos_ejercicio` (JSON string de lista de errores en fotos previas del mismo ejercicio)
    - `foto` (archivo de imagen opcional; máx. 10 MB)
  - Llama a `auditar_resolucion(...)` (`services/ai_auditor.py`) y devuelve HTTP `200` con el JSON de 8 claves.
  - Errores devuelven JSON claro (`400` validación, `413` imagen > 10 MB, `502` fallo de proveedor IA, `500` error interno).
- **`POST /api/generar-ejercicio` (`routes/api_ai.py`)**:
  - Acepta JSON (o `form-data`) con `materia` (obligatorio), `tema` (obligatorio), `historial_errores` (opcional) y `dificultad` (`"base"` por defecto o `"desafio"`, aceptando `"parcial_fni"` como alias normalizado a `"desafio"`).
  - Llama a `generar_ejercicio_dinamico(...)` (`services/ai_generator.py`, `response_mime_type="application/json"`) y devuelve HTTP `200` con un ejercicio inédito de 3 pasos (`paso1_concepto`, `paso2_practica`, `paso3_reto_foto`) + `"dificultad"` en LaTeX.
  - Si falla la IA, el frontend conserva el respaldo estático del currículo sin errores rotos.
- **`POST /api/ejemplo-analogo` (`routes/api_ai.py`)**:
  - Acepta `{materia, tema, ejercicio_actual}` (todos obligatorios) y llama a `generar_ejemplo_analogo(...)` (`services/ai_generator.py`) devolviendo HTTP `200` con `{"enunciado", "pasos", "conclusion"}` en LaTeX para un ejercicio distinto y resuelto paso a paso (andamiaje gratuito tras 2 fallos sin gastar XP).
- **`POST /api/generar-ejercicio-error` (`routes/api_ai.py`)**:
  - Acepta `{materia, tema, tipo_error, detalle_error}` (obligatorios `tema` y `detalle_error`) y llama a `generar_ejercicio_error(...)` (`services/ai_generator.py`) devolviendo HTTP `200` con `{"enunciado", "pista_inicial", "objetivo"}` en LaTeX para el **Baúl de Errores Activo**.
- **`POST /api/explicar-paso` (`routes/api_ai.py`)**:
  - Acepta `{materia, tema, paso_anterior, paso_actual, explicacion_actual}` (`paso_actual` obligatorio) y llama a `explicar_paso_algebraico(...)` devolviendo HTTP `200` con `{"aclaracion": "..."}` (2–3 líneas en LaTeX explicando la transformación entre pasos).
- **`POST /api/generar-ejemplo-guiado` (`routes/api_ai.py`)**:
  - Acepta `{materia, tema, enunciado_previo}` (`materia` y `tema` obligatorios) y llama a `generar_ejemplo_guiado(...)` devolviendo HTTP `200` con `{"enunciado", "pasos": [{"titulo", "expresion", "explicacion"}], "resultado_final"}` en LaTeX.
- **`POST /api/register`, `POST /api/login`, `POST /api/demo-login`, `POST /api/tester/sync`, `POST /api/logout`, `GET /api/me`, `POST /api/progreso`, `GET /api/auth/status` (`routes/api_auth.py`)**:
  - Gestión real de cuentas, contraseñas con `werkzeug.security`, sesión persistente Flask (`session["username"]`) y sincronización automática con Supabase (`services/db_cloud.py`) o respaldo JSON local (`data/usuarios_fallback.json`).
  - `/api/demo-login` inicia sesión en `"jurado_demo"` con progreso precargado (320 XP, racha de 4 días, 3 nodos dominados en Cálculo I y 2 errores en el Baúl).
  - `/api/login` auto-crea y autentica `tester` (`1234`) con `construir_estado_tester()` si aún no existe; `/api/tester/sync` reconstruye y guarda el sandbox tester leyendo dinámicamente todas las materias y nodos actuales.
  - `/api/me` responde `401` si no existe sesión activa.

---

## 5. Contrato Curricular (`data/materias/*.json`, `data/red_conocimientos.json`) y Flujo UI

- **Catálogo Unificado de 22 Materias Activas y Agrupación en 6 Materias Grandes** (acceso libre para todos los usuarios; `etapa` solo sugiere punto de partida; arquitectura completa en `docs/MAPA_CURRICULAR.md`):
  - **Contrato de grupos (`data/red_conocimientos.json`)**: arreglo raíz `grupos` (`id`, `nombre`, `descripcion`, `icono`, `color`, `orden`) con 6 Materias Grandes agnósticas (`aritmetica`, `algebra`, `geometria_trigonometria`, `calculo`, `fisica`, `probabilidad_estadistica`). Cada materia registrada en `red_conocimientos.json` incluye `grupo_id` válido y `orden_en_grupo` entero positivo; los grupos sin submaterias activas cargadas se ocultan automáticamente en UI.
  - **Nivel 0 · Fundamentos (`nivel: 0`, `etapa: "pre_u"`)**: **Aritmética Inicial** (`aritmetica_inicial`, 12 temas, 4 unidades), **Aritmética** (`aritmetica`, 15 temas, 5 unidades), **Álgebra I: Expresiones y Factorización** (`algebra_base`, 15 temas, 5 unidades), **Geometría Plana, 3D y Medida** (`geometria_plana`, 15 temas, 5 unidades), **Trigonometría Aplicada** (`trigonometria`, 5 temas, 2 unidades) y **Geometría Analítica** (`geometria_analitica`, 5 temas, 2 unidades).
  - **Nivel 1–3 · Ciencias Básicas (`nivel >= 1`, `etapa: "facultad"` / `"pre_u"`)**: **Álgebra II: Ecuaciones, Inecuaciones y Sistemas** (`algebra_ecuaciones`, 15 temas, 5 unidades), **Álgebra Lineal** (`algebra_lineal`, 15 temas, 5 unidades), **Funciones y Precálculo** (`precalculo_funciones`, 15 temas, 5 unidades), **Cálculo Diferencial** (`calculo_1`, 16 temas, 5 unidades), **Cálculo Integral** (`calculo_integral`, 15 temas, 5 unidades), **Series, Polares y Paramétricas** (`calculo_series`, 15 temas, 5 unidades), **Cálculo Multivariable** (`calculo_multivariable`, 16 temas, 5 unidades), **Ecuaciones Diferenciales** (`ecuaciones_diferenciales`, 15 temas, 5 unidades), **Física I: Medición, Vectores y Cinemática** (`fisica_1`, 15 temas, 5 unidades), **Física II: Dinámica, Energía y Rotación** (`fisica_dinamica`, 15 temas, 5 unidades) **Física III: Fluidos, Oscilaciones y Ondas** (`fisica_fluidos_ondas`, 15 temas, 5 unidades), **Termodinámica** (`fisica_termo`, 15 temas, 5 unidades), **Electromagnetismo** (`fisica_electro`, 15 temas, 5 unidades), **Estadística Descriptiva** (`estadistica_descriptiva`, 15 temas, 5 unidades; activa la 6.ª Materia Grande **Probabilidad y Estadística**), **Probabilidad y Combinatoria** (`probabilidad_combinatoria`, 15 temas, 5 unidades) y **Estadística Inferencial** (`estadistica_inferencial`, 15 temas, 5 unidades).
- **Activación automática del primer nodo**: `ensureMateriaFirstNodeActive` en `static/js/state.js` (invocada al hidratar sesión, cambiar de materia o renderizar Camino) garantiza que cualquier materia sin nodos `"active"`, `"unlocked"` ni `"blocker"` active automáticamente `skills[0].id` en `"active"` (con `nodos_pasos[id] = 0`), respetando intacto cualquier progreso previo.
- **Red de Conocimientos (`data/red_conocimientos.json` + `static/js/network.js`)**: grafo interactivo con **Cytoscape.js + Dagre** (`LR` en escritorio, `TB` en móvil `<768px`, `userZoomingEnabled: false` para proteger el scroll) con nodos coloreados por área (`matematicas` / `fisica`), anillo de progreso dinámico, botones flotantes (`+`, `-`, `🎯 Centrar`, `Ver todo`), resaltado de prerrequisitos/correquisitos y **Panel Inspector** con `temas_clave` y botón **`Ir al tema`** hacia ese nodo en Camino.
- Cada materia contiene `id`, `nombre`, `codigo`, `nivel`, `etapa`, `area`, `icono`, `color`, `descripcion`, `unidades` (`id`, `titulo`, `descripcion`, `bases_requeridas: [{ id, nombre }]`, `nodos_ids`), `preguntas_examen` (preguntas de opción múltiple en LaTeX vinculadas por `skill_id` y `nivel_nodo` de básico a avanzado) y `skills` ordenados por `ranking_criticidad` y encadenados por `prerrequisito_id`.
- Campos obligatorios de cada skill:
  - `id`, `ranking_criticidad`, `prioridad` (`"🔥 Tema Esencial"` / `"⭐ Muy frecuente"` / `"📌 Base clave"`), `frecuencia_examen`, `materia`, **`unidad`** (ej. `"Unidad 1: Funciones y Dominios"`), `nombre`, `area`, `prerrequisito_id`, `xp`, `tip_auxiliar`.
  - **`guia_aprendizaje`**:
    ```json
    {
      "idea_clave": "Explicación directa en 2-3 líneas con $...$",
      "formulas": [{"nombre": "Regla", "latex": "$$...$$"}],
      "receta": ["Paso estratégico 1", "Paso 2..."],
      "ejemplo_guiado": {
        "enunciado": "Enunciado completo en LaTeX",
        "pasos": [
          {"titulo": "Paso 1: ...", "expresion": "$$...$$", "explicacion": "Por qué se realiza"}
        ],
        "resultado_final": "$$...$$"
      },
      "trampas_examen": ["Error típico #1 y cómo evitarlo"]
    }
    ```
  - `paso1_concepto` (`titulo`, `enunciado_latex`, `opciones`, `respuesta_correcta`, `explicacion`), `paso2_practica` (`titulo`, `enunciado_latex`, `respuesta_correcta`, `respuestas_aceptadas`, `pista`), `paso3_reto_foto` (`titulo`, `enunciado_latex`, `prerrequisito_evaluado`, `instrucciones`).
- **Camino Agrupado por Unidades y Check de Bases**: cada materia incluye el arreglo `unidades` (`id`, `titulo`, `descripcion`, `bases_requeridas`, `nodos_ids`). `renderCaminoSection()` renderiza un encabezado visual por unidad y, cuando una unidad está bloqueada (o en Modo Tester), muestra un único botón **"⚡ Adelantar a esta unidad"** que abre `#unitBasesModal` (*Check de Bases*), cruzando `bases_requeridas` contra `nodos_estado` (`✅ Dominado` vs `⚠️ Base pendiente`, con enlace rápido a bases de otra materia) y dos opciones: **"🎯 Validar bases y saltar"** (examen de 3–4 preguntas previas, `>= 75%` marca anteriores en verde + `+60 XP`) y **"🔓 Entrar en Práctica Libre (bajo aviso)"** (activa solo el nodo 1 de esa unidad sin desbloquear anteriores ni regalar XP).
- **Bienvenida Rápida en 2 Pasos (Solo Usuarios Nuevos)**:
  - Bandera `onboarding_completado` (`false` por defecto al registrarse; `true` en cuentas `tester` y `jurado_demo`).
  - Cuando un usuario nuevo (no `tester`, no `jurado_demo`, sin materias iniciadas y `onboarding_completado === false`) inicia sesión, `#view-onboarding` muestra: **Paso 1** (`¡Hola, [Nombre]!`, una sola frase + botón `"Continuar"`) → **Paso 2** (`¿Qué materia quieres estudiar hoy?` con las 5 materias táctiles y enlace `"Explorar todas las materias"`). Al elegir o explorar, marca `onboarding_completado = true`, sincroniza inmediatamente con Supabase y abre el inicio de la materia elegida o **Materias**.
- **Cuenta Tester (`tester` / `1234`)**: sin botón de acceso rápido en `auth_welcome.html`; al iniciar sesión con `tester`/`1234`, `POST /api/login` auto-crea, actualiza o autentica la cuenta usando `construir_estado_tester()` (leyendo todas las materias y nodos actuales de `data/materias/*.json` con `is_tester: true`, `onboarding_completado: true`, `1500 XP`, `racha: 7`, mezcla de `unlocked`/`active`/`blocker`, métricas IA y Baúl). Cuando `state.is_tester === true`, permite probar cualquier nodo/unidad/simulacro sin bloqueos y habilita en **Perfil** el badge `🛠️ Modo Tester`, selector rápido **Nivel 0 / Nivel 1** y el botón **"Sincronizar / Desbloquear todo"** (`POST /api/tester/sync`).
- **Modal de Tema en Dos Pestañas (`📖 Aprender` / `✍️ Practicar`)**:
  - **`📖 Aprender`**: Idea Clave, Formulario Esencial, Receta Rápida, Ejemplo Guiado interactivo paso a paso (`👁️ Ver Paso N`, `Mostrar todos`, botón **"❓ ¿Por qué pasó esto?"** vía `/api/explicar-paso` y **"🤖 Ver otro ejemplo guiado con IA"** vía `/api/generar-ejemplo-guiado`), Trampas Típicas de Examen y CTA **"Listo, ir a Practicar →"**. Se abre aquí por defecto para nodos `active` o `blocker`; desde el Baúl Activo (`abrirRetoSuperarError`) abre directo en **`✍️ Practicar`**.
  - **`✍️ Practicar`**: Paso 1, Paso 2 y Paso 3 con botón desplegable **"🧾 Formulario del tema"**, selector de dificultad (**"🟢 Nivel Base"** / **"🔥 Nivel Desafío"** con valor técnico `desafio` que suma **+35 XP extra** al aprobar), compresión de imagen (`1280px`, JPEG `0.78`), carga animada, ejemplo análogo gratuito tras 2 fallos y bonos XP.
- **Navegación estilo Duolingo y Barra Superior Minimalista**: barra lateral izquierda en escritorio y barra inferior fija (grid de 4 columnas, `padding-bottom: 88px` en `app-main`) en móvil (`<= 991.98px`). La barra superior mantiene una sola fila (`~54px`) con selector de materia (`📘 [Materia] ▾`), racha (`🔥`), XP (`⚡`) y botón táctil de tema claro/oscuro (`bi-moon-stars` / `bi-sun`), más una línea fina de `4px` sin textos de `"Faltan X temas"`:
  - **Camino**: Ruta vertical por unidades sin caja de leyenda, con **"⚡ Adelantar unidad"** + modal **Check de Bases** (`#unitBasesModal`), **"🏆 Evaluación Final"** y tarjeta lateral de **Temas Críticos** (oculta en `<= 991px`). En móvil (`<= 767.98px`) todo el Camino se renderiza en columna única centrada (cero zigzag, encabezado y banners apilados verticalmente) para evitar desbordamiento horizontal.
  - **Materias**: Selector entre **📚 Materias** (vista por defecto en 2 niveles: Nivel 1 muestra tarjetas de **Materias Grandes** activas con conteo de rutas y progreso acumulado; al abrir una Materia Grande, Nivel 2 muestra `← Volver a materias`, progreso agregado y sus submaterias ordenadas por `orden_en_grupo` con prerrequisitos y acceso directo al Camino) y **🕸️ Mapa de Conexiones** (Cytoscape + Dagre con paleta adaptable al tema activo + Panel Inspector con badge de Materia Grande, `"Abrir Camino de esta Materia"` y desplegable `<details>` cerrado por defecto para temas base recomendados). El selector superior de la barra (`#btn-topbar-subject` + `#topbar-subject-menu`) agrupa las submaterias bajo el encabezado de su Materia Grande para cambio rápido en 1 clic.
  - **Mis Skills**: Analítica 100% específica por materia sobre las **7 materias activas** (sin Medallas ni Rango). Incluye Selector de Materia, 4 KPIs (`col-6 col-md-3`: dominio real, temas completados, precisión en auditoría IA con `metricas_ia_materia` y alertas activas), Resumen Pre-Examen (Top 3 de la materia), Radar Chart.js dinámico con nombres cortos de los nodos reales y paleta adaptable al tema claro/oscuro (destruyendo la instancia previa antes de recrear), Desglose por Tema con acceso a "Practicar" / "Ver en Camino" y **Baúl de Errores Activo** con toggle `"Solo esta materia"` vs `"Todas las materias"`.
  - **Perfil y Ajustes (`profile.html` + `settings_modal.html`)**: Perfil muestra una tarjeta Hero con botón táctil `⚙️ Ajustes`, avatar protagonista de Ony con degradado según etapa (`brote`/`bulbo`/`sabio`), identidad (`nombre`, `@username`, Rango y progreso de nivel), cuadrícula uniforme 2×2 (XP total, Racha actual, Temas dominados y Medallas), panel discreto **Modo Tester** (cuando `state.is_tester === true`), tarjeta **Evolución de Ony**, cuadrícula vertical compacta de **Medallas y Logros** y **Progreso por Materia**. La configuración de **Cuenta** (editar nombre y opciones futuras), **Preferencias** (Claro/Oscuro sincronizado con `data-theme` y `skillpath_theme`) y **Sesión** (**Cerrar Sesión**) vive en el modal dedicado `settings_modal.html`.
- **Motor de examen reutilizable (`static/js/diagnostic.js`)**: Ubicación por materia, Validar bases y saltar de Unidad (`>= 75%`, `+60 XP`) y Evaluación Final escalable (`>= 60%` de nodos verdes, selección balanceada por unidad de hasta 20 preguntas, temporizador proporcional de `60s` por pregunta acotado entre `05:00` y `25:00`, aprueba con `>= 51/100`, `+100 XP`).
- **XP Permanente, Rangos, Medallas y Baúl Activo**: `state.xp` nunca se resta; 5 Rangos universales (`Explorador` → `Aprendiz` → `Analista` → `Estratega` → `Maestro`); 6 Medallas agnósticas; Baúl Activo con `id` y `superado` (**+30 XP**).
- **Estado Rojo (`blocker`)**: Cuando `/api/evaluar` detecta `requiere_repetir_modulo: true`, el prerrequisito pasa a rojo para refuerzo guiado con retorno automático.
- **Mascota Oficial "Ony" (`static/js/mascot.js`, `static/css/mascot.css`, `templates/partials/mascot_widget.html`)**:
  - Evolución permanente por XP vía `getMascotStage(xp)`: `brote` (`0–499 XP`), `bulbo` (`500–2499 XP`) y `sabio` (`2500+ XP`), con `getMascotProgress(xp)` para barra de progreso y desbloqueos en Perfil.
  - Punto único de renderizado `renderMascot(container, { stage, mood, size, animate, alt })` cargando `/static/img/mascot/${stage}/${mood}.png` (con fallback a `neutral.png`), animaciones CSS ligeras por estado (`neutral`, `active`, `mentor`, `warning`, `roast`, `celebrate`) respetando `prefers-reduced-motion` y adaptadas a `:root[data-theme="dark"]`.
  - Botón táctil de racha en `navbar.html` (`#btn-topbar-streak`) que abre/cierra `#mascot-popover` (con frases de humor ácido blanco 100% agnósticas de disciplina, tono aliado en `mentor`, estado diario con `ultima_practica` y botón `"Tocar a Ony"`), además de la tarjeta **Evolución de Ony** en `profile.html`.
- **KaTeX y texto enriquecido**: Usar `formatRichMathHtml` / `renderRichMath` (`static/js/state.js`) en bloques dinámicos: escapa HTML primero (`escapeHtml`), protege los delimitadores matemáticos (`$$...$$`, `$...$`, `\[...\]`, `\(...\)`) antes de transformar `**negrita**`, `` `código` `` y `\n` → `<br>`, restaura las fórmulas intactas y ejecuta `renderMathInElement`; `.katex-display` mantiene `overflow-x: auto; max-width: 100%;`.

---

## Estándar Curricular (Molde v2)

Toda materia nueva o actualización curricular en `data/materias/*.json` debe cumplir el **Molde v2**:

1. **Lenguaje y diseño agnóstico**: Prohibido usar términos exclusivos universitarios o de una institución/carrera (no usar `"parcial"`, `"parcial_fni"` ni `"FNI"`). Usar `"Evaluación Final"`, `"Nivel Desafío"` (`desafio`) y prioridades agnósticas (`🔥 Tema Esencial`, `⭐ Muy frecuente`, `📌 Base clave`).
2. **Escalabilidad por submaterias**: Dividir disciplinas amplias en submaterias encadenadas en `data/red_conocimientos.json` de aproximadamente **12 a 18 nodos** (**3 a 5 unidades**) para cubrir métodos clave sin saturar el mapa en pantallas móviles.
3. **Diseño atómico y progresivo**: 1 nodo = 1 habilidad o método concreto, encadenado por `prerrequisito_id` con dificultad creciente entre nodos y unidades.
4. **Progresión interna por autonomía**: Dentro de cada nodo, `paso1_concepto`, `paso2_practica` y `paso3_reto_foto` mantienen la **misma complejidad matemática** y solo incrementan la autonomía del estudiante (concepto → práctica guiada → desarrollo completo en cuaderno); `guia_aprendizaje` explica desde primeros principios con ejemplo paso a paso y alerta de error típico.
5. **Evaluación Final y Baúl de Errores**: `preguntas_examen` con banco mínimo de **20 preguntas** balanceadas por unidad, cubriendo todos los `skill_id` para alimentar el Baúl de Errores y las recomendaciones de refuerzo; la interfaz soporta selección balanceada por unidad (hasta 20 preguntas) y temporizador proporcional (`60s` por pregunta, mínimo 5 min y máximo 25 min).
6. **Formato seguro en JSON**: Usar `\n` para saltos de línea (prohibido `<br>` literal), escapar correctamente KaTeX/LaTeX (`\\frac`, `\\times`, etc.) sin caracteres de control accidentales (`\b`, `\f`, `\t`) y renderizar en frontend mediante `formatRichMathHtml` / `renderRichMath`.
7. **Moldes de referencia**: Usar [aritmetica_inicial.json](file:///c:/Users/HP/Documents/SISTEMAS/PROYECTOS/SKILL-PATH/data/materias/aritmetica_inicial.json) (Nivel 0 principiantes) y [aritmetica.json](file:///c:/Users/HP/Documents/SISTEMAS/PROYECTOS/SKILL-PATH/data/materias/aritmetica.json) (Nivel 0 general) como plantillas oficiales del Molde v2.

---

## 6. Flujo de Trabajo Git, Pruebas y Seguridad

- **Ramas obligatorias**: Trabajar siempre en ramas nuevas con prefijos descriptivos (`feat/`, `fix/`, `chore/`, `content/`) y **nunca** hacer push directo a `main`.
- **Verificación con `pytest`**: Ejecutar `pytest` antes de cerrar cualquier tarea para garantizar integridad del catálogo JSON y de las rutas Flask (sin llamadas reales a Supabase ni a Gemini).
- **Protección contra comandos Git destructivos o de publicación**: Nunca ejecutar `git push`, `git reset`, `git checkout -- .`, `git restore` ni `git clean` automáticamente sin aprobación explícita del usuario.

### Seguridad y observabilidad backend

- **Límite de tasa (`services/limiter.py`)**: `limiter` (Flask-Limiter) se inicializa en `app.py` con `limiter.init_app(app)`; la clave es `user:<username>` con sesión o la IP si es anónimo, con `RATELIMIT_STORAGE_URI` (por defecto `memory://`) y cabeceras habilitadas. Se desactiva con `TESTING` salvo que `RATELIMIT_ENABLED` / `app.config["RATELIMIT_ENABLED"]` lo habiliten. Límites: `/api/evaluar` `10 per minute; 60 per day`, resto de endpoints IA `20 per minute; 150 per day`, `/api/login` `15 per minute` y `/api/register` `10 per hour`.
- **Handler `429`**: responde `{"error": "Demasiadas solicitudes en poco tiempo. Espera un momento antes de volver a intentarlo.", "code": "rate_limit_exceeded"}`.
- **Sentry condicional**: `init_sentry()` solo inicializa `sentry_sdk` con `FlaskIntegration`, `SENTRY_TRACES_SAMPLE_RATE` y `SENTRY_ENVIRONMENT` cuando `SENTRY_DSN` no está vacío, capturando cualquier excepción con `logging.warning` sin detener el arranque.
- **Sesión y cabeceras**: `SECRET_KEY` es obligatoria en producción (`RENDER` o `FLASK_ENV=production`; si falta, la app lanza `RuntimeError`); en desarrollo se usa una clave efímera. `SESSION_COOKIE_SECURE` se activa con `RENDER` o `SESSION_COOKIE_SECURE=1`. CORS solo se habilita si `CORS_ORIGINS` define orígenes (lista separada por comas, con credenciales). `after_request` añade `X-Content-Type-Options: nosniff` y `X-Frame-Options: SAMEORIGIN`.
- **Endpoints de IA**: `REQUIRE_AUTH_FOR_AI=1` exige sesión (`401` JSON sin ella). `enunciado` y `texto_usuario` aceptan máx. 4000 caracteres e `intentos_previos_ejercicio` máx. 10 elementos de 1000 caracteres (`400` si se exceden). Los errores `5xx` se registran con `current_app.logger.exception(...)` y nunca devuelven `str(exc)` al cliente. `services/ai_auditor.py` limita `Image.MAX_IMAGE_PIXELS` a `20_000_000`, valida `img.size` antes de `load()` y responde `400` ante imágenes excesivas (`ImagenInvalidaError`).
- **Auth y progreso**: `tester` se desactiva por defecto en Render salvo `ENABLE_TESTER=1`; `ENABLE_DEMO_ACCOUNT` (por defecto `1`) permite desactivar el acceso demo con `0`. `POST /api/progreso` limita el payload a 256 KB, aplica lista blanca de claves del estado, ignora `is_tester` del cliente (se conserva el almacenado) y protege la Regla de Oro de XP (entero no negativo, nunca decrece y el salto por sincronización está acotado). El `username` se valida con `^[a-zA-Z0-9_.-]{3,32}$` antes de consultar PostgREST.

### Automatizaciones locales de Antigravity

- **`.agents/rules/`**: `01-arquitectura-skillpath.md` y `02-frontend-modular.md`.
- **`.agents/skills/`**: `/auditar-pr` (revisión de solo lectura previa al PR) y `/centinela` (auditoría periódica de seguridad y cuotas).
- **`scripts/hooks/`**: `guard_git.py` (bloqueo de Git destructivo) y `verify_pytest.py` (verificación condicional en cambios `.py`/`.json`).
