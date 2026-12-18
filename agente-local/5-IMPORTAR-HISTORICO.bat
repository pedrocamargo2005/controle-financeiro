@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Importar historico
if not "%~1"=="" goto exportacao
echo ================================================================
echo  LEITURA COMPLETA do grupo, do inicio ate hoje (primeira vez)
echo ================================================================
echo  - O robo vai rolar a conversa ate o inicio, esperando o WhatsApp
echo    carregar. Pode levar de minutos a algumas horas.
echo  - NAO mexa na janela do Chrome e NAO deixe o computador dormir
echo    (deixe ligado na tomada).
echo  - Tudo vai para a tela Revisao do site. Nada entra nos totais
echo    sem alguem confirmar. Pode rodar de novo: nada e duplicado.
echo.
pause
node src\agente.mjs sincronizar --tudo --obra "NOVA ALVORADA"
echo.
echo Pronto. Confira as despesas na tela Revisao do site.
pause
exit /b 0
:exportacao
echo === Importando conversa exportada: SIMULACAO primeiro (nada e gravado) ===
node src\agente.mjs importar "%~1" --obra "NOVA ALVORADA" --simular
echo.
choice /c SN /m "A lista acima parece correta? Gravar de verdade (vai para a tela Revisao do site)"
if errorlevel 2 ( echo Nada foi gravado. & pause & exit /b 0 )
node src\agente.mjs importar "%~1" --obra "NOVA ALVORADA"
echo.
echo Pronto. Confira as despesas na tela Revisao do site.
pause
