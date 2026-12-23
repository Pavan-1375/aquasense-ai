$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$bridgeScript = Join-Path $repoRoot 'scripts\start-esp32-bridge.ps1'
if (-not $env:ESP32_INGEST_KEY) {
  throw 'ESP32_INGEST_KEY is not set. Set it as a Windows user environment variable before starting the bridge.'
}
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $bridgeScript -Endpoint 'https://aquasense-api-demo.onrender.com/api/ingest/http'
