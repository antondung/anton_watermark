@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "parish-push\node_modules\web-push\package.json" (
  call npm.cmd ci --ignore-scripts --prefix parish-push
  if errorlevel 1 exit /b 1
)
start "" "http://localhost:3456"
node server.mjs
pause
