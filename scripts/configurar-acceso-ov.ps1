# Ejecutar desde PowerShell: .\scripts\configurar-acceso-ov.ps1
# Solicita la clave en esta computadora y crea un .env local excluido de Git.
$ErrorActionPreference = 'Stop'
$projectDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$envPath = Join-Path $projectDir '.env'

if (Test-Path -LiteralPath $envPath) {
  throw 'Ya existe un .env en SistemaReportes. No se modificó para proteger su configuración.'
}

$server = Read-Host 'Servidor SQL [192.168.1.140]'
if ([string]::IsNullOrWhiteSpace($server)) { $server = '192.168.1.140' }
$database = Read-Host 'Base de datos [YCHIDB3]'
if ([string]::IsNullOrWhiteSpace($database)) { $database = 'YCHIDB3' }
$user = Read-Host 'Usuario SQL de solo lectura'
if ([string]::IsNullOrWhiteSpace($user)) { throw 'Se necesita un usuario SQL.' }
$securePassword = Read-Host 'Contraseña SQL (no se muestra)' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
  $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  if ([string]::IsNullOrEmpty($password)) { throw 'Se necesita una contraseña SQL.' }
  if ($password.Contains('"') -or $password.Contains("`r") -or $password.Contains("`n")) {
    throw 'La contraseña contiene comillas dobles o saltos de línea; configura .env manualmente.'
  }
  if ($server -match '[\r\n]' -or $database -match '[\r\n]' -or $user -match '[\r\n]') {
    throw 'Los datos de conexión no pueden contener saltos de línea.'
  }
  $content = @(
    "YCHIDB3_SQL_SERVER=$server"
    'YCHIDB3_SQL_PORT=1433'
    "YCHIDB3_SQL_DATABASE=$database"
    "YCHIDB3_SQL_USER=$user"
    "YCHIDB3_SQL_PASSWORD=`"$password`""
    'YCHIDB3_SQL_ENCRYPT=false'
    'YCHIDB3_SQL_TRUST_SERVER_CERTIFICATE=true'
  ) -join "`n"
  [System.IO.File]::WriteAllText($envPath, $content + "`n", [System.Text.UTF8Encoding]::new($false))
  Write-Host 'Conexión guardada en SistemaReportes/.env (excluido de Git). No compartas este archivo.'
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  $password = $null
}
