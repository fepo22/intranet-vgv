$ErrorActionPreference = 'Stop'
$taskPath = '\VGV Extractor\'
foreach ($name in @('Inventario', 'Notas de venta', 'Ordenes de compra')) {
    $task = Get-ScheduledTask -TaskPath $taskPath -TaskName $name -ErrorAction SilentlyContinue
    if ($task) {
        Unregister-ScheduledTask -TaskPath $taskPath -TaskName $name -Confirm:$false
        Write-Host "Tarea eliminada: $name"
    }
}
$oldTask = Get-ScheduledTask -TaskName 'APPTMS Inventario Compudata' -ErrorAction SilentlyContinue
if ($oldTask) {
    Unregister-ScheduledTask -TaskName 'APPTMS Inventario Compudata' -Confirm:$false
    Write-Host 'Tarea obsoleta eliminada: APPTMS Inventario Compudata'
}
Write-Host 'Se conservaron configuración, reportes pendientes, historial, logs y entorno virtual.'
