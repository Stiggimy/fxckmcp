# FxckMcp One-Line Windows Installer
# Usage: irm https://raw.githubusercontent.com/zackruce/fxckmcp/main/install.ps1 | iex
$ErrorActionPreference = 'Stop'

Write-Host "Installing FxckMcp..." -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js 18+ is required. Download it from https://nodejs.org/"
  exit 1
}

$nodeMajor = [int](& node -p "process.versions.node.split('.')[0]")
if ($LASTEXITCODE -ne 0 -or $nodeMajor -lt 18) {
  Write-Error "Node.js 18+ is required. Download it from https://nodejs.org/"
  exit 1
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  Write-Error "git is required. Download it from https://git-scm.com/ and re-run this script."
  exit 1
}

$installDir = if ($env:FXCKMCP_INSTALL_DIR) { $env:FXCKMCP_INSTALL_DIR } else { Join-Path $env:USERPROFILE '.fxckmcp-app' }
if (Test-Path (Join-Path $installDir '.git')) {
  Write-Host "Updating existing install in $installDir..."
  & git -C $installDir pull --ff-only
  if ($LASTEXITCODE -ne 0) {
    Write-Error "git pull failed with exit code $LASTEXITCODE"
    exit $LASTEXITCODE
  }
} elseif ((Test-Path $installDir) -and (@(Get-ChildItem -Force -Path $installDir).Count -gt 0)) {
  Write-Error "Target directory '$installDir' already exists and is not a git repository. Move or remove it, or set FXCKMCP_INSTALL_DIR to an empty path."
  exit 1
} else {
  & git clone --depth 1 https://github.com/zackruce/fxckmcp.git $installDir
  if ($LASTEXITCODE -ne 0) {
    Write-Error "git clone failed with exit code $LASTEXITCODE"
    exit $LASTEXITCODE
  }
}

$cargoToml = Join-Path $installDir 'rust-core\Cargo.toml'
if ((Get-Command cargo -ErrorAction SilentlyContinue) -and (Test-Path $cargoToml)) {
  Write-Host "Building optional zero-crate Rust acceleration core..." -ForegroundColor Cyan
  & cargo build --release --manifest-path $cargoToml
  if ($LASTEXITCODE -eq 0) {
    Write-Host "Rust acceleration core built." -ForegroundColor Green
  } else {
    Write-Host "Note: Rust core build skipped; FxckMcp will run with its pure Node.js engine." -ForegroundColor Yellow
  }
} else {
  Write-Host "Note: cargo not found — FxckMcp will run with its pure Node.js engine (install Rust anytime to enable Rust acceleration)." -ForegroundColor Yellow
}

Write-Host "`nFxckMcp installed to: $installDir" -ForegroundColor Green
Write-Host "Next steps:"
Write-Host "  1. Run diagnostics:   node `"$installDir\fxckmcp.js`" doctor"
Write-Host "  2. Launch FxckMcp:    node `"$installDir\fxckmcp.js`" . --funnel"
Write-Host "  3. Enable 24x7 boot:  node `"$installDir\fxckmcp.js`" install-autostart . --funnel"
