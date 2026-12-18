@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Teste de leitura do grupo
echo Abre o grupo TUDO ADM OBRA MS e mostra as ultimas mensagens. NAO grava nada.
echo.
node src\agente.mjs diagnostico
echo.
echo Tire um print desta janela e mande para o Claude.
pause
