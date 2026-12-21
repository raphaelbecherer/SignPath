# Startet SignPath für das iPhone: lokaler Server + Cloudflare-Tunnel (HTTPS).
# Aufruf:  powershell -ExecutionPolicy Bypass -File .\scripts\start-iphone.ps1
# Beenden: Enter drücken (oder Fenster schließen).

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cloudflared = Join-Path $env:USERPROFILE 'bin\cloudflared.exe'
if (-not (Test-Path $cloudflared)) { $cloudflared = 'cloudflared' }
$log = Join-Path $env:TEMP 'signpath-tunnel.log'
if (Test-Path $log) { Remove-Item $log -Force }

Write-Host 'SignPath: Server starten ...'
$server = Start-Process python -ArgumentList '-I', "`"$root\scripts\serve.py`"", '--port', '8766' `
  -PassThru -WindowStyle Hidden

Write-Host 'SignPath: Tunnel starten ...'
$tunnel = Start-Process $cloudflared -ArgumentList 'tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:8766' `
  -PassThru -WindowStyle Hidden -RedirectStandardError $log

$url = $null
for ($i = 0; $i -lt 60 -and -not $url; $i++) {
  Start-Sleep -Seconds 1
  if (Test-Path $log) {
    $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1
    if ($m) { $url = $m.Matches[0].Value }
  }
}

try {
  if ($url) {
    Write-Host ''
    Write-Host "  Am iPhone in Safari öffnen:  $url" -ForegroundColor Cyan
    Write-Host '  (Die Adresse ändert sich bei jedem Start.)'
    Write-Host ''
    Set-Clipboard -Value $url
    Write-Host '  Die Adresse ist in der Zwischenablage.'
  } else {
    Write-Host "Keine Tunnel-Adresse gefunden. Log: $log" -ForegroundColor Yellow
  }
  Read-Host 'Enter zum Beenden'
} finally {
  foreach ($p in @($tunnel, $server)) { if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force } }
  Write-Host 'SignPath beendet.'
}
