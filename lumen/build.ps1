param([string]$Prefix, [string]$Out, [switch]$Offline)
$ErrorActionPreference = 'Stop'
$release = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).lumen
if (-not $Prefix) { $Prefix = Join-Path $PSScriptRoot ('.build/' + $release.dsh) }
if (-not $Out) { $Out = Join-Path $PSScriptRoot ('runtime-' + $release.dsh) }
if (Test-Path -LiteralPath $Out) { throw 'Output exists. Use -Out to build a separate copy.' }
$dsh = Join-Path $Prefix 'node_modules/@deepseek-ai/dsh'
$node = Join-Path $Prefix 'node_modules/node-win-x64/bin/node.exe'
$license = Join-Path $Prefix 'node_modules/node-win-x64/LICENSE'
if (-not $Offline) {
    if (Test-Path -LiteralPath $Prefix) { throw 'Build prefix exists. Use -Offline to reuse it or supply a fresh -Prefix.' }
    New-Item -ItemType Directory -Path $Prefix -Force | Out-Null
    & npm.cmd install --global --prefix $Prefix --ignore-scripts --no-fund --no-audit --registry=https://registry.npmjs.org/ "@deepseek-ai/dsh@$($release.dsh)" "node-win-x64@$($release.node)"
    if ($LASTEXITCODE -ne 0) { throw 'DSH staging failed' }
    Invoke-WebRequest -UseBasicParsing -Uri "https://raw.githubusercontent.com/nodejs/node/v$($release.node)/LICENSE" -OutFile $license
}
if ((& $node -v) -ne ('v' + $release.node)) { throw 'Unexpected Node version' }
& $node (Join-Path $PSScriptRoot 'scripts/pack.mjs') --from $dsh --out $Out
if ($LASTEXITCODE -ne 0) { throw 'Lumen packaging failed' }
& (Join-Path $Out 'node.exe') --no-global-search-paths (Join-Path $PSScriptRoot 'scripts/verify.mjs') $Out
if ($LASTEXITCODE -ne 0) { throw 'Lumen verification failed' }
