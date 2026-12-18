$ErrorActionPreference = 'Stop'
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
$runner = Join-Path $PSScriptRoot 'extractor_runner.py'

Write-Host 'Ejecutando los tres reportes de Compudata: stock, notas de venta y ordenes de compra.'

& $python $runner run --type stock --force
& $python $runner run --type notas-venta --force
& $python $runner run --type ordenes-compra --force
& $python $runner flush

exit $LASTEXITCODE
