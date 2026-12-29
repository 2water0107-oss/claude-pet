param([Parameter(Mandatory=$true)][string]$Version)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
$name = "electron-v$Version-win32-$arch.zip"
$urls = @(
  "https://github.com/electron/electron/releases/download/v$Version/$name",
  "https://npmmirror.com/mirrors/electron/v$Version/$name"
)
$root = Join-Path $PSScriptRoot 'node_modules\electron'
$dist = Join-Path $root 'dist'
$zip  = Join-Path $env:TEMP $name
$ok = $false
foreach ($u in $urls) {
  try {
    Write-Host "Downloading: $u"
    Invoke-WebRequest -Uri $u -OutFile $zip -UseBasicParsing
    $ok = $true
    break
  } catch {
    Write-Host "Failed: $($_.Exception.Message)"
  }
}
if (-not $ok) { exit 1 }
if (Test-Path $dist) { Remove-Item -Recurse -Force $dist }
New-Item -ItemType Directory -Path $dist | Out-Null
Expand-Archive -Path $zip -DestinationPath $dist -Force
if (-not (Test-Path (Join-Path $dist 'electron.exe'))) { Write-Host 'electron.exe not found after extract'; exit 1 }
[IO.File]::WriteAllText((Join-Path $root 'path.txt'), 'electron.exe')
Remove-Item -Force $zip -ErrorAction SilentlyContinue
Write-Host 'Electron installed.'
