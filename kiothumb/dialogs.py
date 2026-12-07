"""Janelas nativas de "escolher pasta" e "salvar como".

O tkinter precisa rodar na thread principal, então o servidor coloca o pedido
numa fila e a thread principal atende.
"""
import queue
import threading

_requests = queue.Queue()


def available() -> bool:
    try:
        import tkinter  # noqa: F401
        return True
    except ImportError:
        return False


def ask(kind: str, **options):
    """Chamado pelo servidor. Retorna o caminho, "" se cancelado ou None se indisponível."""
    if not available():
        return None
    done = threading.Event()
    box = {}
    _requests.put((kind, options, done, box))
    if not done.wait(timeout=600):
        return ""
    return box.get("result")


def serve_pending(timeout=0.2):
    """Chamado em loop pela thread principal."""
    try:
        kind, options, done, box = _requests.get(timeout=timeout)
    except queue.Empty:
        return
    try:
        import tkinter
        from tkinter import filedialog

        root = tkinter.Tk()
        root.withdraw()
        root.attributes("-topmost", True)
        root.update()
        root.focus_force()
        filetypes = [("Preset do KioThumb-EX", "*.kiothumb")]
        if kind == "folder":
            result = filedialog.askdirectory(parent=root, title="Pasta das imagens geradas",
                                             initialdir=options.get("initial") or None)
        elif kind == "save":
            result = filedialog.asksaveasfilename(
                parent=root, title="Salvar preset", defaultextension=".kiothumb",
                filetypes=filetypes, initialfile=options.get("name", "meu preset"))
        else:
            result = filedialog.askopenfilename(parent=root, title="Abrir preset",
                                                filetypes=filetypes)
        root.destroy()
        box["result"] = result or ""
    except Exception as exc:
        print("Falha na janela de arquivos:", exc)
        box["result"] = None
    finally:
        done.set()
