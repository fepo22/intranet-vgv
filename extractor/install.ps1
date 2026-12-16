param(
    [switch]$SkipNpm,
    [switch]$SkipTaskRegistration
)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$configHome = Join-Path $env:LOCALAPPDATA 'VGV\extractor'
$configPath = Join-Path $configHome 'config.json'

function Get-CompatiblePython {
    $candidates = @()
    if (Get-Command py.exe -ErrorAction SilentlyContinue) {
        foreach ($version in @('3.11', '3.12', '3.10', '3.13')) {
            $candidates += @{ Exe = 'py.exe'; Prefix = @("-$version") }
        }
    }
    if (Get-Command python.exe -ErrorAction SilentlyContinue) {
        $candidates += @{ Exe = 'python.exe'; Prefix = @() }
    }
    foreach ($candidate in $candidates) {
        $probeArgs = @($candidate.Prefix) + @('-c', 'import sys; sys.stdout.write(str(sys.version_info[0])+chr(46)+str(sys.version_info[1]))')
        $versionText = & $candidate.Exe @probeArgs 2>$null
        if ($LASTEXITCODE -eq 0 -and $versionText -match '^(\d+)\.(\d+)$') {
            $major = [int]$Matches[1]
            $minor = [int]$Matches[2]
            if ($major -eq 3 -and $minor -ge 10 -and $minor -le 13) {
                return $candidate
            }
        }
    }
    throw 'Se requiere Python entre 3.10 y 3.13. Instala Python 3.11 y vuelve a ejecutar este instalador.'
}

function Ensure-ScheduledTaskFolder {
    $service = New-Object -ComObject Schedule.Service
    $service.Connect()
    $rootFolder = $service.GetFolder('\')
    try {
        $null = $service.GetFolder('\VGV Extractor')
    } catch {
        $null = $rootFolder.CreateFolder('VGV Extractor', $null)
    }
}

function Register-ExtractorTask([string]$name, [string]$scriptPath, [datetime]$startAt, [timespan]$duration, [string[]]$days, [string]$user) {
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' `
        -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$scriptPath`"" `
        -WorkingDirectory $root
    $weekly = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $days -At $startAt
    $repeat = New-ScheduledTaskTrigger -Once -At $startAt `
        -RepetitionInterval (New-TimeSpan -Minutes $config.schedule.run_tick_minutes) `
        -RepetitionDuration $duration
    $weekly.Repetition = $repeat.Repetition
    $atLogon = New-ScheduledTaskTrigger -AtLogOn -User $user
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew `
        -ExecutionTimeLimit (New-TimeSpan -Minutes 90) `
        -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskPath '\VGV Extractor\' -TaskName $name `
        -Action $action -Trigger @($weekly, $atLogon) -Principal $principal -Settings $settings `
        -Description "Extractor VGV independiente: $name" -Force | Out-Null
}

Write-Host 'Verificando dependencias...'
$python = Get-CompatiblePython
$venvPython = Join-Path $root '.venv\Scripts\python.exe'
if (-not (Test-Path $venvPython)) {
    $createVenvArgs = @($python.Prefix) + @('-m', 'venv', (Join-Path $root '.venv'))
    & $python.Exe @createVenvArgs
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear el entorno virtual Python.' }
}
$venvVersion = & $venvPython -c 'import sys; sys.stdout.write(str(sys.version_info[0])+chr(46)+str(sys.version_info[1]))'
if ($LASTEXITCODE -ne 0 -or $venvVersion -notmatch '^3\.(10|11|12|13)$') {
    throw "El entorno virtual existente usa Python no compatible ($venvVersion)."
}
& $venvPython -m pip install --upgrade pip
if ($LASTEXITCODE -ne 0) { throw 'No se pudo actualizar pip en el entorno virtual.' }
& $venvPython -m pip install -r (Join-Path $root 'requirements.txt')
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron instalar los requisitos Python.' }

if (-not $SkipNpm) {
    if (-not (Get-Command node.exe -ErrorAction SilentlyContinue) -or -not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
        throw 'Instala Node.js 20 o superior (incluye npm) para procesar los archivos Excel .xls.'
    }
    $nodeVersion = & node.exe -p 'process.versions.node'
    if ($LASTEXITCODE -ne 0 -or [version]$nodeVersion -lt [version]'20.0') {
        throw "Se requiere Node.js 20 o superior; versión encontrada: $nodeVersion."
    }
    Push-Location $root
    try {
        & npm.cmd ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'npm ci falló al instalar el lector de archivos Excel.' }
    } finally {
        Pop-Location
    }
}

New-Item -ItemType Directory -Force -Path $configHome | Out-Null
if (-not (Test-Path $configPath)) {
    Copy-Item (Join-Path $root 'config.example.json') $configPath
    Write-Host "Se creó la configuración inicial: $configPath"
}
$env:VGV_EXTRACTOR_CONFIG = $configPath
$config = Get-Content $configPath -Raw | ConvertFrom-Json
foreach ($key in @('processing_dir', 'pending_dir', 'sent_dir', 'rejected_dir', 'superseded_dir', 'state_dir', 'logs_dir')) {
    $expanded = [Environment]::ExpandEnvironmentVariables([string]$config.paths.$key)
    New-Item -ItemType Directory -Force -Path $expanded | Out-Null
}

Write-Host 'Ejecutando autoprueba controlada (sin Compudata ni API)...'
& $venvPython (Join-Path $root 'extractor_runner.py') self-test
if ($LASTEXITCODE -ne 0) { throw 'La autoprueba controlada falló; no se registraron tareas.' }

if (-not $SkipTaskRegistration) {
    Ensure-ScheduledTaskFolder
    $reference = [TimeSpan]::ParseExact([string]$config.schedule.business_start, 'hh\:mm', $null)
    $startAt = (Get-Date).Date.Add($reference)
    $end = [TimeSpan]::ParseExact([string]$config.schedule.business_end, 'hh\:mm', $null)
    $duration = $end - $reference
    if ($duration -le [TimeSpan]::Zero) { throw 'El horario de cierre debe ser posterior al horario de inicio.' }
    $dayNames = @{ 0 = 'Monday'; 1 = 'Tuesday'; 2 = 'Wednesday'; 3 = 'Thursday'; 4 = 'Friday'; 5 = 'Saturday'; 6 = 'Sunday' }
    $days = @($config.schedule.business_days | ForEach-Object { $dayNames[[int]$_] })
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    Register-ExtractorTask 'Inventario' (Join-Path $root 'run_stock.ps1') $startAt $duration $days $user
    Register-ExtractorTask 'Notas de venta' (Join-Path $root 'run_pending_sales.ps1') $startAt $duration $days $user
    Register-ExtractorTask 'Ordenes de compra' (Join-Path $root 'run_purchase_orders.ps1') $startAt $duration $days $user

    foreach ($name in @('Inventario', 'Notas de venta', 'Ordenes de compra')) {
        $task = Get-ScheduledTask -TaskPath '\VGV Extractor\' -TaskName $name -ErrorAction Stop
        if ($task.State -eq 'Disabled' -or $task.Triggers.Count -lt 2) {
            throw "La tarea '$name' no quedó habilitada o no tiene los disparadores esperados."
        }
    }
    $oldTask = Get-ScheduledTask -TaskName 'APPTMS Inventario Compudata' -ErrorAction SilentlyContinue
    if ($oldTask) {
        Unregister-ScheduledTask -TaskName 'APPTMS Inventario Compudata' -Confirm:$false
        Write-Host 'Se retiró la tarea obsoleta APPTMS Inventario Compudata.'
    }
}

Write-Host 'Instalación completada.'
Write-Host "Configuración: $configPath"
Write-Host 'El secreto API no se configura ni se guarda aquí. Usa vgv_api_client.py set-token.'
Write-Host 'El extractor requiere sesión de Windows iniciada y escritorio desbloqueado durante cada extracción.'
