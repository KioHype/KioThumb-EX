"""Atalho para rodar o programa (e entrada usada para criar o .exe)."""
import sys
import traceback


def report(error_text):
    """Mostra o erro numa janela e guarda em um arquivo, para nunca falhar em silêncio."""
    try:
        from pathlib import Path
        import os
        base = Path(os.environ.get("APPDATA", Path.home())) / "KioThumb-EX"
        base.mkdir(parents=True, exist_ok=True)
        (base / "erro.txt").write_text(error_text, encoding="utf-8")
    except Exception:
        pass
    print(error_text, file=sys.stderr)
    try:
        import tkinter
        from tkinter import messagebox
        root = tkinter.Tk()
        root.withdraw()
        messagebox.showerror("KioThumb-EX não abriu",
                             "Ocorreu um erro ao iniciar:\n\n" + error_text[-1200:])
        root.destroy()
    except Exception:
        pass


if __name__ == "__main__":
    try:
        from kiothumb.main import main
        main()
    except SystemExit:
        raise
    except BaseException:
        report(traceback.format_exc())
        sys.exit(1)
