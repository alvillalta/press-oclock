import subprocess
import sys
from pathlib import Path

BACKEND_DIRECTORY = Path(__file__).resolve().parents[1]


def test_models_have_no_pending_migrations() -> None:
    # Compara los modelos con la base que test_database ya dejó en head; un cambio sin migración falla aquí
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "check"],
        cwd=BACKEND_DIRECTORY,
        capture_output=True,
        text=True,
    )

    assert result.returncode == 0, result.stdout + result.stderr
