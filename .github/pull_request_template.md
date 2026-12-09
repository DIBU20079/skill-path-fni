## Resumen del cambio

Describe brevemente qué cambia este PR y por qué es necesario.

## Tipo de cambio

Marca la opción que corresponda:

- [ ] `feat` (nueva funcionalidad)
- [ ] `fix` (corrección de error)
- [ ] `refactor` (mejora interna sin cambiar comportamiento)
- [ ] `content` (cambios en currículo, materias o red de conocimientos)
- [ ] `chore` (configuración, CI, docs o mantenimiento)

## Checklist de verificación

- [ ] `py -m ruff check .` y `py -m pytest` ejecutados localmente y pasando en verde.
- [ ] Probado en escritorio y vista móvil (~390px / LAN `--host=0.0.0.0`) sin desbordamiento horizontal ni controles rotos (si tocó vistas o CSS).
- [ ] Diseño agnóstico respetado: sin textos ni estructuras nuevas acopladas a una sola institución o disciplina ("FNI" o "ingeniería").
- [ ] Sin secretos, claves API ni archivo `.env` incluidos en el PR.
- [ ] Auditoría `/auditar-pr` ejecutada si el cambio tocó `routes/`, `services/`, `state.js`, `skilltree.js` o más de 3 archivos.
