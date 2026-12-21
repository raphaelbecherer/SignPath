"""Statischer Server für web/, geeignet für den Tunnel zum iPhone.

- Keine Verzeichnislisten.
- web/testdata/ (LedaSila-Testvideos) nur lokal, nicht über den Tunnel.
- Nur GET/HEAD.

    python scripts/serve.py [--port 8766]
"""
from __future__ import annotations

import argparse
import functools
import http.server
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".mjs": "text/javascript", ".wasm": "application/wasm",
                      ".webmanifest": "application/manifest+json", ".task": "application/octet-stream"}

    def _via_tunnel(self) -> bool:
        # cloudflared setzt diese Header; lokale Aufrufe haben sie nicht.
        return any(h in self.headers for h in ("Cf-Connecting-Ip", "Cf-Ray", "X-Forwarded-For"))

    def send_head(self):
        path = self.path.split("?", 1)[0]
        if path.startswith("/testdata") and self._via_tunnel():
            self.send_error(404)
            return None
        return super().send_head()

    def list_directory(self, path):  # keine Verzeichnislisten
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "camera=(self), microphone=(), geolocation=()")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass  # ruhig bleiben


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8766)
    args = ap.parse_args()
    server = http.server.ThreadingHTTPServer(("127.0.0.1", args.port),
                                             functools.partial(Handler, directory=str(WEB)))
    print(f"SignPath: http://127.0.0.1:{args.port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
