# FxckMcp One-Line Windows Installer
# Usage: irm https://raw.githubusercontent.com/zackruce/fxckmcp/main/install.ps1 | iex
$ErrorActionPreference = 'Stop'

Write-Host "Installing FxckMcp..." -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js 18+ is required. Download it from https://nodejs.org/"
  exit 1
}

$installDir = Join-Path $env:USERPROFILE '.fxckmcp-app'
if (Test-Path (Join-Path $installDir '.git')) {
  Write-Host "Updating existing install in $installDir..."
  git -C $installDir pull --ff-only
} else {
  if (Test-Path $installDir) { Remove-Item $installDir -Recurse -Force }
  git clone --depth 1 https://github.com/zackruce/fxckmcp.git $installDir
}

Write-Host "`nFxckMcp installed to: $installDir" -ForegroundColor Green
Write-Host "Next steps:"
Write-Host "  1. Run diagnostics:   node `"$installDir\fxckmcp.js`" doctor"
Write-Host "  2. Launch FxckMcp:    node `"$installDir\fxckmcp.js`" . --funnel"
Write-Host "  3. Enable 24x7 boot:  node `"$installDir\fxckmcp.js`" install-autostart . --funnel"
