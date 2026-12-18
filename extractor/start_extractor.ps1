$ErrorActionPreference = 'Stop'
$scripts = @{
    '1' = @{ Name = 'Inventario'; Path = Join-Path $PSScriptRoot 'run_stock.ps1' }
    '2' = @{ Name = 'Notas de venta'; Path = Join-Path $PSScriptRoot 'run_pending_sales.ps1' }
    '3' = @{ Name = 'Ordenes de compra'; Path = Join-Path $PSScriptRoot 'run_purchase_orders.ps1' }
}
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
while ($true) {
    Write-Host "`nExtractor local Compudata - VGV"
    Write-Host '1. Ejecutar inventario ahora'
    Write-Host '2. Ejecutar notas de venta ahora'
    Write-Host '3. Ejecutar ordenes de compra ahora'
    Write-Host '7. Ejecutar los tres reportes ahora'
    Write-Host '4. Consultar estado'
    Write-Host '5. Consultar historial'
    Write-Host '6. Reintentar reportes pendientes'
    Write-Host '0. Salir'
    $choice = Read-Host 'Selecciona una opcion'
    if ($choice -eq '0') { break }
    if ($choice -eq '7') {
        & $python (Join-Path $PSScriptRoot 'extractor_runner.py') run --type stock --force
        & $python (Join-Path $PSScriptRoot 'extractor_runner.py') run --type notas-venta --force
        & $python (Join-Path $PSScriptRoot 'extractor_runner.py') run --type ordenes-compra --force
        & $python (Join-Path $PSScriptRoot 'extractor_runner.py') flush
    } elseif ($scripts.ContainsKey($choice)) {
        $scriptPath = $scripts[$choice].Path
        & $scriptPath -Force
    } elseif ($choice -eq '4') {
        & $python (Join-Path $PSScriptRoot 'extractor_runner.py') status
    } elseif ($choice -eq '5') {
        & $python (Join-Path $PSScriptRoot 'extractor_runner.py') history
    } elseif ($choice -eq '6') {
        & $python (Join-Path $PSScriptRoot 'extractor_runner.py') flush
    } else {
        Write-Warning 'Opcion no valida.'
    }
    if ($LASTEXITCODE -ne 0) { Write-Warning "El comando termino con codigo $LASTEXITCODE." }
    Read-Host 'Presiona Enter para continuar' | Out-Null
}
