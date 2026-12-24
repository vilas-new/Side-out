"""Local Wi-Fi pilot server. Run with python server.py."""
import hashlib
import hmac
import json
import os
import re
import sqlite3
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
DB = ROOT / "matches.sqlite3"
PATH = re.compile(r"/api/([a-f0-9]{32})")
PORT = int(os.environ.get("SIDEOUT_PORT", "8787"))


class Handler(SimpleHTTPRequestHandler):
    def reply(self, status, body=b"{}"):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if not path.startswith("/api/"):
            return super().do_GET()
        route = PATH.fullmatch(path)
        if not route:
            return self.reply(404)
        with sqlite3.connect(DB) as db:
            row = db.execute("SELECT body FROM matches WHERE id=?", route.groups()).fetchone()
        self.reply(200, row[0]) if row else self.reply(404)

    def do_PUT(self):
        route = PATH.fullmatch(self.path)
        secret = self.headers.get("X-Match-Key", "")
        if not route or not re.fullmatch(r"[a-f0-9]{32}", secret):
            return self.reply(403)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 1_000_000:
                return self.reply(413)
            body = self.rfile.read(size)
            data = json.loads(body)
            rev = data["rev"]
            if data["id"] != route[1] or type(rev) is not int or not 1 <= rev < 2**63:
                raise ValueError()
        except (ValueError, KeyError, TypeError):
            return self.reply(400)
        digest = hashlib.sha256(secret.encode()).digest()
        with sqlite3.connect(DB) as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT owner,rev,body FROM matches WHERE id=?", route.groups()).fetchone()
            if row and not hmac.compare_digest(row[0], digest):
                return self.reply(403)
            if row and (row[1] > rev or (row[1] == rev and row[2] != body)):
                return self.reply(409)
            db.execute("INSERT OR REPLACE INTO matches VALUES(?,?,?,?)", (route[1], digest, rev, body))
        self.reply(200)


if __name__ == "__main__":
    with sqlite3.connect(DB) as db:
        db.execute("CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY,owner BLOB,rev INTEGER,body BLOB)")
    handler = partial(Handler, directory=str(ROOT / "public"))
    ThreadingHTTPServer(("0.0.0.0", PORT), handler).serve_forever()
