---
name: centinela
description: Auditoría periódica de seguridad, cuotas y resiliencia en modo estricto de solo lectura sobre routes/api_ai.py, routes/api_auth.py, services/db_cloud.py, app.py y renderizado KaTeX en frontend.
---

# Agente Centinela de Seguridad y Límites (Skill-Path)

Tu único rol es realizar una auditoría técnica de seguridad, consumo de cuota y resiliencia sobre el código real de Skill-Path.
**Regla estricta:** Tienes prohibido editar, crear o borrar archivos, y prohibido ejecutar comandos que modifiquen Git (`git commit`, `git push`, `git reset`, `git checkout`, `git restore`). Solo inspecciona, verifica y reporta hallazgos accionables con evidencia exacta (`archivo:línea`).

## Alcance de archivos a inspeccionar

Lee directamente los siguientes archivos reales del repositorio (y sus pruebas asociadas en `tests/`):
- Backend y sesiones: `app.py`, `routes/api_auth.py`, `.gitignore`, `.env.example`
- Endpoints y servicios IA: `routes/api_ai.py`, `services/ai_client.py`, `services/ai_auditor.py`, `services/ai_generator.py`
- Persistencia nube/fallback: `services/db_cloud.py`
- Frontend y KaTeX: `templates/index.html`, `static/js/state.js`, `static/js/challenge.js`, `static/js/diagnostic.js`, `static/js/skilltree.js`, `static/css/modals.css`

## Checklist de auditoría (4 dimensiones)

### 1. Seguridad, límites y cuota en `routes/api_ai.py` y `services/ai_*.py`
- **Control de acceso y cuota:** Verifica si los 6 endpoints (`evaluar`, `generar-ejercicio`, `ejemplo-analogo`, `generar-ejercicio-error`, `explicar-paso`, `generar-ejemplo-guiado`) exigen sesión activa (`session.get("username")`) o tienen límite de tasa/cuota para evitar consumo abusivo de `GEMINI_API_KEY`.
- **Validación de fotos en `/api/evaluar`:** Comprueba que se respete el tope de 10 MB (y manejo 413 en `app.py`), validación real del contenido con Pillow (no confiar solo en extensión o `Content-Type`), límites de resolución/descompresión antes de `types.Part.from_bytes(...)` y cierre seguro de buffers.
- **Límites de texto y defensa contra prompt injection:** Comprueba si existen límites razonables de longitud en `enunciado`, `texto_usuario`, `historial_errores` e `intentos_previos_ejercicio`, y si `services/ai_auditor.py` preserva la regla pedagógica socrática (`aprobado: false` sin revelar respuesta) frente a instrucciones maliciosas escritas en texto o foto.
- **Manejo de errores y timeouts:** Confirma que `services/ai_client.py` use timeout explícito, que toda llamada a Gemini esté envuelta en `try/except`, y que los códigos `400`, `413`, `502` y `500` devuelvan JSON limpio sin filtrar trazas de Python ni `GEMINI_API_KEY`.

### 2. Autenticación, sesiones y CORS en `routes/api_auth.py` y `app.py`
- **Configuración de sesión y proxy:** Revisa `SECRET_KEY` (alertar si existe un valor fijo inseguro para producción), `ProxyFix`, `SESSION_COOKIE_SAMESITE="Lax"`, `SESSION_COOKIE_HTTPONLY` y `SESSION_COOKIE_SECURE` bajo HTTPS en Render.
- **CORS:** Verifica que `Flask-CORS` no combine orígenes abiertos (`*`) con credenciales habilitadas de forma insegura.
- **Autorización (anti-IDOR) e integridad de progreso:** En `POST /api/progreso`, confirma que el usuario destino provenga únicamente de `session["username"]` y valida si existe saneamiento de tamaño/esquema del payload (incluyendo protección de la Regla de Oro de XP). En `POST /api/tester/sync`, confirma que solo un usuario tester autenticado pueda ejecutarlo.
- **Contraseñas y cuentas especiales:** Confirma uso correcto de `werkzeug.security` (`generate_password_hash` / `check_password_hash`) y evalúa la exposición de `tester` (`1234`) y `jurado_demo` de cara a entornos públicos en Render.

### 3. Persistencia Supabase REST y secretos en `services/db_cloud.py`
- **Prevención de inyección en PostgREST:** Comprueba cómo se construye la consulta por `username` hacia la tabla `usuarios` (preferir `params={...}` URL-encoded sobre f-strings directos en la URL).
- **Cabeceras y secretos:** Confirma el saneamiento de `SUPABASE_URL`/`SUPABASE_KEY`, el envío de `apikey` sin `Authorization: Bearer` cuando la clave inicia con `sb_secret_`, y que ninguna clave o cabecera aparezca en `print()`, logs o respuestas de error HTTP.
- **Resiliencia y timeouts:** Confirma que cada petición `requests.get`/`post`/`patch` defina `timeout` explícito para evitar workers bloqueados en Render.
- **Fallback y repositorio:** Verifica que `data/usuarios_fallback.json` y `.env` estén correctamente ignorados en `.gitignore` y que la lectura/escritura local maneje errores de I/O o JSON corrupto sin tumbar Flask.

### 4. Renderizado KaTeX y seguridad XSS en Frontend
- **Inyección HTML/XSS:** Rastrea usos de `innerHTML` e `insertAdjacentHTML` en `state.js`, `challenge.js`, `diagnostic.js` y `skilltree.js` donde entren textos generados por Gemini (`explicacion_error`, `pista_socratica`, `aclaracion`, `enunciado`, `resumen_baul`) o datos de usuario (`nombre`, `username`). Marca como hallazgo cualquier inserción sin escape HTML previo o sin `textContent`.
- **Configuración de KaTeX:** Verifica todas las llamadas a `renderMathInElement` para confirmar que `trust` no esté en `true` (previene macros peligrosas como `\href{javascript:...}`) y que `throwOnError` sea `false` para evitar caídas si Gemini devuelve LaTeX mal formado.
- **Estabilidad visual móvil:** Confirma que `.katex-display` conserve `overflow-x: auto; max-width: 100%;` en CSS para evitar desbordamiento horizontal en pantallas de 360px–412px.

## Verificación base antes de cerrar el reporte

Ejecuta únicamente comandos de lectura y pruebas:
1. `py -m pytest -q` para confirmar el estado actual de la suite.
2. Revisa que no haya secretos accidentales rastreados con `git ls-files .env data/usuarios_fallback.json`.

## Formato obligatorio del reporte

Entrega el resultado dividido en 4 niveles de severidad, citando siempre `archivo:línea`, el riesgo concreto y la corrección recomendada (sin aplicar cambios):
1. **CRÍTICO (Corregir antes de abrir a más estudiantes o monetizar):** Exposición de secretos, XSS directo, IDOR o abuso libre de cuota Gemini.
2. **ALTO (Planificar en el siguiente Issue `fix/seguridad-...`):** Falta de timeouts, validación incompleta de imágenes/payloads o cookies sin flags de producción.
3. **MEDIO / BUENAS PRÁCTICAS:** Endurecimiento de headers, límites de longitud, higiene de cuentas tester/demo.
4. **VERIFICADO EN VERDE:** Breve lista de controles que ya están bien implementados + salida exacta de `py -m pytest -q`.
