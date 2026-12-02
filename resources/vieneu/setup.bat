@echo off
REM Cài môi trường Python cho VieNeu-TTS (chỉ cần chạy một lần). Cần Python 3.10+.
cd /d "%~dp0"
python -m venv .venv || exit /b 1
.venv\Scripts\python -m pip install --upgrade pip
.venv\Scripts\python -m pip install --default-timeout 120 --retries 10 vieneu
echo Xong. Chạy start.bat để bật máy chủ giọng đọc (cổng 8123).
