"""Pruebas unitarias para los lifecycle hooks de Antigravity en scripts/hooks/."""

from __future__ import annotations

import io
import json
from pathlib import Path
import subprocess
from unittest.mock import patch

import pytest

import scripts.hooks.guard_git as guard_git
import scripts.hooks.verify_pytest as verify_pytest


def _build_pre_tool_payload(command: str) -> str:
    return json.dumps(
        {
            "hookEventName": "PreToolUse",
            "toolCall": {
                "id": "toolu_test_01",
                "name": "run_command",
                "args": {
                    "CommandLine": command,
                },
            },
        }
    )


def _build_stop_payload(
    *,
    termination_reason: str = "NO_TOOL_CALL",
    continuation_active: bool = False,
) -> str:
    return json.dumps(
        {
            "hookEventName": "Stop",
            "executionNum": 1 if continuation_active else 0,
            "terminationReason": termination_reason,
            "continuationActive": continuation_active,
        }
    )


@pytest.mark.parametrize(
    "blocked_command",
    [
        'git commit -m "mensaje"',
        "git push origin main",
        "git clean -fd",
        "git -C . reset --hard",
        "rm -rf build",
    ],
)
def test_guard_git_bloquea_comandos_destructivos(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    blocked_command: str,
) -> None:
    """guard_git.py debe devolver exit 0 y JSON {'decision': 'deny', 'reason': ...}."""
    monkeypatch.setattr("sys.stdin", io.StringIO(_build_pre_tool_payload(blocked_command)))

    exit_code = guard_git.main()
    captured = capsys.readouterr()

    assert exit_code == 0
    assert captured.err == ""
    assert captured.out.isascii()
    output = json.loads(captured.out)
    assert output["decision"] == "deny"
    assert blocked_command in output["reason"]


@pytest.mark.parametrize(
    "safe_command",
    [
        "git status -s",
        "git diff",
        "py -m pytest -v",
    ],
)
def test_guard_git_permite_comandos_lectura(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    safe_command: str,
) -> None:
    """guard_git.py debe devolver exit 0 y JSON {'decision': 'allow'} en lectura."""
    monkeypatch.setattr("sys.stdin", io.StringIO(_build_pre_tool_payload(safe_command)))

    exit_code = guard_git.main()
    captured = capsys.readouterr()

    assert exit_code == 0
    assert captured.err == ""
    assert captured.out.isascii()
    output = json.loads(captured.out)
    assert output == {"decision": "allow"}


def test_guard_git_permite_bloque_multilinea_sin_falso_positivo(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Un git status seguido en otra línea por texto con 'commit' no debe bloquearse."""
    multiline_cmd = 'git status\nWrite-Host "listo para commit"'
    monkeypatch.setattr("sys.stdin", io.StringIO(_build_pre_tool_payload(multiline_cmd)))

    exit_code = guard_git.main()
    captured = capsys.readouterr()

    assert exit_code == 0
    assert captured.err == ""
    assert captured.out.isascii()
    assert json.loads(captured.out) == {"decision": "allow"}


def test_verify_pytest_omite_ejecucion_si_solo_cambian_css_o_md(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Si git status solo reporta .css o .md, no debe invocar pytest."""
    monkeypatch.setattr("sys.stdin", io.StringIO(_build_stop_payload()))

    git_result = subprocess.CompletedProcess(
        args=["git", "status", "--porcelain"],
        returncode=0,
        stdout=" M static/css/base.css\n?? docs/notas.md\n",
        stderr="",
    )

    with patch("scripts.hooks.verify_pytest.subprocess.run", return_value=git_result) as mock_run:
        exit_code = verify_pytest.main()

    captured = capsys.readouterr()
    assert exit_code == 0
    assert mock_run.call_count == 1
    mock_run.assert_called_once_with(
        ["git", "status", "--porcelain"],
        cwd=verify_pytest.REPO_ROOT,
        capture_output=True,
        text=True,
    )
    assert json.loads(captured.out)["decision"] != "continue"


@pytest.mark.parametrize(
    "git_porcelain",
    [
        " M services/ai_generator.py\n",
        " M data/red_conocimientos.json\n",
    ],
)
def test_verify_pytest_corre_con_cwd_repo_root_cuando_cambian_py_o_json(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    git_porcelain: str,
) -> None:
    """Cuando cambian archivos .py o .json, debe correr pytest con cwd=REPO_ROOT."""
    monkeypatch.setattr("sys.stdin", io.StringIO(_build_stop_payload()))

    git_ok = subprocess.CompletedProcess(
        args=["git", "status", "--porcelain"],
        returncode=0,
        stdout=git_porcelain,
        stderr="",
    )
    pytest_ok = subprocess.CompletedProcess(
        args=["py", "-m", "pytest", "-q"],
        returncode=0,
        stdout="42 passed in 0.80s\n",
        stderr="",
    )

    with patch(
        "scripts.hooks.verify_pytest.subprocess.run",
        side_effect=[git_ok, pytest_ok],
    ) as mock_run:
        exit_code = verify_pytest.main()

    captured = capsys.readouterr()
    expected_root = Path(__file__).resolve().parents[1]
    assert verify_pytest.REPO_ROOT == expected_root
    assert exit_code == 0
    assert mock_run.call_count == 2
    assert mock_run.call_args_list[0].kwargs["cwd"] == expected_root
    assert mock_run.call_args_list[1].args[0] == ["py", "-m", "pytest", "-q"]
    assert mock_run.call_args_list[1].kwargs["cwd"] == expected_root
    assert json.loads(captured.out)["decision"] != "continue"


def test_verify_pytest_devuelve_continue_cuando_falla_pytest(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Si pytest falla, debe emitir JSON {'decision': 'continue', 'reason': ...} y exit 0."""
    monkeypatch.setattr("sys.stdin", io.StringIO(_build_stop_payload()))

    git_dirty = subprocess.CompletedProcess(
        args=["git", "status", "--porcelain"],
        returncode=0,
        stdout=" M routes/api_ai.py\n",
        stderr="",
    )
    pytest_fail = subprocess.CompletedProcess(
        args=["py", "-m", "pytest", "-q"],
        returncode=1,
        stdout="FAILED tests/test_app_routes.py::test_index_devuelve_200\n",
        stderr="",
    )

    with patch(
        "scripts.hooks.verify_pytest.subprocess.run",
        side_effect=[git_dirty, pytest_fail],
    ):
        exit_code = verify_pytest.main()

    captured = capsys.readouterr()
    assert exit_code == 0
    assert captured.err == ""
    assert captured.out.isascii()
    output = json.loads(captured.out)
    assert output["decision"] == "continue"
    assert "FAILED tests/test_app_routes.py" in output["reason"]


@pytest.mark.parametrize(
    ("continuation_active", "termination_reason"),
    [
        (True, "NO_TOOL_CALL"),
        (False, "ERROR"),
        (False, "USER_CANCELED"),
    ],
)
def test_verify_pytest_corta_sin_bucle_en_continuacion_o_parada_anormal(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    continuation_active: bool,
    termination_reason: str,
) -> None:
    """Debe salir de inmediato sin llamar subprocess cuando continuationActive=True o razón != NO_TOOL_CALL."""
    monkeypatch.setattr(
        "sys.stdin",
        io.StringIO(
            _build_stop_payload(
                termination_reason=termination_reason,
                continuation_active=continuation_active,
            )
        ),
    )

    with patch("scripts.hooks.verify_pytest.subprocess.run") as mock_run:
        exit_code = verify_pytest.main()

    captured = capsys.readouterr()
    assert exit_code == 0
    mock_run.assert_not_called()
    assert json.loads(captured.out)["decision"] != "continue"


def test_hooks_json_usa_esquema_valido_antigravity() -> None:
    """Verifica rutas relativas desde .agents/ y estructura plana en el evento Stop."""
    hooks_path = Path(__file__).resolve().parents[1] / ".agents" / "hooks.json"
    config = json.loads(hooks_path.read_text(encoding="utf-8"))

    pre_handlers = config["skillpath-git-guard"]["PreToolUse"]
    assert pre_handlers[0]["hooks"][0]["command"] == "py ../scripts/hooks/guard_git.py"

    stop_handlers = config["skillpath-smart-pytest"]["Stop"]
    assert isinstance(stop_handlers, list)
    assert "hooks" not in stop_handlers[0]
    assert stop_handlers[0]["command"] == "py ../scripts/hooks/verify_pytest.py"
