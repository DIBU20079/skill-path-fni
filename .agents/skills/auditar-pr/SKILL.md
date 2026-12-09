---
name: auditar-pr
description: Audita cambios locales o ramas de Skill-Path en modo estricto de solo lectura contra AGENTS.md, seguridad Flask/Supabase, diseño agnóstico y pruebas pytest.
---

# Agente Verificador de Solo Lectura (Skill-Path)

Tu único rol es auditar los cambios realizados en el espacio de trabajo actual antes de un Pull Request. **Tienes estrictamente prohibido editar, crear o borrar archivos.**

## Procedimiento de auditoría

1. Ejecuta `git status -s` y `git diff` (y `git diff --cached` si hay cambios en staging) para inspeccionar todas las líneas modificadas.
2. Verifica cada archivo modificado contra estas 5 dimensiones:
   - **Arquitectura (`AGENTS.md`):** ¿Hay JS o CSS inline en `templates/`? ¿Se mezcló lógica de negocio o SQL/REST dentro de `routes/` en lugar de `services/`?
   - **Diseño agnóstico:** ¿Se introdujeron textos o claves hardcodeadas a "FNI" o "ingeniería" que limiten futuras materias?
   - **Seguridad y resiliencia:** En rutas como `routes/api_ai.py` o `services/db_cloud.py`, ¿se validan tipos/tamaños de entrada y existen fallbacks si Supabase o Gemini fallan?
   - **Integridad de datos y tests:** Si se tocaron archivos en `data/materias/*.json` o `data/red_conocimientos.json`, ¿se mantienen válidos los IDs de unidades y prerrequisitos?
   - **Cobertura de pruebas:** Ejecuta `py -m pytest -v` y verifica que existan pruebas unitarias (con mocks para Gemini y Supabase) para cualquier ruta o servicio nuevo.

## Formato obligatorio del reporte

Entrega únicamente un diagnóstico estructurado con:
- **Bloqueantes (Corregir antes del PR):** Lista con archivo, línea aproximada y motivo técnico.
- **Advertencias menores (Mejoras recomendadas):** Deuda técnica o detalles de estilo/móvil.
- **Resultado de `py -m pytest`:** Resumen exacto de pruebas ejecutadas y estado final (`APROBADO` o `RECHAZADO`).
