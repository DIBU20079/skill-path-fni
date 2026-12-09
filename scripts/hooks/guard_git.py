import json
import re
import sys

BLOCKED_PATTERNS = [
    r"\bgit\b(?:[ \t]+[^\s;&|]+)*?[ \t]+(commit|push|reset|checkout|restore|clean|merge|rebase|cherry-pick)\b",
    r"\brm\s+-rf\b",
]
COMMAND_KEYS = {"command", "commandline", "cmd", "script"}


def extract_commands(obj) -> list[str]:
    found: list[str] = []
    if isinstance(obj, dict):
        for key, value in obj.items():
            if key.lower() in COMMAND_KEYS and isinstance(value, str):
                found.append(value)
            elif isinstance(value, (dict, list)):
                found.extend(extract_commands(value))
            elif isinstance(value, str) and value.strip().startswith("{"):
                try:
                    found.extend(extract_commands(json.loads(value)))
                except json.JSONDecodeError:
                    pass
    elif isinstance(obj, list):
        for item in obj:
            found.extend(extract_commands(item))
    return found


def emit_decision(decision: str, reason: str | None = None) -> int:
    output: dict[str, str] = {"decision": decision}
    if reason:
        output["reason"] = reason
    sys.stdout.write(json.dumps(output, ensure_ascii=True) + "\n")
    return 0


def main() -> int:
    raw = sys.stdin.read().strip()
    if not raw:
        return emit_decision("allow")

    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        return emit_decision("allow")

    commands = extract_commands(payload)
    for command in commands:
        for pattern in BLOCKED_PATTERNS:
            if re.search(pattern, command, re.IGNORECASE):
                msg = (
                    f"BLOQUEADO POR HOOK DE SKILL-PATH: El comando '{command}' "
                    "modifica el estado de Git o elimina archivos de forma destructiva. "
                    "El agente tiene prohibido ejecutar commits, pushes, resets o limpiezas; "
                    "déjalo listo para que el desarrollador lo ejecute en PowerShell."
                )
                return emit_decision("deny", msg)

    return emit_decision("allow")


if __name__ == "__main__":
    raise SystemExit(main())
