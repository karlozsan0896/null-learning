[CmdletBinding()]
param(
  [string]$InstallDir = (Join-Path $env:USERPROFILE 'Documents\NULL\cli'),
  [string]$Workspace = (Join-Path $env:USERPROFILE 'Documents\NULL\null-progress'),
  [string]$Source,
  [switch]$Publish,
  [switch]$Check,
  [switch]$Rollback
)
$ErrorActionPreference = 'Stop'
if ($Publish) {
  if (-not $Source) { $Source = Split-Path $PSScriptRoot -Parent }
  $publisher = Join-Path $Source 'scripts\publish.mjs'
  if (-not (Test-Path -LiteralPath $publisher -PathType Leaf)) { throw 'NULL publisher not found. Set -Source to the complete source project.' }
  Push-Location -LiteralPath $Source
  try { $publishArgs = @($publisher, '--install', $InstallDir, '--workspace', $Workspace); if ($Rollback) { $publishArgs += '--rollback-release' }; & node @publishArgs; if ($LASTEXITCODE -ne 0) { throw 'NULL publication failed; inspect the reported stage. Backups are retained.' } }
  finally { Pop-Location }
} else {
  $updater = Join-Path $PSScriptRoot 'update-cli.mjs'
  $updateArgs = @($updater, '--install', $InstallDir, '--workspace', $Workspace)
  if ($Check) { $updateArgs += '--check' }
  if ($Rollback) { $updateArgs += '--rollback' }
  & node @updateArgs
  if ($LASTEXITCODE -ne 0) { throw 'NULL update failed. Existing data and backup have been retained.' }
}
