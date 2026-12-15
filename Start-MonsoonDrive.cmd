@echo off
title Monsoon Drive
cd /d "%~dp0"
where node >nul 2>nul || (echo Monsoon Drive needs Node.js. Get it from https://nodejs.org and try again. & pause & exit /b)
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:7781"
node server.cjs
if errorlevel 1 pause
