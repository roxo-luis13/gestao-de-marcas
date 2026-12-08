@echo off
rem Baixa a versao mais nova do app (se a pasta veio do GitHub via git) e recompila as telas.
cd /d "%~dp0"
if exist .git (
  git pull
  if errorlevel 1 goto erro
)
call npm install --no-audit --no-fund
if errorlevel 1 goto erro
call npm run build
if errorlevel 1 goto erro
echo.
echo  Atualizado. Feche o app (se estiver aberto) e abra de novo pelo Iniciar.bat.
pause
exit /b 0
:erro
echo  Algo deu errado. Veja a mensagem acima.
pause
exit /b 1
