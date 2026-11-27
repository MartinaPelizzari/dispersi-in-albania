"""Server locale per provare la demo senza cache del browser: python3 tools/serve.py [porta]"""
import functools
import http.server
import os
import sys

# Serve sempre la radice del progetto, senza dipendere dalla cartella di lavoro
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
handler = functools.partial(NoCache, directory=ROOT)
http.server.ThreadingHTTPServer(("127.0.0.1", port), handler).serve_forever()
