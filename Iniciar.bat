@echo off
title Gestao de Marcas
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js nao encontrado. Instale a versao LTS em https://nodejs.org e rode este arquivo de novo.
  start "" https://nodejs.org
  pause
  exit /b 1
)

if not exist node_modules (
  echo  Primeira execucao: instalando dependencias, aguarde...
  call npm install --no-audit --no-fund
  if errorlevel 1 goto erro
)

if not exist web\dist\index.html (
  echo  Preparando as telas...
  call npm run build
  if errorlevel 1 goto erro
)

start "" cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:3000"
call npm start
exit /b 0

:erro
echo.
echo  Algo deu errado. Veja a mensagem acima.
pause
exit /b 1
