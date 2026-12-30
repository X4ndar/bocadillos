@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Installez Node.js 24 ou plus recent : https://nodejs.org & pause & exit /b 1)
if not exist dist\index.html (
  call npm install && call npm run build || (pause & exit /b 1)
)
node server/index.ts
pause
