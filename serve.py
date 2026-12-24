import mimetypes
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
HOST = "127.0.0.1"
PORT = 8767

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("model/gltf-binary", ".glb")
mimetypes.add_type("model/gltf+json", ".gltf")

class ApexHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        path = self.path.split("?")[0].lower()
        if path.endswith(".json") and "manifest" in path:
            self.send_header("Content-Type", "application/manifest+json; charset=utf-8")
        if path in ("/", "/index.html", "/sw.js") or path.endswith(".js"):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass

if __name__ == "__main__":
    print(f"Apex Turbo server running at http://{HOST}:{PORT}/")
    server = ThreadingHTTPServer((HOST, PORT), ApexHandler)
    server.serve_forever()
