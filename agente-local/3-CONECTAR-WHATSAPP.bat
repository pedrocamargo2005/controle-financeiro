@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Conectar WhatsApp
echo Vai abrir uma janela do navegador com o WhatsApp Web.
echo No celular: WhatsApp - Configuracoes - Aparelhos conectados - Conectar um aparelho
echo e escaneie o QR Code. Isso e feito uma unica vez.
echo.
node src\agente.mjs conectar
pause
