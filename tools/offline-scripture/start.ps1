$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$workRoot = 'C:\Users\samvi\Documents\Codex\2026-10-20\i-have-a-project-i-worked-2'
$python = Join-Path $workRoot 'scripture-venv\Scripts\python.exe'
$model = Join-Path $workRoot 'scripture-model\vosk-model-small-en-us-0.15'
if (!(Test-Path -LiteralPath $python) -or !(Test-Path -LiteralPath $model)) { throw 'The offline speech model or Python environment is missing. Reinstall the prototype dependencies before starting.' }
Write-Host 'Open http://127.0.0.1:18734/ in a browser after the service starts.'
Write-Host 'Press Ctrl+C to stop the service.'
& node (Join-Path $PSScriptRoot 'server.mjs') $python $model
