param([string]$QueryFile = 'scripts/inspeccionar-ov.sql')
$ErrorActionPreference = 'Stop'
$projectDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$configPath = Join-Path $projectDir '.env'
if (!(Test-Path -LiteralPath $configPath)) { throw 'Falta SistemaReportes/.env.' }
$config = @{}
foreach ($line in [System.IO.File]::ReadAllLines($configPath)) {
  if ($line -match '^([A-Z0-9_]+)=(.*)$') {
    $value = $Matches[2]
    if ($value.StartsWith('"') -and $value.EndsWith('"')) { $value = $value.Substring(1, $value.Length - 2) }
    $config[$Matches[1]] = $value
  }
}
$sqlFile = Join-Path $projectDir $QueryFile
if (!(Test-Path -LiteralPath $sqlFile)) { throw "No existe la consulta: $QueryFile" }
$env:SQLCMDPASSWORD = $config['YCHIDB3_SQL_PASSWORD']
try {
  & sqlcmd -S "tcp:$($config['YCHIDB3_SQL_SERVER']),$($config['YCHIDB3_SQL_PORT'])" -d $config['YCHIDB3_SQL_DATABASE'] -U $config['YCHIDB3_SQL_USER'] -C -l 8 -w 4000 -y 0 -s '|' -i $sqlFile
  if ($LASTEXITCODE -ne 0) { throw "sqlcmd terminó con código $LASTEXITCODE" }
} finally {
  Remove-Item Env:SQLCMDPASSWORD -ErrorAction SilentlyContinue
}
