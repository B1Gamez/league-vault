"""Local preview server for League Vault: python serve.py  ->  http://localhost:8080

Same as `python -m http.server`, but tells the browser not to cache files so
edits show up on a normal refresh.
"""
import http.server
import socketserver

PORT = 8080


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


http.server.SimpleHTTPRequestHandler.extensions_map[".js"] = "text/javascript"
http.server.SimpleHTTPRequestHandler.extensions_map[".webmanifest"] = "application/manifest+json"

with socketserver.ThreadingTCPServer(("", PORT), NoCacheHandler) as httpd:
    print(f"League Vault running at http://localhost:{PORT}  (Ctrl+C to stop)")
    httpd.serve_forever()
