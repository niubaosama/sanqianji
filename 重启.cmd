@echo off
setlocal
title Sanqianji - Restart
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\service.ps1" -Action Restart -OpenBrowser
set "result=%errorlevel%"
echo.
pause
exit /b %result%
