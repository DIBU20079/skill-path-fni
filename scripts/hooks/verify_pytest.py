import json
from pathlib import Path
import subprocess
import sys

REPO_ROOT = Path(__file__).resolve().parents[2]
TRIGGER_EXTENSIONS = (".py", ".json")


def emit_stop_result(decision: str, reason: str | None = None) -> int:
    output: dict[str, str] = {"decision": decision}
    if reason:
        output["reason"] = reason
    sys.stdout.write(json.dumps(output, ensure_ascii=True) + "\n")
    return 0


def has_relevant_changes() -> bool:
    status = subprocess.run(
        ["git", "status", "--porcelain"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
    )
    if status.returncode != 0:
        # Si Git falla, preferimos correr pytest por seguridad
        return True

    for line in status.stdout.splitlines():
        if not line.strip():
            continue
        # En --porcelain el path empieza en el índice 3 (maneja renombres "a -> b")
        path_part = line[3:].strip()
        if " -> " in path_part:
            path_part = path_part.split(" -> ")[-1].strip()
        path_clean = path_part.strip('"').lower()
        if path_clean.endswith(TRIGGER_EXTENSIONS):
            return True

    return False


def main() -> int:
    raw = sys.stdin.read().strip()
    if not raw:
        return emit_stop_result("allow")

    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        return emit_stop_result("allow")

    if not isinstance(payload, dict):
        return emit_stop_result("allow")

    if bool(payload.get("continuationActive")) or payload.get("terminationReason") != "NO_TOOL_CALL":
        return emit_stop_result("allow")

    if not has_relevant_changes():
        return emit_stop_result("allow")

    result = subprocess.run(
        ["py", "-m", "pytest", "-q"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        details = "\n".join(
            part.strip() for part in (result.stdout, result.stderr) if part and part.strip()
        )
        reason = (
            "VERIFICACIÓN AUTOMÁTICA FALLIDA (py -m pytest):\n"
            f"{details}\n"
            "Corrige los fallos antes de finalizar la tarea."
        )
        return emit_stop_result("continue", reason)

    return emit_stop_result("allow")


if __name__ == "__main__":
    raise SystemExit(main())
