@echo off
title Umadex
cd /d "%~dp0"
if not exist node_modules (
  echo Installing packages. This only happens once.
  call npm install || goto fail
)
if not exist public\data\meta.json (
  echo No game data yet. Reading it from the installed game.
  call sync.bat nopause || goto fail
)
rem Already running? Just open the tab.
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient('localhost', 5188); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>nul
if not errorlevel 1 (
  start "" http://localhost:5188
  exit /b
)
echo Umadex is running at http://localhost:5188
echo Close this window to stop it.
call npm run dev -- --open
if errorlevel 1 goto fail
exit /b
:fail
echo.
echo Umadex could not start. The message above says why.
pause
exit /b 1
