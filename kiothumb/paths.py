"""Caminhos de recursos e de dados do usuário (funciona no .py e no .exe)."""
import os
import sys
from pathlib import Path


def resource_dir() -> Path:
    """Pasta do pacote. No .exe o PyInstaller extrai tudo em sys._MEIPASS."""
    base = getattr(sys, "_MEIPASS", None)
    if base:
        return Path(base) / "kiothumb"
    return Path(__file__).resolve().parent


def data_dir() -> Path:
    """Onde ficam configurações, rascunho automático e perfil da janela."""
    override = os.environ.get("KIOTHUMB_DATA")
    if override:
        base = Path(override)
    elif os.name == "nt":
        base = Path(os.environ.get("APPDATA", Path.home())) / "KioThumb-EX"
    else:
        base = Path.home() / ".kiothumb-ex"
    base.mkdir(parents=True, exist_ok=True)
    return base


def default_output_dir() -> Path:
    pictures = Path.home() / "Pictures"
    return (pictures if pictures.exists() else Path.home()) / "KioThumb-EX"
