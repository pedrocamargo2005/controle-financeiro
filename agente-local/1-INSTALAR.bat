@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Instalando o robo do WhatsApp
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo O Node.js nao esta instalado.
  echo Instale a versao LTS em https://nodejs.org e depois abra este arquivo de novo.
  start https://nodejs.org
  pause
  exit /b 1
)
echo Instalando os componentes do robo... isso pode levar alguns minutos.
call npm install --no-audit --no-fund
if errorlevel 1 ( echo. & echo Deu erro na instalacao. Tire um print desta janela. & pause & exit /b 1 )
call npx playwright install chromium
echo.
echo ==========================================================
echo  Instalacao concluida! Agora abra: 2-COLOCAR-SENHA-DO-ROBO
echo ==========================================================
pause
