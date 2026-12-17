"""Pruebas de integridad estructural y referencial del catálogo curricular JSON."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
MATERIAS_DIR = DATA_DIR / "materias"
RED_PATH = DATA_DIR / "red_conocimientos.json"


def _cargar_json(ruta: Path) -> dict[str, Any]:
    contenido = json.loads(ruta.read_text(encoding="utf-8"))
    assert isinstance(contenido, dict), f"{ruta.name} debe tener un objeto JSON en la raíz."
    return contenido


def test_archivos_legacy_eliminados() -> None:
    """Verifica que los archivos legacy pre_u.json y facultad.json ya no existan."""
    assert not (DATA_DIR / "pre_u.json").exists(), "data/pre_u.json debe haberse eliminado."
    assert not (DATA_DIR / "facultad.json").exists(), "data/facultad.json debe haberse eliminado."


def test_materias_json_validos_y_campos_obligatorios() -> None:
    """Valida que cada archivo en data/materias/*.json sea válido y cumpla el esquema curricular."""
    archivos = sorted(MATERIAS_DIR.glob("*.json"))
    assert len(archivos) >= 5, "Deben existir al menos las 5 materias base en data/materias/."

    campos_materia = {
        "id",
        "nombre",
        "codigo",
        "nivel",
        "etapa",
        "area",
        "icono",
        "color",
        "descripcion",
        "unidades",
        "skills",
        "preguntas_examen",
    }
    campos_unidad = {"id", "titulo", "descripcion", "bases_requeridas", "nodos_ids"}
    campos_skill = {
        "id",
        "ranking_criticidad",
        "prioridad",
        "frecuencia_examen",
        "materia",
        "unidad",
        "nombre",
        "area",
        "prerrequisito_id",
        "xp",
        "tip_auxiliar",
        "guia_aprendizaje",
        "paso1_concepto",
        "paso2_practica",
        "paso3_reto_foto",
    }
    campos_guia = {"idea_clave", "formulas", "receta", "ejemplo_guiado", "trampas_examen"}
    campos_paso1 = {"titulo", "enunciado_latex", "opciones", "respuesta_correcta", "explicacion"}
    campos_paso2 = {"titulo", "enunciado_latex", "respuesta_correcta", "respuestas_aceptadas", "pista"}
    campos_paso3 = {"titulo", "enunciado_latex", "prerrequisito_evaluado", "instrucciones"}
    campos_pregunta = {
        "id",
        "skill_id",
        "nivel_nodo",
        "area",
        "tema",
        "enunciado_latex",
        "opciones",
        "respuesta_correcta",
        "explicacion_breve",
        "tiempo_segundos",
    }

    materias_cargadas: dict[str, dict[str, Any]] = {}
    ids_nodos_globales: dict[str, str] = {}
    ids_unidades_globales: set[str] = set()
    ids_preguntas_globales: set[str] = set()

    for ruta in archivos:
        mat = _cargar_json(ruta)
        faltantes_mat = campos_materia - set(mat.keys())
        assert not faltantes_mat, f"{ruta.name} no tiene campos obligatorios: {faltantes_mat}"

        mat_id = str(mat["id"]).strip()
        assert mat_id, f"{ruta.name} tiene 'id' vacío."
        assert mat_id not in materias_cargadas, f"ID de materia duplicado: {mat_id}"
        materias_cargadas[mat_id] = mat

        assert mat["etapa"] in {"pre_u", "facultad"}, f"{mat_id}: etapa inválida {mat['etapa']}"
        assert isinstance(mat["unidades"], list) and len(mat["unidades"]) > 0, (
            f"{mat_id} debe tener al menos una unidad."
        )
        assert isinstance(mat["skills"], list) and len(mat["skills"]) > 0, (
            f"{mat_id} debe tener al menos un skill/nodo."
        )
        assert isinstance(mat["preguntas_examen"], list) and len(mat["preguntas_examen"]) > 0, (
            f"{mat_id} debe tener al menos una pregunta de examen."
        )

        ids_nodos_materia: set[str] = set()
        for skill in mat["skills"]:
            assert isinstance(skill, dict)
            faltantes_skill = campos_skill - set(skill.keys())
            assert not faltantes_skill, f"Skill en {mat_id} sin campos: {faltantes_skill}"

            skill_id = str(skill["id"]).strip()
            assert skill_id, f"Skill en {mat_id} con 'id' vacío."
            assert skill_id not in ids_nodos_globales, (
                f"ID de nodo duplicado '{skill_id}' en {mat_id} y {ids_nodos_globales[skill_id]}"
            )
            ids_nodos_globales[skill_id] = mat_id
            ids_nodos_materia.add(skill_id)

            assert isinstance(skill["xp"], int) and skill["xp"] > 0, (
                f"{skill_id}: xp debe ser entero positivo."
            )

            guia = skill["guia_aprendizaje"]
            assert isinstance(guia, dict) and not (campos_guia - set(guia.keys())), (
                f"{skill_id}: guia_aprendizaje incompleta."
            )
            assert isinstance(guia["ejemplo_guiado"], dict)
            assert {"enunciado", "pasos", "resultado_final"} <= set(guia["ejemplo_guiado"].keys())

            p1 = skill["paso1_concepto"]
            assert isinstance(p1, dict) and not (campos_paso1 - set(p1.keys())), (
                f"{skill_id}: paso1_concepto incompleto."
            )
            assert isinstance(p1["opciones"], list) and len(p1["opciones"]) >= 2

            p2 = skill["paso2_practica"]
            assert isinstance(p2, dict) and not (campos_paso2 - set(p2.keys())), (
                f"{skill_id}: paso2_practica incompleto."
            )
            assert isinstance(p2["respuestas_aceptadas"], list) and len(p2["respuestas_aceptadas"]) >= 1

            p3 = skill["paso3_reto_foto"]
            assert isinstance(p3, dict) and not (campos_paso3 - set(p3.keys())), (
                f"{skill_id}: paso3_reto_foto incompleto."
            )

        nodos_en_unidades: set[str] = set()
        for unit in mat["unidades"]:
            assert isinstance(unit, dict)
            faltantes_u = campos_unidad - set(unit.keys())
            assert not faltantes_u, f"Unidad en {mat_id} sin campos: {faltantes_u}"

            unit_id = str(unit["id"]).strip()
            assert unit_id and unit_id not in ids_unidades_globales, (
                f"ID de unidad inválido o duplicado: {unit_id}"
            )
            ids_unidades_globales.add(unit_id)

            nodos_ids = unit["nodos_ids"]
            assert isinstance(nodos_ids, list) and len(nodos_ids) > 0, (
                f"Unidad {unit_id} sin nodos_ids."
            )
            for nid in nodos_ids:
                assert nid in ids_nodos_materia, (
                    f"Unidad {unit_id} referencia nodo '{nid}' inexistente en {mat_id}."
                )
                nodos_en_unidades.add(nid)

        assert nodos_en_unidades == ids_nodos_materia, (
            f"Desajuste entre nodos en unidades y skills en {mat_id}: "
            f"{ids_nodos_materia ^ nodos_en_unidades}"
        )

        for q in mat["preguntas_examen"]:
            assert isinstance(q, dict)
            faltantes_q = campos_pregunta - set(q.keys())
            assert not faltantes_q, f"Pregunta en {mat_id} sin campos: {faltantes_q}"
            qid = str(q["id"]).strip()
            assert qid and qid not in ids_preguntas_globales, (
                f"ID de pregunta inválido o duplicado: {qid}"
            )
            ids_preguntas_globales.add(qid)
            assert q["skill_id"] in ids_nodos_materia, (
                f"Pregunta {qid} referencia skill_id '{q['skill_id']}' inexistente en {mat_id}."
            )
            assert isinstance(q["opciones"], list) and len(q["opciones"]) >= 2

    # Validación cruzada de prerrequisitos y bases_requeridas entre materias
    for mat_id, mat in materias_cargadas.items():
        for skill in mat["skills"]:
            prereq = skill["prerrequisito_id"]
            if prereq is not None:
                assert prereq in ids_nodos_globales, (
                    f"Skill {skill['id']} ({mat_id}) referencia prerrequisito_id '{prereq}' inexistente."
                )
        for unit in mat["unidades"]:
            for base in unit["bases_requeridas"]:
                assert isinstance(base, dict)
                base_id = str(base.get("id") or "").strip()
                assert base_id in ids_nodos_globales, (
                    f"Unidad {unit['id']} ({mat_id}) referencia base '{base_id}' inexistente."
                )
                assert str(base.get("nombre") or "").strip(), (
                    f"Unidad {unit['id']} ({mat_id}) tiene base sin nombre para '{base_id}'."
                )


def test_red_conocimientos_conexiones_y_temas_clave() -> None:
    """Valida red_conocimientos.json y confirma que conexiones y temas_clave apunten a IDs reales."""
    assert RED_PATH.exists(), "Debe existir data/red_conocimientos.json."
    red = _cargar_json(RED_PATH)

    assert isinstance(red.get("materias"), list) and len(red["materias"]) > 0
    assert isinstance(red.get("conexiones"), list) and len(red["conexiones"]) > 0

    nodos_por_materia: dict[str, set[str]] = {}
    for ruta in sorted(MATERIAS_DIR.glob("*.json")):
        mat = _cargar_json(ruta)
        nodos_por_materia[mat["id"]] = {s["id"] for s in mat["skills"]}

    materias_red: set[str] = set()
    for entry in red["materias"]:
        assert {"id", "nombre", "codigo", "nivel", "etapa", "area", "archivo", "descripcion"} <= set(
            entry.keys()
        )
        mat_id = entry["id"]
        assert mat_id not in materias_red, f"Materia duplicada en red_conocimientos.json: {mat_id}"
        materias_red.add(mat_id)
        archivo_materia = MATERIAS_DIR / entry["archivo"]
        assert archivo_materia.exists(), (
            f"red_conocimientos.json referencia archivo inexistente: {entry['archivo']}"
        )
        assert mat_id in nodos_por_materia

    assert materias_red == set(nodos_por_materia.keys()), (
        "Todas las materias en data/materias/*.json deben estar registradas en red_conocimientos.json."
    )

    ids_conexiones: set[str] = set()
    for conn in red["conexiones"]:
        assert {"id", "origen", "destino", "tipo", "etiqueta", "descripcion", "temas_clave"} <= set(
            conn.keys()
        )
        conn_id = str(conn["id"]).strip()
        assert conn_id and conn_id not in ids_conexiones, (
            f"ID de conexión inválido o duplicado: {conn_id}"
        )
        ids_conexiones.add(conn_id)

        origen = conn["origen"]
        destino = conn["destino"]
        assert origen in nodos_por_materia, f"Conexión {conn_id}: origen '{origen}' no existe."
        assert destino in nodos_por_materia, f"Conexión {conn_id}: destino '{destino}' no existe."
        assert origen != destino, f"Conexión {conn_id} no puede apuntar a sí misma."
        assert conn["tipo"] in {"prerrequisito", "correquisito"}

        temas_clave = conn["temas_clave"]
        assert isinstance(temas_clave, list) and len(temas_clave) > 0, (
            f"Conexión {conn_id} debe incluir al menos un tema_clave."
        )
        for tema in temas_clave:
            assert {"materia_id", "nodo_id", "nombre"} <= set(tema.keys())
            m_id = tema["materia_id"]
            n_id = tema["nodo_id"]
            assert m_id in nodos_por_materia, (
                f"Conexión {conn_id} tema_clave referencia materia_id '{m_id}' inexistente."
            )
            assert n_id in nodos_por_materia[m_id], (
                f"Conexión {conn_id} tema_clave referencia nodo_id '{n_id}' inexistente en '{m_id}'."
            )
            assert str(tema["nombre"]).strip()


def test_nombres_materias_sin_codigos_universitarios_ni_fni() -> None:
    """Verifica que los nombres y códigos visibles de materias sean agnósticos (sin 1100/1101 ni FNI)."""
    patron_codigo_curso = re.compile(r"\b(?:MAT|FIS)[\s-]*\d{3,4}\b|\b11\d{2}\b", re.IGNORECASE)

    for ruta in sorted(MATERIAS_DIR.glob("*.json")):
        mat = _cargar_json(ruta)
        for campo in ("nombre", "codigo", "descripcion"):
            valor = str(mat.get(campo) or "")
            assert not patron_codigo_curso.search(valor), (
                f"{ruta.name} contiene código académico en '{campo}': {valor}"
            )
            assert "fni" not in valor.lower(), (
                f"{ruta.name} contiene referencia 'FNI' en '{campo}': {valor}"
            )
        for skill in mat.get("skills", []):
            materia_skill = str(skill.get("materia") or "")
            assert not patron_codigo_curso.search(materia_skill), (
                f"{ruta.name} ({skill.get('id')}) contiene código académico en 'materia': {materia_skill}"
            )

    red = _cargar_json(RED_PATH)
    for entry in red.get("materias", []):
        for campo in ("nombre", "codigo", "descripcion"):
            valor = str(entry.get(campo) or "")
            assert not patron_codigo_curso.search(valor), (
                f"red_conocimientos.json ({entry.get('id')}) contiene código académico en '{campo}': {valor}"
            )


def test_prioridades_catalogo_agnosticas() -> None:
    """Verifica que las prioridades del catálogo usen '🔥 Tema Esencial' sin referencias a 'Parcial'."""
    esenciales_encontrados = 0
    for ruta in sorted(MATERIAS_DIR.glob("*.json")):
        mat = _cargar_json(ruta)
        for skill in mat.get("skills", []):
            prioridad = str(skill.get("prioridad") or "")
            assert "parcial" not in prioridad.lower(), (
                f"{ruta.name} ({skill.get('id')}) mantiene 'parcial' en prioridad: {prioridad}"
            )
            if prioridad == "🔥 Tema Esencial":
                esenciales_encontrados += 1

    assert esenciales_encontrados > 0, (
        "Se esperaba al menos un skill con prioridad '🔥 Tema Esencial' en el catálogo."
    )


def test_catalogo_sin_br_literal_ni_caracteres_control_latex() -> None:
    """Verifica que ningún JSON de materias contenga <br> literal ni caracteres de control LaTeX (\b, \f, \t)."""
    patron_br = re.compile(r"<br\s*/?>", re.IGNORECASE)
    controles_prohibidos = ("\x08", "\x0c", "\x09", "\x0b")

    def _verificar_recursivo(obj: object, ruta_archivo: str, camino: str) -> None:
        if isinstance(obj, str):
            assert not patron_br.search(obj), (
                f"{ruta_archivo} contiene '<br>' literal en {camino}: {obj[:120]!r}"
            )
            for ctrl in controles_prohibidos:
                assert ctrl not in obj, (
                    f"{ruta_archivo} contiene carácter de control {ctrl!r} (posible LaTeX mal escapado) "
                    f"en {camino}: {obj[:120]!r}"
                )
        elif isinstance(obj, list):
            for idx, item in enumerate(obj):
                _verificar_recursivo(item, ruta_archivo, f"{camino}[{idx}]")
        elif isinstance(obj, dict):
            for clave, valor in obj.items():
                _verificar_recursivo(valor, ruta_archivo, f"{camino}.{clave}")

    for ruta in sorted(MATERIAS_DIR.glob("*.json")):
        data = _cargar_json(ruta)
        _verificar_recursivo(data, ruta.name, "root")

    # Confirmar distractor corregido en aritmetica.json (exam_arit_4)
    aritmetica = _cargar_json(MATERIAS_DIR / "aritmetica.json")
    exam_4 = next(
        q for q in aritmetica["preguntas_examen"] if q.get("id") == "exam_arit_4"
    )
    assert "$144$ no, solo $126$" not in exam_4["opciones"]
    assert "$150$" in exam_4["opciones"]
    assert exam_4["respuesta_correcta"] == "$162$"


def test_catalogo_sin_superindice_o_subindice_sobre_espaciado_katex() -> None:
    """Verifica que ningún texto del catálogo aplique ^ o _ directamente sobre espaciado LaTeX o sin base en KaTeX."""
    patron_espaciado_supsub = re.compile(
        r"(?<!\\)\\(?:[,;:! ]|quad\b|qquad\b|enspace\b|thinspace\b|medspace\b|thickspace\b)\s*[\^_]"
    )
    patron_operador_supsub = re.compile(r"(?<!\\)\\(?:cdot|times)\b\s*[\^_]")
    patron_bloque_math = re.compile(r"\$\$[\s\S]*?\$\$|\$(?!\$)(?:\\.|[^$\\])+\$")

    # Sanidad del propio patrón preventivo frente a los casos prohibidos y la forma válida con {}
    for muestra_invalida in (
        r"$20\,^\circ\text{C}$",
        r"$10^{-5}\,^{\circ}\text{C}^{-1}$",
        r"$a\;^2$",
        r"$a\:^2$",
        r"$a\!^2$",
        r"$x\,_0$",
        r"$x\; _1$",
    ):
        assert patron_espaciado_supsub.search(muestra_invalida), (
            f"El patrón preventivo debe detectar {muestra_invalida!r}"
        )
    assert not patron_espaciado_supsub.search(r"$20\,{}^\circ\text{C}$")
    assert not patron_espaciado_supsub.search(r"$10^{-5}\,{}^\circ\text{C}^{-1}$")

    def _verificar_recursivo(obj: object, ruta_archivo: str, camino: str) -> None:
        if isinstance(obj, str):
            match_esp = patron_espaciado_supsub.search(obj)
            assert not match_esp, (
                f"{ruta_archivo} contiene superíndice/subíndice aplicado sobre comando de espacio "
                f"({match_esp.group(0)!r}) en {camino}: {obj[:140]!r}"
            )
            for m in patron_bloque_math.finditer(obj):
                bloque = m.group(0)
                interior = bloque[2:-2] if bloque.startswith("$$") else bloque[1:-1]
                assert not re.match(r"^\s*[\^_]", interior), (
                    f"{ruta_archivo} contiene superíndice/subíndice sin base al inicio de bloque KaTeX "
                    f"({bloque!r}) en {camino}"
                )
                match_op = patron_operador_supsub.search(interior)
                assert not match_op, (
                    f"{ruta_archivo} contiene superíndice/subíndice sobre operador binario "
                    f"({match_op.group(0)!r}) en {camino}: {bloque!r}"
                )
        elif isinstance(obj, list):
            for idx, item in enumerate(obj):
                _verificar_recursivo(item, ruta_archivo, f"{camino}[{idx}]")
        elif isinstance(obj, dict):
            for clave, valor in obj.items():
                _verificar_recursivo(valor, ruta_archivo, f"{camino}.{clave}")

    for ruta in sorted(MATERIAS_DIR.glob("*.json")):
        data = _cargar_json(ruta)
        _verificar_recursivo(data, ruta.name, "root")


def test_red_conocimientos_grupos_y_asignacion_materias() -> None:
    """Valida el contrato raíz `grupos` y que cada materia tenga `grupo_id` válido y `orden_en_grupo`."""
    red = _cargar_json(RED_PATH)
    grupos = red.get("grupos")
    assert isinstance(grupos, list) and len(grupos) == 6, (
        "data/red_conocimientos.json debe definir exactamente 6 grupos ordenados."
    )

    campos_grupo = {"id", "nombre", "descripcion", "icono", "color", "orden"}
    ids_esperados_en_orden = [
        "aritmetica",
        "algebra",
        "geometria_trigonometria",
        "calculo",
        "fisica",
        "probabilidad_estadistica",
    ]
    ids_grupos: list[str] = []
    ordenes_grupos: list[int] = []

    for grp in grupos:
        assert isinstance(grp, dict)
        faltantes = campos_grupo - set(grp.keys())
        assert not faltantes, f"Grupo sin campos obligatorios: {faltantes}"
        grp_id = str(grp["id"]).strip()
        assert grp_id
        assert str(grp["nombre"]).strip()
        assert str(grp["descripcion"]).strip()
        assert str(grp["icono"]).strip()
        assert str(grp["color"]).strip()
        assert isinstance(grp["orden"], int) and grp["orden"] > 0

        texto_agnostico = f"{grp['nombre']} {grp['descripcion']}".lower()
        assert "fni" not in texto_agnostico
        assert "ingenier" not in texto_agnostico

        ids_grupos.append(grp_id)
        ordenes_grupos.append(grp["orden"])

    assert ids_grupos == ids_esperados_en_orden
    assert ordenes_grupos == [1, 2, 3, 4, 5, 6]

    ids_grupos_set = set(ids_grupos)
    asignacion_esperada = {
        "aritmetica_inicial": ("aritmetica", 1),
        "aritmetica": ("aritmetica", 2),
        "algebra_base": ("algebra", 1),
        "algebra_ecuaciones": ("algebra", 2),
        "algebra_lineal": ("algebra", 3),
        "geometria_plana": ("geometria_trigonometria", 1),
        "trigonometria": ("geometria_trigonometria", 2),
        "geometria_analitica": ("geometria_trigonometria", 3),
        "precalculo_funciones": ("calculo", 1),
        "calculo_1": ("calculo", 2),
        "calculo_integral": ("calculo", 3),
        "calculo_series": ("calculo", 4),
        "calculo_multivariable": ("calculo", 5),
        "ecuaciones_diferenciales": ("calculo", 6),
        "fisica_1": ("fisica", 1),
        "fisica_dinamica": ("fisica", 2),
        "fisica_fluidos_ondas": ("fisica", 3),
        "fisica_termo": ("fisica", 4),
        "fisica_electro": ("fisica", 5),
        "estadistica_descriptiva": ("probabilidad_estadistica", 1),
        "probabilidad_combinatoria": ("probabilidad_estadistica", 2),
        "estadistica_inferencial": ("probabilidad_estadistica", 3),
    }

    for entry in red["materias"]:
        mat_id = entry["id"]
        grupo_id = entry.get("grupo_id")
        orden_en_grupo = entry.get("orden_en_grupo")
        assert grupo_id in ids_grupos_set, (
            f"Materia '{mat_id}' tiene grupo_id inválido: {grupo_id!r}"
        )
        assert isinstance(orden_en_grupo, int) and orden_en_grupo > 0, (
            f"Materia '{mat_id}' debe tener orden_en_grupo entero positivo."
        )
        if mat_id in asignacion_esperada:
            assert (grupo_id, orden_en_grupo) == asignacion_esperada[mat_id]


def test_red_conocimientos_nombres_sincronizados_con_materias() -> None:
    """Verifica que cada materia en red_conocimientos.json tenga exactamente el mismo nombre que su JSON oficial."""
    red = _cargar_json(RED_PATH)
    materias_red = red.get("materias", [])
    assert len(materias_red) > 0

    for entry in materias_red:
        mat_id = entry["id"]
        archivo = MATERIAS_DIR / entry["archivo"]
        assert archivo.exists(), f"No existe el archivo {entry['archivo']} para {mat_id}."
        mat_oficial = _cargar_json(archivo)
        assert mat_oficial["id"] == mat_id, (
            f"ID desalineado entre red_conocimientos.json ({mat_id}) y {archivo.name} ({mat_oficial['id']})."
        )
        assert entry["nombre"] == mat_oficial["nombre"], (
            f"Nombre desincronizado para '{mat_id}': "
            f"red_conocimientos.json tiene {entry['nombre']!r}, pero {archivo.name} define {mat_oficial['nombre']!r}."
        )
