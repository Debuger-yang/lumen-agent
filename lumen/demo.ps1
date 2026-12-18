param([Parameter(Position=0,ValueFromRemainingArguments=$true)][string[]]$Tasks,
      [Parameter()][ValidateNotNullOrEmpty()][string]$ResumeSession)
$ErrorActionPreference = 'Stop'
$priorHome = $env:DSH_HOME
$priorResume = $env:LUMEN_RESUME
try {
    if ($ResumeSession) { $env:LUMEN_RESUME = $ResumeSession }
    $env:DSH_HOME = Join-Path $PSScriptRoot 'home'
    $release = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).lumen
    $runtime = if ($env:LUMEN_RUNTIME) { $env:LUMEN_RUNTIME } else { Join-Path $PSScriptRoot ("runtime-" + $release.dsh) }
    $shared = Join-Path $PSScriptRoot 'runtime.local'
    if (-not $env:LUMEN_RUNTIME -and -not (Test-Path -LiteralPath $runtime) -and (Test-Path -LiteralPath $shared -PathType Leaf)) {
        $runtime = (Get-Content -LiteralPath $shared -Raw -Encoding UTF8).Trim()
        if (-not [IO.Path]::IsPathRooted($runtime)) { throw 'runtime.local must contain an absolute path' }
    }
    $entry = Join-Path $runtime 'cli/lib/bin.js'
    $node = Join-Path $runtime 'node.exe'
    if (-not (Test-Path -LiteralPath $entry -PathType Leaf) -or
        -not (Test-Path -LiteralPath $node -PathType Leaf) -or
        -not (Test-Path -LiteralPath (Join-Path $runtime 'inventory.json'))) {
        throw 'Runtime missing. From the Lumen directory run .\build.ps1 first.'
    }
    $inventory = Get-Content -LiteralPath (Join-Path $runtime 'inventory.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($inventory.version -ne $release.dsh -or $inventory.node -ne $release.node) { throw 'Runtime and Lumen profile versions differ.' }
    & $node --no-global-search-paths $entry --profile lumen @Tasks
    if ($LASTEXITCODE -ne 0) { throw "DSH exited with code $LASTEXITCODE" }
} finally {
    $env:DSH_HOME = $priorHome
    $env:LUMEN_RESUME = $priorResume
}
