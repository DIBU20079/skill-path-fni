---
trigger: always_on
description: Reglas base de arquitectura, entorno PowerShell y diseño agnóstico para Skill-Path
---

# Estándares obligatorios de Skill-Path

- **Diseño agnóstico:** Nunca amarres nuevas vistas, textos de interfaz, esquemas JSON o estados de la mascota Ony exclusivamente a "FNI" o "ingeniería". Todo componente debe admitir cualquier disciplina académica.
- **Separación de capas:** Las rutas HTTP viven en `routes/` (Flask Blueprints) y delegan lógica de negocio, llamadas a Gemini o persistencia Supabase REST (`services/db_cloud.py`) hacia `services/`.
- **Entorno Windows PowerShell:** Usa siempre `py -m pytest` para pruebas y `py -m flask` para el servidor local. Nunca uses `python` a secas ni comandos Unix (`rm -rf`, `grep`, `export`).
- **Control de Git:** Tienes prohibido ejecutar comandos que alteren el historial o ramas (`git commit`, `git push`, `git reset`, `git checkout`, `git restore`). Solo el desarrollador gestiona Git.
