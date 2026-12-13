#!/usr/bin/env python3
"""Lightweight internal webhook for one-click pre-demo reset.

Only starts when XURI_DEMO_RESET_SECRET (>= 16 chars) is set in the environment.
Listens on 127.0.0.1:${DEMO_RESET_WEBHOOK_PORT:-9099} and accepts:
  POST /internal/demo-reset
  Header: X-Reset-Secret: <secret>
"""

import hmac
import json
import os
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

SECRET = os.environ.get("XURI_DEMO_RESET_SECRET", "").strip()
BIND_HOST = os.environ.get("DEMO_RESET_WEBHOOK_HOST", "127.0.0.1").strip() or "127.0.0.1"
BIND_PORT = int(os.environ.get("DEMO_RESET_WEBHOOK_PORT", "9099"))
COOLDOWN_SECONDS = int(os.environ.get("DEMO_RESET_COOLDOWN_SECONDS", "60"))
RESET_SCRIPT = Path(__file__).resolve().parent / "reset-demo.sh"

_lock = threading.Lock()
_last_trigger_ts = 0.0
_running = False


class ResetWebhookHandler(BaseHTTPRequestHandler):
    def _send_json(self, status_code: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self) -> None:
        global _last_trigger_ts, _running
        if self.path.split("?", 1)[0] != "/internal/demo-reset":
            self._send_json(404, {"ok": False, "message": "Not Found"})
            return

        provided = (self.headers.get("X-Reset-Secret") or "").strip()
        if not provided or not hmac.compare_digest(provided, SECRET):
            self._send_json(403, {"ok": False, "message": "Forbidden"})
            return

        now = time.monotonic()
        with _lock:
            if _running:
                self._send_json(409, {"ok": False, "message": "重置任务正在执行中，请稍候"})
                return
            elapsed = now - _last_trigger_ts
            if _last_trigger_ts > 0 and elapsed < COOLDOWN_SECONDS:
                wait_sec = int(COOLDOWN_SECONDS - elapsed) + 1
                self._send_json(429, {"ok": False, "message": f"触发过于频繁，请 {wait_sec} 秒后再试"})
                return
            _running = True
            _last_trigger_ts = now

        try:
            proc = subprocess.run(
                ["bash", str(RESET_SCRIPT)],
                capture_output=True,
                text=True,
                timeout=180,
            )
            if proc.returncode == 0:
                self._send_json(200, {"ok": True, "message": "演示站重置完成"})
            else:
                tail = (proc.stderr or proc.stdout or "")[-500:]
                self._send_json(500, {"ok": False, "message": "重置脚本执行失败", "detail": tail})
        except subprocess.TimeoutExpired:
            self._send_json(504, {"ok": False, "message": "重置执行超时"})
        except Exception as exc:
            self._send_json(500, {"ok": False, "message": f"重置异常: {exc}"})
        finally:
            with _lock:
                _running = False

    def log_message(self, fmt: str, *args) -> None:
        sys.stdout.write(f"[reset-webhook] {self.address_string()} - {fmt % args}\n")
        sys.stdout.flush()


def main() -> int:
    if len(SECRET) < 16:
        sys.stderr.write(
            "[reset-webhook] XURI_DEMO_RESET_SECRET 未设置或长度不足 16 位，服务未启动。\n"
        )
        return 1
    server = HTTPServer((BIND_HOST, BIND_PORT), ResetWebhookHandler)
    sys.stdout.write(
        f"[reset-webhook] Listening on http://{BIND_HOST}:{BIND_PORT}/internal/demo-reset (cooldown={COOLDOWN_SECONDS}s)\n"
    )
    sys.stdout.flush()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
