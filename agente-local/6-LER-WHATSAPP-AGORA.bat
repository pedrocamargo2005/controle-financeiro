@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Ler o grupo agora
node src\agente.mjs sincronizar
echo.
echo Confira as despesas encontradas na tela Revisao do site.
pause
