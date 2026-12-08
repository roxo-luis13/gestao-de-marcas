@echo off
rem Importa os arquivos novos ou alterados da pasta de origem (C:\Origem por padrao).
rem E chamado pelo Agendador de Tarefas de segunda a sexta as 10h00.
cd /d "%~dp0"
if not exist node_modules call npm install --no-audit --no-fund
node --disable-warning=ExperimentalWarning server\importar-cli.js --agendado
