# Skill-Path

Plataforma educativa gamificada estilo Duolingo para Ciencias Básicas de Ingeniería (Nivel 0 · Fundamentos y Nivel 1 · Ciencias Básicas I), con **auditoría socrática por IA** de fotos del cuaderno usando Gemini.

## Stack

- **Backend**: Python 3 + Flask + Flask-CORS (puerto `5000`, compatible con Gunicorn/Render)
- **IA**: SDK `google-genai` (Gemini) con respuestas JSON estructuradas
- **Frontend**: HTML + CSS + JavaScript Vanilla (ES Modules), Bootstrap 5, Bootstrap Icons, KaTeX, Chart.js y Cytoscape.js + Dagre por CDN
- **Persistencia**: Híbrida (`localStorage` + Supabase REST en `services/db_cloud.py`, con respaldo local en `data/usuarios_fallback.json` si no hay variables de Supabase)

Las reglas de arquitectura, contratos de API y flujo de trabajo están en [AGENTS.md](AGENTS.md).

## Puesta en marcha local

```bash
# 1. Clonar
git clone <URL_DEL_REPO>
cd <carpeta_del_repo>

# 2. (Recomendado) Entorno virtual
python -m venv .venv
# Windows
.venv\Scripts\activate
# macOS / Linux
source .venv/bin/activate

# 3. Dependencias (producción o desarrollo con pytest)
pip install -r requirements-dev.txt
# (Solo producción: pip install -r requirements.txt)

# 4. Variables de entorno
# Copia .env.example como .env y coloca tu GEMINI_API_KEY (y opcionalmente SUPABASE_URL / SUPABASE_KEY)
# Windows:      copy .env.example .env
# macOS/Linux:  cp .env.example .env

# 5. Ejecutar el servidor local
python app.py
```

Abre `http://127.0.0.1:5000` en el navegador.

### Probar en celular por red Wi-Fi (LAN)

`app.py` escucha por defecto en `HOST=0.0.0.0` (configurable mediante la variable de entorno `HOST` y `PORT`), lo que permite probar la aplicación directamente desde un teléfono conectado a la misma red Wi-Fi:

1. Obtén la IP local de tu computadora en la red Wi-Fi:
   - **Windows**: ejecuta `ipconfig` y busca la dirección `IPv4` de tu adaptador Wi-Fi (ej. `192.168.1.45`).
   - **macOS / Linux**: ejecuta `ip addr` o `ifconfig`.
2. Inicia el servidor con `python app.py`.
3. Si Windows Firewall solicita permiso para Python en redes privadas, autorízalo (o permite el puerto `5000` en tu firewall local).
4. En el navegador de tu celular, abre `http://<TU_IP_LOCAL>:5000` (por ejemplo, `http://192.168.1.45:5000`).

> **Nota sobre despliegue:** en producción (Render/Gunicorn) la app se levanta mediante `gunicorn app:app`, manteniendo compatibilidad con `ProxyFix`.

## Pruebas automatizadas (`pytest`)

La suite de pruebas en `tests/` valida el catálogo JSON (`data/red_conocimientos.json` y `data/materias/*.json`) y las rutas Flask de forma **100% aislada de Supabase y Gemini** (no realiza llamadas reales de red ni modifica datos externos).

```bash
# Instalar dependencias de desarrollo (si aún no lo hiciste)
pip install -r requirements-dev.txt

# Ejecutar todas las pruebas
pytest -v
```

## Estructura

```text
.
├── .github/
│   ├── pull_request_template.md  # Checklist estándar para Pull Requests
│   └── workflows/ci.yml          # CI automático con pytest en push/PR a main
├── AGENTS.md                     # Reglas de arquitectura, contratos y flujo Git
├── app.py                        # Inicialización Flask, CORS, host configurable y Blueprints
├── pytest.ini                    # Configuración de pytest
├── requirements.txt              # Dependencias de producción
├── requirements-dev.txt          # Dependencias de desarrollo y pruebas (incluye pytest)
├── docs/
│   └── specs/                    # Especificaciones cortas previas a nuevas features
├── routes/
│   ├── views.py                  # GET / -> index.html
│   ├── api_skills.py             # GET /api/skills (combina red_conocimientos.json y materias/*.json)
│   ├── api_ai.py                 # Endpoints de auditoría y generación con IA
│   └── api_auth.py               # Endpoints de sesión, demo, tester y sincronización
├── services/
│   ├── ai_client.py              # Cliente Gemini y manejo de fallback de modelos
│   ├── ai_auditor.py             # Auditoría socrática por foto/texto
│   ├── ai_generator.py           # Generación dinámica de ejercicios en LaTeX
│   └── db_cloud.py               # Adaptador Supabase REST / respaldo local JSON
├── data/
│   ├── red_conocimientos.json    # Grafo de prerrequisitos, correquisitos y temas clave
│   └── materias/                 # Catálogo modular por materia (5 materias activas)
├── templates/
│   ├── index.html                # Plantilla principal
│   └── partials/                 # Parciales Jinja2 por sección y modal
├── static/
│   ├── css/                      # base.css, skilltree.css, modals.css
│   └── js/                       # ES Modules: api, state, network, diagnostic, skilltree, challenge, main
└── tests/
    ├── test_catalog_json.py      # Integridad del catálogo JSON y red de conocimientos
    └── test_app_routes.py        # Rutas Flask aisladas de Supabase y Gemini
```

## Endpoints principales

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/` | Interfaz principal |
| GET | `/api/skills` | Currículo unificado y Red de Conocimientos desde `data/` |
| POST | `/api/evaluar` | Auditoría socrática de foto/texto (JSON de 8 claves) |
| POST | `/api/generar-ejercicio` | Ejercicio inédito de 3 pasos generado por IA |
| POST | `/api/ejemplo-analogo` | Ejemplo análogo paso a paso |
| POST | `/api/generar-ejercicio-error` | Reto focalizado para el Baúl de Errores |
| POST | `/api/explicar-paso` | Aclaración puntual entre dos pasos |
| POST | `/api/generar-ejemplo-guiado` | Ejemplo guiado adicional con IA |
| GET/POST | `/api/register`, `/api/login`, `/api/me`, `/api/progreso` | Autenticación y sincronización de estado |

## Flujo de trabajo con ramas y Pull Requests

1. Antes de implementar una funcionalidad nueva, documenta una breve especificación en `docs/specs/`.
2. Crea siempre una rama nueva desde `main` usando prefijos claros (`feat/`, `fix/`, `chore/`, `content/`):
   ```bash
   git checkout -b feat/nombre-corto
   ```
3. Implementa cambios pequeños y descriptivos, verificando que `pytest -v` pase en verde y revisando la vista móvil (~390px) si hubo cambios de UI.
4. Sube tu rama (nunca hagas push directo a `main`):
   ```bash
   git push -u origin feat/nombre-corto
   ```
5. Abre un Pull Request hacia `main` en GitHub completando la plantilla en `.github/pull_request_template.md` y verifica que el workflow **CI** quede en verde.

> **Importante:** cada colaborador usa su propia `GEMINI_API_KEY` en su `.env` local. El archivo `.env` está en `.gitignore` y nunca debe subirse al repositorio.
