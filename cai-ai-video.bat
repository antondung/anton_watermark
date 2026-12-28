@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set PYTHONUTF8=1
set "PY=.video-ai\Scripts\python.exe"
if not exist "%PY%" (
  py -3.11 -m venv .video-ai
  if errorlevel 1 goto fail
)
"%PY%" -m pip install --disable-pip-version-check --only-binary=:all: -r video-ai\requirements.txt
if errorlevel 1 goto fail
"%PY%" video-ai\install.py
if errorlevel 1 goto fail
pause
exit /b 0
:fail
echo Chưa cài xong. Kiểm tra Python 3.11 x64, mạng và dung lượng đĩa rồi chạy lại.
pause
exit /b 1
