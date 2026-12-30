@echo off
chcp 65001 >nul
rem Opens start.cmd, minimised, each time this person signs in to Windows.
set "APP=%~dp0"
set "LINK=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Bocadillos.lnk"
powershell -NoProfile -Command "$ErrorActionPreference = 'Stop'; $s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:LINK); $s.TargetPath = $env:APP + 'start.cmd'; $s.WorkingDirectory = $env:APP; $s.WindowStyle = 7; $s.Save()" || (pause & exit /b 1)
echo.
echo   L’application se lancera toute seule avec cette session Windows.
echo   Pour annuler, supprimez ce fichier :
echo   "%LINK%"
echo.
pause
