@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta Node.js. Instalalo desde https://nodejs.org ^(version LTS^) y volve a abrir este archivo.
  pause
  exit /b 1
)
if not exist node_modules call npm install --omit=dev
start "" cmd /c "timeout /t 3 >nul & start http://localhost:3000/panel"
node server.js
pause
