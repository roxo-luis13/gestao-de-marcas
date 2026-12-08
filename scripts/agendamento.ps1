param([ValidateSet('instalar', 'remover')][string]$Acao = 'instalar')

$ErrorActionPreference = 'Stop'
$nomeTarefa = 'Gestao de Marcas - Importar'
$pastaApp = Split-Path -Parent $PSScriptRoot
$bat = Join-Path $pastaApp 'Importar.bat'

if ($Acao -eq 'remover') {
  Unregister-ScheduledTask -TaskName $nomeTarefa -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host "Agendamento '$nomeTarefa' removido."
  exit 0
}

$acaoTarefa = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$bat`"" -WorkingDirectory $pastaApp
$gatilho = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday, Tuesday, Wednesday, Thursday, Friday -At '10:00'
# StartWhenAvailable: se o PC estiver desligado as 10h, roda assim que ligar.
$config = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Hours 1) -MultipleInstances IgnoreNew

Register-ScheduledTask -TaskName $nomeTarefa -Action $acaoTarefa -Trigger $gatilho -Settings $config `
  -Description 'Importa propostas, pedidos e notas fiscais da pasta de origem para o banco do app Gestao de Marcas.' -Force | Out-Null

Write-Host ""
Write-Host "Pronto! A importacao vai rodar de segunda a sexta as 10h00."
Write-Host "Se o computador estiver desligado nesse horario, ela roda assim que ele for ligado."
Write-Host "Para conferir: abra o 'Agendador de Tarefas' do Windows e procure '$nomeTarefa'."
