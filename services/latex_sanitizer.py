"""Utilidades de sanitización defensiva de expresiones LaTeX generadas por IA."""

from __future__ import annotations

import re
from typing import Any

# Comandos matemáticos de LaTeX frecuentes en respuestas de IA
LATEX_COMMAND_NAMES = (
    "frac",
    "dfrac",
    "tfrac",
    "cfrac",
    "sqrt",
    "left",
    "right",
    "sum",
    "prod",
    "int",
    "iint",
    "iiint",
    "oint",
    "lim",
    "sin",
    "cos",
    "tan",
    "cot",
    "sec",
    "csc",
    "arcsin",
    "arccos",
    "arctan",
    "sinh",
    "cosh",
    "tanh",
    "ln",
    "log",
    "exp",
    "vec",
    "overrightarrow",
    "hat",
    "bar",
    "overline",
    "underline",
    "tilde",
    "dot",
    "ddot",
    "mathbf",
    "mathrm",
    "mathbb",
    "mathcal",
    "text",
    "textbf",
    "textit",
    "textrm",
    "binom",
    "pm",
    "mp",
    "times",
    "div",
    "cdot",
    "ast",
    "star",
    "leq",
    "le",
    "geq",
    "ge",
    "neq",
    "ne",
    "approx",
    "equiv",
    "sim",
    "simeq",
    "propto",
    "infty",
    "partial",
    "nabla",
    "forall",
    "exists",
    "in",
    "notin",
    "subset",
    "subseteq",
    "supset",
    "supseteq",
    "cup",
    "cap",
    "emptyset",
    "varnothing",
    "to",
    "rightarrow",
    "Rightarrow",
    "leftarrow",
    "Leftarrow",
    "leftrightarrow",
    "Leftrightarrow",
    "iff",
    "implies",
    "mapsto",
    "alpha",
    "beta",
    "gamma",
    "delta",
    "epsilon",
    "varepsilon",
    "zeta",
    "eta",
    "theta",
    "vartheta",
    "iota",
    "kappa",
    "lambda",
    "mu",
    "nu",
    "xi",
    "pi",
    "varpi",
    "rho",
    "varrho",
    "sigma",
    "varsigma",
    "tau",
    "upsilon",
    "phi",
    "varphi",
    "chi",
    "psi",
    "omega",
    "Delta",
    "Gamma",
    "Theta",
    "Lambda",
    "Xi",
    "Pi",
    "Sigma",
    "Upsilon",
    "Phi",
    "Psi",
    "Omega",
    "langle",
    "rangle",
    "lceil",
    "rceil",
    "lfloor",
    "rfloor",
    "quad",
    "qquad",
    "begin",
    "end",
)

LATEX_CMD_PATTERN = re.compile(
    r"\\(?:" + "|".join(sorted(LATEX_COMMAND_NAMES, key=len, reverse=True)) + r")(?![a-zA-Z])"
)

EXISTING_MATH_BLOCK_RE = re.compile(
    r"(\$\$[\s\S]*?\$\$|\$(?!\$)(?:\\.|[^$\\])+\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\))"
)

LEFT_DELIM_MAP: dict[str, str] = {
    "(": ")",
    "[": "]",
    r"\{": r"\}",
    "|": "|",
    r"\|": r"\|",
    r"\langle": r"\rangle",
    r"\lceil": r"\rceil",
    r"\lfloor": r"\rfloor",
    ".": ".",
}

VALID_RIGHT_DELIMS = {
    ")",
    "]",
    r"\}",
    "|",
    r"\|",
    r"\rangle",
    r"\rceil",
    r"\rfloor",
    ".",
}

SPANISH_SINGLE_LETTER_WORDS = {"y", "o", "a", "e", "u"}


def recuperar_caracteres_control_latex(texto: str) -> str:
    """Recupera comandos LaTeX dañados cuando secuencias JSON como \\f, \\r, \\t o \\b se evaluaron como control."""
    if not texto:
        return ""

    limpio = texto.replace("\r\n", "\n")
    # \x0c (form feed) -> \f (ej. \frac, \forall, \fbox)
    limpio = re.sub(r"\x0c(?=[a-zA-Z])", r"\\f", limpio)
    # \x08 (backspace) -> \b (ej. \beta, \binom, \begin, \bar)
    limpio = re.sub(r"\x08(?=[a-zA-Z])", r"\\b", limpio)
    # \x0d (carriage return aislado antes de letras) -> \r (ej. \right, \rightarrow, \rho, \rangle)
    limpio = re.sub(r"\x0d(?=[a-zA-Z])", r"\\r", limpio)
    # \x09 (tabulador antes de sufijos LaTeX conocidos con \t...)
    limpio = re.sub(
        r"\x09(?=(?:imes|ext(?:bf|it|rm|sf|tt)?|heta|anh?\b|au\b|frac|ilde|riangle(?:left|right)?|herefore|op\b|o\b))",
        r"\\t",
        limpio,
    )
    # \x0a (salto de línea accidental en comandos como \neq, \nabla, \notin)
    limpio = re.sub(
        r"\x0a(?=(?:eq|abla|otin|less|gtr|leq|geq)\b)",
        r"\\n",
        limpio,
    )
    return limpio


def _leer_delimitador_apertura(s: str, pos: int) -> tuple[str | None, int]:
    """Lee el delimitador inmediatamente posterior a \\left."""
    n = len(s)
    i = pos
    while i < n and s[i].isspace():
        i += 1
    if i >= n:
        return None, pos

    for tok in (r"\{", r"\|", r"\langle", r"\lceil", r"\lfloor"):
        if s.startswith(tok, i):
            return tok, i + len(tok)

    ch = s[i]
    if ch in ("(", "[", "|", "."):
        return ch, i + 1
    if ch == "{":
        return r"\{", i + 1
    return None, pos


def _leer_delimitador_cierre(s: str, pos: int) -> tuple[str | None, int]:
    """Lee el delimitador inmediatamente posterior a \\right."""
    n = len(s)
    i = pos
    while i < n and s[i].isspace():
        i += 1
    if i >= n:
        return None, pos

    for tok in (r"\}", r"\|", r"\rangle", r"\rceil", r"\rfloor"):
        if s.startswith(tok, i):
            return tok, i + len(tok)

    ch = s[i]
    if ch in (")", "]", "|", "."):
        return ch, i + 1
    if ch == "}":
        return r"\}", i + 1
    if ch == "(":
        return ")", i + 1
    if ch == "[":
        return "]", i + 1
    if ch == "{":
        return r"\}", i + 1
    return None, pos


def _hay_right_posterior_en_nivel(s: str, pos: int) -> bool:
    """Comprueba si queda algún \\right más adelante en el mismo nivel de llaves TeX."""
    depth = 0
    i = pos
    n = len(s)
    while i < n:
        if s.startswith(r"\right", i) and (i + 6 >= n or not s[i + 6].isalpha()):
            if depth == 0:
                return True
            i += 6
            continue
        if s.startswith(r"\{", i) or s.startswith(r"\}", i):
            i += 2
            continue
        if s[i] == "{":
            depth += 1
        elif s[i] == "}":
            if depth == 0:
                return False
            depth -= 1
        i += 1
    return False


def reparar_delimitadores_left_right(expr: str) -> str:
    """Balancea pares \\left / \\right y corrige cierres erróneos como \\left( ... \\}."""
    if not expr or (r"\left" not in expr and r"\right" not in expr):
        return expr

    out: list[str] = []
    # Cada entrada: dict(opener, expected_closer, group_depth, inner_parens, inner_brackets)
    left_stack: list[dict[str, Any]] = []
    group_depth = 0
    escaped_open_braces_by_depth: dict[int, int] = {}

    i = 0
    n = len(expr)

    while i < n:
        # 1. \left
        if expr.startswith(r"\left", i) and (i + 5 >= n or not expr[i + 5].isalpha()):
            delim, next_i = _leer_delimitador_apertura(expr, i + 5)
            if delim is not None:
                left_stack.append(
                    {
                        "opener": delim,
                        "expected_closer": LEFT_DELIM_MAP[delim],
                        "group_depth": group_depth,
                        "inner_parens": 0,
                        "inner_brackets": 0,
                    }
                )
                out.append(r"\left" + delim)
                i = next_i
                continue
            # \left sin delimitador válido: se descarta para evitar fallo de KaTeX
            i += 5
            continue

        # 2. \right
        if expr.startswith(r"\right", i) and (i + 6 >= n or not expr[i + 6].isalpha()):
            closer, next_i = _leer_delimitador_cierre(expr, i + 6)
            if closer is None:
                if left_stack and left_stack[-1]["group_depth"] == group_depth:
                    top = left_stack.pop()
                    exp = top["expected_closer"]
                    out.append(r"\right" + (exp if exp != "." else "."))
                i += 6
                continue

            if left_stack and left_stack[-1]["group_depth"] == group_depth:
                top = left_stack.pop()
                op = top["opener"]
                exp = top["expected_closer"]
                if op == "." or closer == ".":
                    final_closer = closer
                elif (op, closer) in {("(", "]"), ("[", ")")}:
                    final_closer = closer
                elif closer in VALID_RIGHT_DELIMS and closer == exp:
                    final_closer = closer
                else:
                    final_closer = exp if exp != "." else closer
                out.append(r"\right" + final_closer)
            else:
                # \right huérfano sin \left abierto
                if closer != ".":
                    out.append(closer)
            i = next_i
            continue

        # 3. \{ literal (fuera de \left\{)
        if expr.startswith(r"\{", i):
            escaped_open_braces_by_depth[group_depth] = (
                escaped_open_braces_by_depth.get(group_depth, 0) + 1
            )
            out.append(r"\{")
            i += 2
            continue

        # 4. \} literal: si no hay \{ abierto pero sí un \left( o \left[ en este nivel, era el cierre del \left
        if expr.startswith(r"\}", i):
            open_lit = escaped_open_braces_by_depth.get(group_depth, 0)
            if open_lit > 0:
                escaped_open_braces_by_depth[group_depth] = open_lit - 1
                out.append(r"\}")
                i += 2
                continue
            if left_stack and left_stack[-1]["group_depth"] == group_depth:
                top = left_stack.pop()
                exp = top["expected_closer"]
                out.append(r"\right" + (exp if exp != "." else r"\}"))
                i += 2
                continue
            out.append(r"\}")
            i += 2
            continue

        # 5. Otros caracteres escapados (ej. \frac, \$, \\)
        if expr[i] == "\\" and i + 1 < n:
            if expr[i + 1].isalpha():
                j = i + 1
                while j < n and expr[j].isalpha():
                    j += 1
                out.append(expr[i:j])
                i = j
                continue
            out.append(expr[i : i + 2])
            i += 2
            continue

        ch = expr[i]

        # 6. Llaves de agrupación TeX { ... }
        if ch == "{":
            group_depth += 1
            out.append("{")
            i += 1
            continue

        if ch == "}":
            if group_depth == 0:
                if left_stack and left_stack[-1]["group_depth"] == 0:
                    top = left_stack.pop()
                    exp = top["expected_closer"]
                    out.append(r"\right" + (exp if exp != "." else "."))
                else:
                    out.append("}")
                i += 1
                continue

            while left_stack and left_stack[-1]["group_depth"] == group_depth:
                top = left_stack.pop()
                exp = top["expected_closer"]
                out.append(r"\right" + (exp if exp != "." else "."))
            escaped_open_braces_by_depth.pop(group_depth, None)
            group_depth -= 1
            out.append("}")
            i += 1
            continue

        # 7. Paréntesis y corchetes ordinarios dentro de un \left abierto
        if ch == "(":
            if left_stack and left_stack[-1]["group_depth"] == group_depth:
                left_stack[-1]["inner_parens"] += 1
            out.append("(")
            i += 1
            continue

        if ch == ")":
            if left_stack and left_stack[-1]["group_depth"] == group_depth:
                top = left_stack[-1]
                if top["inner_parens"] > 0:
                    top["inner_parens"] -= 1
                    out.append(")")
                elif top["opener"] in ("(", "[") and not _hay_right_posterior_en_nivel(
                    expr, i + 1
                ):
                    left_stack.pop()
                    out.append(r"\right)")
                else:
                    out.append(")")
            else:
                out.append(")")
            i += 1
            continue

        if ch == "[":
            if left_stack and left_stack[-1]["group_depth"] == group_depth:
                left_stack[-1]["inner_brackets"] += 1
            out.append("[")
            i += 1
            continue

        if ch == "]":
            if left_stack and left_stack[-1]["group_depth"] == group_depth:
                top = left_stack[-1]
                if top["inner_brackets"] > 0:
                    top["inner_brackets"] -= 1
                    out.append("]")
                elif top["opener"] in ("[", "(") and not _hay_right_posterior_en_nivel(
                    expr, i + 1
                ):
                    left_stack.pop()
                    out.append(r"\right]")
                else:
                    out.append("]")
            else:
                out.append("]")
            i += 1
            continue

        out.append(ch)
        i += 1

    while left_stack:
        top = left_stack.pop()
        exp = top["expected_closer"]
        out.append(r"\right" + (exp if exp != "." else "."))

    return "".join(out)


def _consumir_grupo_balanceado(s: str, pos: int, open_ch: str, close_ch: str) -> int:
    """Avanza desde open_ch en pos hasta su close_ch balanceado (o el final)."""
    depth = 0
    i = pos
    n = len(s)
    while i < n:
        if s[i] == "\\" and i + 1 < n:
            i += 2
            continue
        if s[i] == open_ch:
            depth += 1
        elif s[i] == close_ch:
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    return n


def _tokenizar_segmento_plano(seg: str) -> list[dict[str, Any]]:
    """Divide texto fuera de `$...$` en tokens para detectar expresiones LaTeX sueltas."""
    tokens: list[dict[str, Any]] = []
    i = 0
    n = len(seg)

    while i < n:
        if seg[i].isspace():
            j = i
            while j < n and seg[j].isspace():
                j += 1
            tokens.append({"kind": "space", "text": seg[i:j]})
            i = j
            continue

        # Comandos LaTeX como \frac{a}{b}, \sqrt[3]{x}, \left(, \right), \{, \}
        if seg[i] == "\\" and i + 1 < n:
            start = i
            if seg[i + 1].isalpha():
                j = i + 1
                while j < n and seg[j].isalpha():
                    j += 1
                cmd_name = seg[i + 1 : j]
                is_known_math = cmd_name in LATEX_COMMAND_NAMES
                if cmd_name in ("left", "right"):
                    _, j_delim = (
                        _leer_delimitador_apertura(seg, j)
                        if cmd_name == "left"
                        else _leer_delimitador_cierre(seg, j)
                    )
                    if j_delim > j:
                        j = j_delim
                # Consumir argumentos inmediatos [opt]{arg1}{arg2} y sub/superíndices
                while j < n:
                    k = j
                    while k < n and seg[k] == " ":
                        k += 1
                    if k < n and seg[k] == "[":
                        j = _consumir_grupo_balanceado(seg, k, "[", "]")
                    elif k < n and seg[k] == "{":
                        j = _consumir_grupo_balanceado(seg, k, "{", "}")
                    elif j < n and seg[j] in ("^", "_"):
                        j += 1
                        if j < n and seg[j] == "{":
                            j = _consumir_grupo_balanceado(seg, j, "{", "}")
                        elif j < n and seg[j] == "\\" and j + 1 < n:
                            m = j + 1
                            while m < n and seg[m].isalpha():
                                m += 1
                            j = m if m > j + 1 else j + 2
                        elif j < n and seg[j].isalnum():
                            j += 1
                    else:
                        break
                tokens.append(
                    {
                        "kind": "latex" if is_known_math else "other",
                        "text": seg[start:j],
                    }
                )
                i = j
                continue

            if seg[i + 1] in ("{", "}", ",", ";", ":", "!", " ", "|"):
                tokens.append({"kind": "latex_sym", "text": seg[i : i + 2]})
                i += 2
                continue

            tokens.append({"kind": "other", "text": seg[i : i + 2]})
            i += 2
            continue

        # Grupo entre llaves { ... }
        if seg[i] == "{":
            j = _consumir_grupo_balanceado(seg, i, "{", "}")
            chunk = seg[i:j]
            kind = "latex" if LATEX_CMD_PATTERN.search(chunk) else "math_atom"
            tokens.append({"kind": kind, "text": chunk})
            i = j
            continue

        # Números con posible potencia/subíndice
        if seg[i].isdigit():
            j = i
            while j < n and (seg[j].isdigit() or (seg[j] == "." and j + 1 < n and seg[j + 1].isdigit())):
                j += 1
            if j < n and seg[j] in ("^", "_"):
                j += 1
                if j < n and seg[j] == "{":
                    j = _consumir_grupo_balanceado(seg, j, "{", "}")
                elif j < n and seg[j].isalnum():
                    j += 1
                tokens.append({"kind": "latex", "text": seg[i:j]})
            else:
                tokens.append({"kind": "number", "text": seg[i:j]})
            i = j
            continue

        # Palabras o variables (f(x), x^2, dx, palabras en español)
        if seg[i].isalpha():
            j = i
            while j < n and seg[j].isalpha():
                j += 1
            word = seg[i:j]

            # Notación funcional tipo f(x) o super/subíndice x^2, a_n
            if len(word) == 1 and j < n and seg[j] in ("^", "_"):
                k = j + 1
                if k < n and seg[k] == "{":
                    k = _consumir_grupo_balanceado(seg, k, "{", "}")
                elif k < n and seg[k].isalnum():
                    k += 1
                tokens.append({"kind": "math_var_power", "text": seg[i:k]})
                i = k
                continue

            if len(word) == 1 and j < n and seg[j] == "(":
                k = _consumir_grupo_balanceado(seg, j, "(", ")")
                inner = seg[j + 1 : k - 1]
                if len(inner) <= 12 and not re.search(r"[a-zA-ZáéíóúñÁÉÍÓÚÑ]{3,}", inner):
                    tokens.append({"kind": "math_func_call", "text": seg[i:k]})
                    i = k
                    continue

            if word in {"dx", "dy", "dz", "dt", "du"}:
                tokens.append({"kind": "differential", "text": word})
            elif len(word) == 1 and word.isascii():
                tokens.append({"kind": "single_letter", "text": word})
            else:
                tokens.append({"kind": "word", "text": word})
            i = j
            continue

        # Operadores matemáticos y símbolos de agrupación simples
        if seg[i] in "=+-*/<>^_|()[]":
            tokens.append({"kind": "op", "text": seg[i]})
            i += 1
            continue

        tokens.append({"kind": "punct", "text": seg[i]})
        i += 1

    return tokens


def _envolver_latex_en_texto_plano(seg: str) -> str:
    """Detecta subexpresiones con comandos LaTeX sueltos en texto plano y las envuelve en `$...$`."""
    if "\\" not in seg or not LATEX_CMD_PATTERN.search(seg):
        return seg

    reparado = reparar_delimitadores_left_right(seg)
    tokens = _tokenizar_segmento_plano(reparado)
    m = len(tokens)
    is_math = [False] * m

    for idx, tok in enumerate(tokens):
        if tok["kind"] == "latex":
            is_math[idx] = True

    if not any(is_math):
        return reparado

    def _prev_non_space(idx: int) -> int:
        k = idx - 1
        while k >= 0 and tokens[k]["kind"] == "space":
            k -= 1
        return k

    def _next_non_space(idx: int) -> int:
        k = idx + 1
        while k < m and tokens[k]["kind"] == "space":
            k += 1
        return k

    # Propagar hacia átomos matemáticos adyacentes (números, variables, operadores, diferenciales)
    changed = True
    while changed:
        changed = False
        for idx, tok in enumerate(tokens):
            if is_math[idx]:
                continue
            kind = tok["kind"]
            prev_i = _prev_non_space(idx)
            next_i = _next_non_space(idx)
            prev_math = prev_i >= 0 and is_math[prev_i]
            next_math = next_i < m and is_math[next_i]

            if kind in ("latex_sym", "math_atom", "math_var_power", "math_func_call", "differential"):
                if prev_math or next_math:
                    is_math[idx] = True
                    changed = True
            elif kind == "op":
                if prev_math and next_math:
                    is_math[idx] = True
                    changed = True
                elif tok["text"] in ("+", "-") and next_math and (
                    prev_i < 0 or tokens[prev_i]["kind"] in ("word", "punct")
                ):
                    is_math[idx] = True
                    changed = True
                elif tok["text"] in ("=", "<", ">") and (prev_math or next_math):
                    # Incluir variable/número del otro lado de =, <, >
                    other_i = prev_i if next_math else next_i
                    if 0 <= other_i < m and tokens[other_i]["kind"] in (
                        "number",
                        "single_letter",
                        "math_func_call",
                        "math_var_power",
                        "latex",
                    ):
                        is_math[idx] = True
                        is_math[other_i] = True
                        changed = True
                elif tok["text"] in ("(", "[") and next_math:
                    # Solo incluir '(' si su ')' de cierre también cae junto a math
                    depth = 1
                    close_idx = -1
                    for scan in range(idx + 1, m):
                        if tokens[scan]["text"] == tok["text"]:
                            depth += 1
                        elif tokens[scan]["text"] == (")" if tok["text"] == "(" else "]"):
                            depth -= 1
                            if depth == 0:
                                close_idx = scan
                                break
                    if close_idx != -1:
                        for fill in range(idx, close_idx + 1):
                            if tokens[fill]["kind"] == "word":
                                break
                        else:
                            for fill in range(idx, close_idx + 1):
                                if tokens[fill]["kind"] != "space":
                                    is_math[fill] = True
                            changed = True
            elif kind == "number":
                if prev_math or next_math:
                    # Evitar absorber "Paso 1" cuando ":" separa
                    if prev_i >= 0 and tokens[prev_i]["kind"] == "word" and tokens[prev_i]["text"].lower() == "paso":
                        continue
                    is_math[idx] = True
                    changed = True
            elif kind == "single_letter":
                low = tok["text"].lower()
                # Conjunción española aislada ("y", "o", "a", "e", "u") entre espacios NO se une salvo junto a relación/operador
                if low in SPANISH_SINGLE_LETTER_WORDS:
                    adj_rel_next = next_i < m and (
                        tokens[next_i]["kind"] == "op"
                        or (
                            tokens[next_i]["kind"] == "latex"
                            and re.match(
                                r"^\\(?:neq?|leq?|geq?|in|notin|to|rightarrow|approx|equiv)\b",
                                tokens[next_i]["text"],
                            )
                        )
                    )
                    adj_op_prev = prev_i >= 0 and tokens[prev_i]["kind"] == "op"
                    if (adj_rel_next and next_math) or (adj_op_prev and prev_math):
                        is_math[idx] = True
                        changed = True
                elif prev_math or next_math:
                    is_math[idx] = True
                    changed = True
            elif kind == "punct" and tok["text"] == "," and prev_math and next_math:
                is_math[idx] = True
                changed = True

    # Incluir espacios internos entre dos tokens marcados como math
    for idx, tok in enumerate(tokens):
        if tok["kind"] == "space":
            prev_i = _prev_non_space(idx)
            next_i = _next_non_space(idx)
            if prev_i >= 0 and next_i < m and is_math[prev_i] and is_math[next_i]:
                is_math[idx] = True

    # Reconstruir envolviendo cada bloque math contiguo en $...$
    partes: list[str] = []
    idx = 0
    while idx < m:
        if not is_math[idx]:
            partes.append(tokens[idx]["text"])
            idx += 1
            continue

        end = idx
        while end < m and is_math[end]:
            end += 1
        bloque = "".join(t["text"] for t in tokens[idx:end])
        lead_ws = len(bloque) - len(bloque.lstrip())
        trail_ws = len(bloque) - len(bloque.rstrip())
        core = bloque.strip()
        if lead_ws:
            partes.append(bloque[:lead_ws])
        if core:
            partes.append(f"${core}$")
        if trail_ws:
            partes.append(bloque[len(bloque) - trail_ws :])
        idx = end

    return "".join(partes)


def _reparar_signos_dolar_impares(texto: str) -> str:
    """Si hay un signo `$` simple desbalanceado fuera de `$$...$$`, cierra o limpia el delimitador."""
    if "$" not in texto:
        return texto

    # Enmascarar temporalmente bloques $$...$$ y \$
    mascara = re.sub(r"\$\$[\s\S]*?\$\$|\\\$", lambda m: " " * len(m.group(0)), texto)
    posiciones = [idx for idx, ch in enumerate(mascara) if ch == "$"]
    if len(posiciones) % 2 == 0:
        return texto

    ultimo_idx = posiciones[-1]
    cola = texto[ultimo_idx + 1 :]
    if LATEX_CMD_PATTERN.search(cola) or re.search(r"[\^_{}=]", cola):
        # Cerrar antes de puntuación final si existe
        m_punct = re.search(r"([.;:!?]+)\s*$", cola)
        if m_punct:
            corte = ultimo_idx + 1 + m_punct.start()
            return texto[:corte] + "$" + texto[corte:]
        return texto.rstrip() + "$"
    # Si era un $ suelto sin matemática detrás, escaparlo o quitarlo
    return texto[:ultimo_idx] + texto[ultimo_idx + 1 :]


def sanitizar_texto_latex(texto: Any) -> str:
    """Sanitiza un campo de texto con posible LaTeX generado por IA para renderizado seguro en KaTeX."""
    if texto is None:
        return ""
    limpio = recuperar_caracteres_control_latex(str(texto)).strip()
    if not limpio:
        return ""

    limpio = _reparar_signos_dolar_impares(limpio)

    segmentos = EXISTING_MATH_BLOCK_RE.split(limpio)
    resultado: list[str] = []

    for idx, seg in enumerate(segmentos):
        if not seg:
            continue
        if idx % 2 == 1:
            # Segmento matemático ya delimitado
            if seg.startswith("$$") and seg.endswith("$$") and len(seg) >= 4:
                inner = reparar_delimitadores_left_right(seg[2:-2])
                resultado.append(f"$${inner}$$")
            elif seg.startswith("$") and seg.endswith("$") and len(seg) >= 2:
                inner = reparar_delimitadores_left_right(seg[1:-1])
                resultado.append(f"${inner}$")
            elif seg.startswith(r"\[") and seg.endswith(r"\]") and len(seg) >= 4:
                inner = reparar_delimitadores_left_right(seg[2:-2])
                resultado.append(f"$${inner}$$")
            elif seg.startswith(r"\(") and seg.endswith(r"\)") and len(seg) >= 4:
                inner = reparar_delimitadores_left_right(seg[2:-2])
                resultado.append(f"${inner}$")
            else:
                resultado.append(seg)
        else:
            resultado.append(_envolver_latex_en_texto_plano(seg))

    return "".join(resultado)
