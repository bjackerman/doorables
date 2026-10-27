@echo off
rem Doorables Collection Tracker - one-click launcher
cd /d "%~dp0"
where pythonw >nul 2>nul
if %errorlevel%==0 (
  start "" pythonw -m http.server 8517 --bind 127.0.0.1
) else (
  start "" python -m http.server 8517 --bind 127.0.0.1
)
powershell -NoProfile -Command "for($i=0;$i -lt 30;$i++){try{$r=Invoke-WebRequest -Uri 'http://127.0.0.1:8517/index.html' -UseBasicParsing -TimeoutSec 2;if($r.StatusCode -eq 200){break}}catch{Start-Sleep -Milliseconds 500}}"
start "" http://127.0.0.1:8517/index.html
echo Server running at http://127.0.0.1:8517 - close this window (and the Python tray) to stop.