#!/usr/bin/env python3
"""Lightweight no-cache static HTTP server so mobile WebViews never load stale ES modules."""
import http.server, socketserver, sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8199

class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()
    def log_message(self, format, *args):
        pass

class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True

with ReusableTCPServer(('127.0.0.1', PORT), NoCacheHandler) as httpd:
    print(f'Serving no-cache Beiyi Touge on http://127.0.0.1:{PORT}', flush=True)
    httpd.serve_forever()
