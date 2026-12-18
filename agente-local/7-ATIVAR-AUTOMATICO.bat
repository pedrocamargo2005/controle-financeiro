@echo off
cd /d "%~dp0"
echo Cria a tarefa automatica: o robo confere ao ligar o computador e a cada 6 horas,
echo e le o WhatsApp sempre que a ultima leitura tiver 3 dias ou mais.
powershell -ExecutionPolicy Bypass -File windows\instalar-agendamento.ps1
pause
