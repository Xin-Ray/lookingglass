import http.server
import mimetypes

mimetypes.add_type("model/gltf+json", ".gltf")
mimetypes.add_type("application/octet-stream", ".bin")
mimetypes.add_type("application/javascript", ".js")

handler = http.server.SimpleHTTPRequestHandler
handler.extensions_map.update({
    ".gltf": "model/gltf+json",
    ".bin":  "application/octet-stream",
    ".js":   "application/javascript",
    ".mjs":  "application/javascript",
})

if __name__ == "__main__":
    import socketserver
    class ThreadedTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
        allow_reuse_address = True
    PORT = 8080
    with ThreadedTCPServer(("", PORT), handler) as httpd:
        print(f"Serving at http://localhost:{PORT}")
        httpd.serve_forever()
