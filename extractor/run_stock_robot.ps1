# Ejecuta un unico ciclo del robot: extrae desde Compudata, valida los XLS y los envia a la API VGV por HTTPS.
# Si la API no responde, los reportes quedan en el outbox local y se reenvian en el siguiente ciclo.
# El token se lee de la credencial generica de Windows "VGV.Extractor.API" (python vgv_api_client.py set-token).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not $env:VGV_API_URL) { $env:VGV_API_URL = 'https://api.vgv.cl' }
if (-not $env:VGV_REQUEST_TIMEOUT) { $env:VGV_REQUEST_TIMEOUT = '60' }
if (-not $env:VGV_RETRY_ATTEMPTS) { $env:VGV_RETRY_ATTEMPTS = '3' }

& "$root\extractor\.venv\Scripts\python.exe" -u "$root\extractor\stock_robot.py" `
    --allow-desktop-control --sink api --compudata-exe 'Z:\CRM7_Ventas\MENU7_FE.exe'
exit $LASTEXITCODE