@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Importar historico
if "%~1"=="" (
  echo Como usar: ARRASTE o arquivo .zip da conversa exportada do WhatsApp
  echo e SOLTE em cima deste arquivo 5-IMPORTAR-HISTORICO.
  pause
  exit /b 1
)
echo === 1a etapa: SIMULACAO (nada e gravado) ===
node src\agente.mjs importar "%~1" --obra "NOVA ALVORADA" --simular
echo.
choice /c SN /m "A lista acima parece correta? Gravar de verdade (vai para a tela Revisao do site)"
if errorlevel 2 ( echo Nada foi gravado. & pause & exit /b 0 )
node src\agente.mjs importar "%~1" --obra "NOVA ALVORADA"
echo.
echo Pronto. Confira as despesas na tela Revisao do site.
pause
