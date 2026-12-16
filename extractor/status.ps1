$ErrorActionPreference = 'Stop'
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
$tasks = Get-ScheduledTask -TaskPath '\VGV Extractor\' -ErrorAction SilentlyContinue
if ($tasks) {
    Write-Host 'Tareas programadas de Windows:'
    $tasks | ForEach-Object {
        $info = $_ | Get-ScheduledTaskInfo
        [pscustomobject]@{
            Task = $_.TaskName
            State = $_.State
            LastRunTime = $info.LastRunTime
            LastTaskResult = $info.LastTaskResult
            NextRunTime = $info.NextRunTime
        }
    } | Format-Table -AutoSize
} else {
    Write-Warning 'No se encontraron tareas instaladas. Ejecuta install.ps1.'
}
& $python (Join-Path $PSScriptRoot 'extractor_runner.py') status
exit $LASTEXITCODE
