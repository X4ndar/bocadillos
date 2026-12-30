@echo off
chcp 65001 >nul
cd /d "%~dp0"
(
  git pull --ff-only && call npm ci && call npm run build || (echo. & echo   La mise à jour n’a pas abouti. L’application actuelle peut continuer. & pause & exit /b 1)
  echo.
  echo   C'est fait. Fermez la fenêtre de l’application, puis relancez start.cmd.
  pause
  exit /b 0
)
