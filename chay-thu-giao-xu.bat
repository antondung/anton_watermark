@echo off
setlocal
cd /d "%~dp0"
set "PORT=4780"
set "LOCAL_PREVIEW=1"
if not exist "parish-push\node_modules\web-push\package.json" (
  call npm.cmd ci --ignore-scripts --prefix parish-push
  if errorlevel 1 (
    echo Khong cai duoc thu vien thong bao day.
    pause
    exit /b 1
  )
)
if not exist "parish-data\calendar-2027.json" (
  py -3 import-parish.py
  if errorlevel 1 (
    echo Khong nap duoc lich Excel 2027.
    pause
    exit /b 1
  )
)
echo Mo http://127.0.0.1:4780/ de dung thu tren may nay.
node server.mjs
pause
