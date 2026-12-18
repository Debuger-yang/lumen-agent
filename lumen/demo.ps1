param([Parameter(Position=0,ValueFromRemainingArguments=$true)][string[]]$Tasks)
$ErrorActionPreference = 'Stop'
$priorHome = $env:DSH_HOME
try {
    $env:DSH_HOME = Join-Path $PSScriptRoot 'home'
    $runtime = if ($env:LUMEN_RUNTIME) { $env:LUMEN_RUNTIME } else { Join-Path $PSScriptRoot 'runtime' }
    $shared = Join-Path $PSScriptRoot 'runtime.local'
    if (-not $env:LUMEN_RUNTIME -and -not (Test-Path -LiteralPath $runtime) -and (Test-Path -LiteralPath $shared -PathType Leaf)) {
        $runtime = (Get-Content -LiteralPath $shared -Raw -Encoding UTF8).Trim()
        if (-not [IO.Path]::IsPathRooted($runtime)) { throw 'runtime.local must contain an absolute path' }
    }
    $entry = Join-Path $runtime 'cli/lib/bin.js'
    if (-not (Test-Path -LiteralPath $entry -PathType Leaf) -or
        -not (Test-Path -LiteralPath (Join-Path $runtime 'inventory.json'))) {
        throw 'Runtime missing. From the Lumen directory run node scripts/pack.mjs first.'
    }
    & node --no-global-search-paths $entry --profile lumen @Tasks
    if ($LASTEXITCODE -ne 0) { throw "DSH exited with code $LASTEXITCODE" }
} finally {
    $env:DSH_HOME = $priorHome
}
