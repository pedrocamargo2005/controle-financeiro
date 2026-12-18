@echo off
cd /d "%~dp0"
echo Vai abrir o Bloco de Notas. Na linha AGENTE_SENHA=, troque o texto pela senha
echo da conta do robo (pedro...+agente). Depois salve (Ctrl+S) e feche.
pause
notepad .env
