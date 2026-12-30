@echo off
chcp 65001 >nul
title Bocadillos du bureau
cd /d "%~dp0"
node -e "process.exit(parseInt(process.versions.node) >= 24 ? 0 : 1)" >nul 2>nul || (echo Installez Node.js, version 24 ou plus : https://nodejs.org & pause & exit /b 1)
if not exist dist\index.html (
  call npm ci && call npm run build || (pause & exit /b 1)
)
:run
node server/index.ts
rem 0: stopped on purpose. 2: already running. Anything else is a crash.
if %errorlevel% equ 0 exit /b 0
if %errorlevel% equ 2 (pause & exit /b 2)
echo.
echo   Nouvel essai dans 5 secondes...
ping -n 6 127.0.0.1 >nul
goto run
