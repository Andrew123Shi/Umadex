@echo off
title Umadex data sync
cd /d "%~dp0"
set PYTHONIOENCODING=utf-8
if not exist .venv (
  echo Creating the Python environment. This only happens once.
  py -3.12 -m venv .venv || python -m venv .venv || goto fail
  .venv\Scripts\python -m pip install -q -r scripts\requirements.txt || goto fail
)
.venv\Scripts\python scripts\sync_gamedata.py || goto fail
echo.
echo Updating event rewards from uma.guide ...
.venv\Scripts\python scripts\import_rewards.py || echo Event rewards were not updated. The last copy is still in place.
if not "%1"=="nopause" pause
exit /b 0
:fail
echo.
echo Sync failed. The message above says why.
if not "%1"=="nopause" pause
exit /b 1
