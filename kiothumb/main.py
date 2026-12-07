"""Ponto de entrada: sobe o servidor local e abre a janela do programa."""
import argparse
import os
import shutil
import subprocess
import sys
import time
import webbrowser
from pathlib import Path

from . import dialogs, server
from .paths import data_dir


def find_browser():
    """Edge (já vem no Windows) ou Chrome, usados em "modo aplicativo"."""
    candidates = []
    if os.name == "nt":
        for variable in ("PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA"):
            base = os.environ.get(variable)
            if base:
                candidates.append(Path(base) / "Microsoft/Edge/Application/msedge.exe")
                candidates.append(Path(base) / "Google/Chrome/Application/chrome.exe")
    elif sys.platform == "darwin":
        candidates += [Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
                       Path("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge")]
    for path in candidates:
        if path.is_file():
            return str(path)
    for name in ("msedge", "google-chrome", "chromium", "chromium-browser"):
        found = shutil.which(name)
        if found:
            return found
    return None


def open_window(url):
    browser = find_browser()
    if browser:
        try:
            subprocess.Popen([
                browser, f"--app={url}", f"--user-data-dir={data_dir() / 'janela'}",
                "--window-size=1440,900", "--no-first-run", "--no-default-browser-check",
                "--disable-features=Translate"],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return
        except OSError as exc:
            print("Não consegui abrir a janela:", exc)
    webbrowser.open(url)


def main(argv=None):
    parser = argparse.ArgumentParser(prog="KioThumb-EX")
    parser.add_argument("preset", nargs="?", help="arquivo .kiothumb para abrir")
    parser.add_argument("--no-window", action="store_true", help="só inicia o servidor")
    parser.add_argument("--port", type=int, default=0)
    args = parser.parse_args(argv)

    # No .exe sem console não existe saída padrão: registra tudo em um arquivo.
    if sys.stdout is None or sys.stderr is None:
        log = open(data_dir() / "kiothumb.log", "w", encoding="utf-8", buffering=1)
        sys.stdout = sys.stderr = log

    app = server.App(startup_file=args.preset)
    httpd = server.start(app, args.port)
    url = f"http://127.0.0.1:{httpd.server_address[1]}/?token={app.token}"
    print("KioThumb-EX rodando em:", url, flush=True)
    if not args.no_window:
        open_window(url)

    try:
        while True:
            dialogs.serve_pending()
            if args.no_window:
                continue
            idle = time.monotonic() - app.idle_since
            busy = app.job is not None and not app.job.finished
            if app.clients == 0 and not busy:
                if idle > (8 if app.ever_connected else 180):
                    break
    except KeyboardInterrupt:
        pass
    httpd.shutdown()


if __name__ == "__main__":
    main()
