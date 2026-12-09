@echo off
REM Envia as planilhas de C:\Origem para o banco na nuvem (Supabase).
cd /d "%~dp0"
node --env-file=.env scripts\importar.mjs "C:\Origem" %*
pause
