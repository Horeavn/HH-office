"""Chạy toàn bộ kiểm thử trong Chrome hoặc Edge headless, với hồ sơ trình duyệt tạm.

Cách dùng: python tests/run.py [domain|backup|ui] [--show]
Không chọn nhóm thì cả ba nhóm chạy song song, mỗi nhóm một máy chủ và hồ sơ riêng.
"""
import functools
import http.server
import json
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BROWSERS = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
]
TIMEOUT = 60
SUITES = ("domain", "backup", "ui")


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}
    result = None
    offline = False
    done = threading.Event()

    def do_GET(self):
        if self.path == "/__files":
            files = [p.relative_to(ROOT).as_posix() for d in ("js", "css", "icons") for p in (ROOT / d).rglob("*.*")]
            return self.reply(json.dumps(files).encode(), "application/json")
        if Handler.offline:
            return self.send_error(503)
        return super().do_GET()

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if self.path == "/__result":
            Handler.result = json.loads(body)
            Handler.done.set()
        elif self.path in ("/__offline", "/__online"):
            Handler.offline = self.path == "/__offline"
        self.reply(b"", "text/plain")

    def reply(self, body, content_type):
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    suite = next((arg for arg in sys.argv[1:] if arg in SUITES), None)
    if suite:
        return run_suite(suite)
    runs = [subprocess.Popen([sys.executable, __file__, name, *sys.argv[1:]]) for name in SUITES]
    sys.exit(max([run.wait() for run in runs]))


def run_suite(suite):
    browser = next((path for path in BROWSERS if Path(path).exists()), None)
    if not browser:
        sys.exit("Không tìm thấy Chrome hoặc Edge.")
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/tests/index.html?runner={suite}"
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        command = [browser, f"--user-data-dir={profile}", "--no-first-run", "--disable-gpu",
                   "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]
        if "--show" not in sys.argv:
            command.append("--headless=new")
        process = subprocess.Popen([*command, url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            finished = Handler.done.wait(TIMEOUT)
        finally:
            process.terminate()
            process.wait(10)
            server.shutdown()
    if not finished:
        sys.exit("FAIL  Quá thời gian chờ, trình duyệt không trả kết quả.")
    print(f"[{suite}]\n{Handler.result['text']}", flush=True)
    sys.exit(1 if Handler.result["failed"] else 0)


if __name__ == "__main__":
    main()
