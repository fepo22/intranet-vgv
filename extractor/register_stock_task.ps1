# Programa el robot de inventario de lunes a viernes cada 2 horas entre las 08:00 y las 18:00.
$ErrorActionPreference = 'Stop'
$taskName = 'APPTMS Inventario Compudata'
$script = Join-Path $PSScriptRoot 'run_stock_robot.ps1'
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
    -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Minimized -File `"$script`"" `
    -WorkingDirectory (Split-Path -Parent $PSScriptRoot)
$days = 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'
$triggers = foreach ($hour in 8, 10, 12, 14, 16, 18) {
    New-ScheduledTaskTrigger -Weekly -DaysOfWeek $days -At ([datetime]::Today.AddHours($hour))
}
# El robot controla el escritorio: solo corre con la sesion del usuario iniciada.
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 45) `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $triggers -Principal $principal `
    -Settings $settings -Description 'Genera, exporta e importa a XAMPP el inventario de Compudata.' -Force | Out-Null
Get-ScheduledTask -TaskName $taskName | Get-ScheduledTaskInfo | Select-Object TaskName, NextRunTime
