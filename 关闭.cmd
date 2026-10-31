@echo off
setlocal
title Sanqianji - Stop
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\service.ps1" -Action Stop
set "result=%errorlevel%"
echo.
pause
exit /b %result%
