# Ejecuta un unico ciclo del robot de inventario contra la base staging local de XAMPP.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$env:STAGING_DB_HOST = '127.0.0.1'
$env:STAGING_DB_PORT = '3306'
$env:STAGING_DB_NAME = 'compudata_staging_local'
$env:STAGING_DB_USER = 'root'
Remove-Item Env:STAGING_DB_PASSWORD -ErrorAction SilentlyContinue

& "$root\extractor\.venv\Scripts\python.exe" -u "$root\extractor\stock_robot.py" `
    --allow-desktop-control --compudata-exe 'Z:\CRM7_Ventas\MENU7_FE.exe'
exit $LASTEXITCODE
