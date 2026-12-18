# Cria a tarefa agendada "Agente Obras - WhatsApp" para o usuário atual.
# Gatilhos: ao entrar no Windows (2 min depois) e a cada 6 horas.
# A cada disparo o agente CONFERE se já passaram 3 dias; se não, não faz nada.
# Se o computador estiver desligado no dia previsto, roda assim que for ligado.
# Uso (PowerShell, na pasta agente-local):  powershell -ExecutionPolicy Bypass -File windows\instalar-agendamento.ps1

$ErrorActionPreference = 'Stop'
$pasta = Split-Path -Parent $PSScriptRoot
$script = Join-Path $PSScriptRoot 'verificar.cmd'
New-Item -ItemType Directory -Force -Path (Join-Path $pasta 'dados') | Out-Null

$acao = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$script`"" -WorkingDirectory $pasta
$aoEntrar = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$aoEntrar.Delay = 'PT2M'
$periodico = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddHours(8) -RepetitionInterval (New-TimeSpan -Hours 6)
$config = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName 'Agente Obras - WhatsApp' -Action $acao -Trigger @($aoEntrar, $periodico) `
  -Settings $config -Principal $principal -Description 'Le o grupo TUDO ADM OBRA MS a cada 3 dias e envia despesas para revisao.' -Force | Out-Null

Write-Host 'Tarefa "Agente Obras - WhatsApp" criada. Para remover:'
Write-Host '  Unregister-ScheduledTask -TaskName "Agente Obras - WhatsApp" -Confirm:$false'
