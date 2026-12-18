@echo off
setlocal EnableExtensions
set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo.
echo   Launching note browser window...
echo.

start "" "%EDGE%" "--user-data-dir=%ROOT%\edge-demo" "--load-extension=%ROOT%" --no-first-run --no-default-browser-check "https://cs2680.seas.harvard.edu/"

echo   Launched. You can close this window.
timeout /t 3 >nul
endlocal
