"""Máy chủ HTTP cục bộ bọc VieNeu-TTS v3 Turbo (CPU/ONNX) cho ai-dev-radar.

GET  /health            -> {"ok": true, "voices": [...]}
POST /tts {text, voice} -> audio/wav (48 kHz), header X-Duration-Sec

Chỉ lắng nghe 127.0.0.1. Mô hình nạp một lần, mỗi lần suy luận khoá bằng lock.
"""
import argparse
import io
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import soundfile as sf
from vieneu import Vieneu

SAMPLE_RATE = 48000
LOCK = threading.Lock()
ENGINE = None
DEFAULT_VOICE = "Hải Đăng"


def voice_names():
    return [label.split(" — ")[0].replace("⭐ ", "") for label, _ in ENGINE.list_preset_voices()]


class Handler(BaseHTTPRequestHandler):
    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            self._json(200, {"ok": True, "voices": voice_names()})
        else:
            self._json(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/tts":
            return self._json(404, {"error": "not found"})
        try:
            n = int(self.headers.get("Content-Length", "0"))
            req = json.loads(self.rfile.read(n).decode("utf-8"))
            text = str(req.get("text", "")).strip()
            voice = str(req.get("voice") or DEFAULT_VOICE)
            if not text:
                return self._json(400, {"error": "text rỗng"})
            t0 = time.time()
            with LOCK:
                audio = ENGINE.infer(text, voice=voice)
            buf = io.BytesIO()
            sf.write(buf, audio, SAMPLE_RATE, format="WAV", subtype="PCM_16")
            data = buf.getvalue()
            dur = len(audio) / SAMPLE_RATE
            self.send_response(200)
            self.send_header("Content-Type", "audio/wav")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("X-Duration-Sec", f"{dur:.3f}")
            self.end_headers()
            self.wfile.write(data)
            print(f"[tts] {dur:.1f}s audio / {time.time() - t0:.1f}s, voice={voice}", flush=True)
        except Exception as exc:  # noqa: BLE001
            print("[tts] lỗi:", repr(exc), flush=True)
            self._json(500, {"error": str(exc)})

    def log_message(self, *_):
        pass


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8123)
    args = ap.parse_args()
    print("Đang nạp VieNeu-TTS v3 Turbo...", flush=True)
    ENGINE = Vieneu()
    print(f"Sẵn sàng tại http://127.0.0.1:{args.port}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()
