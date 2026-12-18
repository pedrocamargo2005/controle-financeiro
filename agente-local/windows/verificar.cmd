@echo off
REM Executado pelo Agendador de Tarefas do Windows.
REM Só lê o WhatsApp se a última sincronização tiver 3 dias ou mais.
cd /d "%~dp0.."
node src\agente.mjs verificar >> dados\agendamento.log 2>&1
