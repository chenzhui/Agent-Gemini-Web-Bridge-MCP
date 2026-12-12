[CmdletBinding()]
param([switch]$UpgradeBridge,[switch]$SkipCloudflared)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if ($env:GEMINI_BRIDGE_INSTALL_DIR -or $env:GEMINI_BRIDGE_STATE_DIR) {throw 'Custom Bridge paths require manual setup.'}
if ((Test-Path "$env:LOCALAPPDATA\GeminiBridge") -and !$UpgradeBridge) {
    throw 'Existing Gemini Bridge detected. Review README, exit the app, back up state, then explicitly pass -UpgradeBridge.'
}
node ./build.mjs
if ($LASTEXITCODE) {throw 'Extension build failed'}
& ./upstream/scripts/bootstrap.ps1 -SourceDir (Resolve-Path ./upstream).Path -SkipCloudflared:$SkipCloudflared
if (!(Test-Path "$env:LOCALAPPDATA\GeminiBridge\install\venv\Lib\site-packages\gemini_bridge\relay.py")) { throw 'Relay module missing. Check installation.' }
Write-Host 'Load the generated Chromium extension and configure your client as described in README.md.'
