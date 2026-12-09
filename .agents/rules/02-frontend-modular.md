---
trigger: glob
description: Reglas de frontend modular, KaTeX y diseño móvil para Skill-Path
globs: "**/templates/**/*.html, **/static/js/**/*.js, **/static/css/**/*.css"
---

# Reglas de Frontend en Skill-Path

- **Cero código inline:** Prohibido escribir etiquetas `<script>` con lógica, atributos `onclick=""` o estilos `style=""` dentro de `templates/*.html`. Toda lógica va en `static/js/*.js` (ES Modules) y los estilos en `static/css/**/*.css`.
- **Estado centralizado:** Las lecturas/escrituras de progreso del usuario (`skillpath_fni_progress_v1`) y sincronización con nube pasan por `static/js/state.js` y `static/js/api.js`.
- **Renderizado matemático:** Siempre que inyectes enunciados, pistas o respuestas de Gemini en el DOM, invoca `renderMathInElement` de KaTeX sobre el contenedor actualizado.
- **Mobile-first:** Cualquier ajuste de layout debe funcionar sin desbordamiento horizontal en pantallas de 360px–412px (ej. pruebas por LAN en Xiaomi 15T Pro).
