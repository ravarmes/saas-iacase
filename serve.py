#!/usr/bin/env python3
"""Serve the production build with Python's built-in HTTP server.

Runs `npm run build` when the bundle in dist/ is missing or older than the
sources, then serves dist/ with SPA fallback, caching disabled and explicit
MIME types (the Windows registry often maps .js to text/plain, which makes
browsers refuse to execute the ES modules Vite emits).

Usage:
    python serve.py                 # build if needed + serve on 8000
    python serve.py --port 3000
    python serve.py --no-build      # serve the existing dist/ as is
    python serve.py --force-build   # rebuild even if dist/ looks current
    python serve.py --host 0.0.0.0  # expose on the local network
"""

from __future__ import annotations

import argparse
import shutil
import socket
import subprocess
import sys
import threading
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"

# Touching any of these invalidates a previous build.
WATCHED = (
    "src",
    "public",
    "index.html",
    "package.json",
    "vite.config.ts",
    "tsconfig.app.json",
)

# Served regardless of the OS mime database, so module scripts always load.
FORCED_TYPES = {
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".wasm": "application/wasm",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
}


def newest_mtime(names: tuple[str, ...]) -> float:
    """Most recent modification time across the watched files and folders."""
    latest = 0.0
    for name in names:
        target = ROOT / name
        if target.is_file():
            latest = max(latest, target.stat().st_mtime)
        elif target.is_dir():
            for path in target.rglob("*"):
                if path.is_file():
                    latest = max(latest, path.stat().st_mtime)
    return latest


def build_is_stale() -> bool:
    index = DIST / "index.html"
    if not index.is_file():
        return True
    return newest_mtime(WATCHED) > index.stat().st_mtime


def run_build() -> None:
    npm = shutil.which("npm")
    if npm is None:
        sys.exit("npm nao encontrado no PATH. Instale o Node.js ou use --no-build.")
    print("> npm run build")
    result = subprocess.run([npm, "run", "build"], cwd=str(ROOT))
    if result.returncode != 0:
        sys.exit(f"Build falhou (codigo {result.returncode}). Servidor nao iniciado.")


def pick_port(host: str, first: int, attempts: int = 20) -> int:
    """First free port starting at `first`, so a busy 8000 is not fatal."""
    for candidate in range(first, first + attempts):
        with socket.socket() as probe:
            try:
                probe.bind((host, candidate))
            except OSError:
                continue
            return candidate
    sys.exit(f"Nenhuma porta livre entre {first} e {first + attempts - 1}.")


class AppHandler(SimpleHTTPRequestHandler):
    """Static handler with SPA fallback and no caching."""

    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, **FORCED_TYPES}

    def translate_path(self, path: str) -> str:
        resolved = Path(super().translate_path(path))
        # Unknown extensionless paths belong to the client-side router.
        if not resolved.exists() and not resolved.suffix:
            return str(DIST / "index.html")
        return str(resolved)

    def end_headers(self) -> None:
        # A rebuilt bundle must never be shadowed by a cached response.
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()

    def log_message(self, format: str, *args) -> None:
        sys.stdout.write("  %s\n" % (format % args))


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Compila e serve o build de producao com o servidor HTTP do Python."
    )
    parser.add_argument("--port", type=int, default=8000, help="porta inicial (padrao: 8000)")
    parser.add_argument("--host", default="127.0.0.1", help="host (padrao: 127.0.0.1)")
    parser.add_argument("--no-build", action="store_true", help="serve dist/ sem compilar")
    parser.add_argument("--force-build", action="store_true", help="compila mesmo se atualizado")
    parser.add_argument("--no-open", action="store_true", help="nao abre o navegador")
    args = parser.parse_args()

    if args.no_build:
        if not (DIST / "index.html").is_file():
            sys.exit("dist/ nao encontrado. Rode sem --no-build para compilar antes.")
        print("Build ignorado (--no-build).")
    elif args.force_build or build_is_stale():
        run_build()
    else:
        print("dist/ ja esta atualizado (use --force-build para recompilar).")

    port = pick_port(args.host, args.port)
    server = ThreadingHTTPServer(
        (args.host, port), partial(AppHandler, directory=str(DIST))
    )
    visitable_host = "127.0.0.1" if args.host in ("0.0.0.0", "::") else args.host
    url = f"http://{visitable_host}:{port}/"

    print(f"\nServindo {DIST} em {url}")
    print("Ctrl+C para encerrar.\n")
    if not args.no_open:
        threading.Timer(0.5, webbrowser.open, [url]).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor encerrado.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
