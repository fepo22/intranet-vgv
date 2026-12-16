# Programa el robot de Compudata de lunes a viernes cada 15 minutos dentro del horario laboral.
# Cada ejecucion es un ciclo unico; si la anterior sigue en curso, la nueva se omite (IgnoreNew)
# y el robot ademas usa un mutex de escritorio y un bloqueo de archivo para no solaparse.
param(
    [int]$IntervalMinutes = 15,
    [int]$StartHour = 8,
    [int]$EndHour = 19
)
$ErrorActionPreference = 'Stop'
if ($IntervalMinutes -lt 5) { throw 'El intervalo minimo es de 5 minutos.' }
if ($EndHour -le $StartHour) { throw 'EndHour debe ser posterior a StartHour.' }
$taskName = 'APPTMS Inventario Compudata'
$script = Join-Path $PSScriptRoot 'run_stock_robot.ps1'
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
    -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Minimized -File `"$script`"" `
    -WorkingDirectory (Split-Path -Parent $PSScriptRoot)
$days = 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $days -At ([datetime]::Today.AddHours($StartHour))
$repetition = New-ScheduledTaskTrigger -Once -At ([datetime]::Today.AddHours($StartHour)) `
    -RepetitionInterval (New-TimeSpan -Minutes $IntervalMinutes) `
    -RepetitionDuration (New-TimeSpan -Hours ($EndHour - $StartHour))
$trigger.Repetition = $repetition.Repetition
# El robot controla el escritorio: solo corre con la sesion del usuario iniciada.
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 45) `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal `
    -Settings $settings -Description 'Extrae reportes de Compudata y los envia a la API VGV (HTTPS).' -Force | Out-Null
Get-ScheduledTask -TaskName $taskName | Get-ScheduledTaskInfo | Select-Object TaskName, NextRunTime