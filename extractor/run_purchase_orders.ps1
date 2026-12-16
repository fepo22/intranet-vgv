param([switch]$Force)
$ErrorActionPreference = 'Stop'
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
$cliArgs = @((Join-Path $PSScriptRoot 'extractor_runner.py'), 'run', '--type', 'ordenes-compra')
if ($Force) { $cliArgs += '--force' }
& $python @cliArgs
exit $LASTEXITCODE
