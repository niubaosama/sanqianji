@echo off
setlocal
title Sanqianji - Start
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\service.ps1" -Action Start -OpenBrowser
set "result=%errorlevel%"
echo.
pause
exit /b %result%
