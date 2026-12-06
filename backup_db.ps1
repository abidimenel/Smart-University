# Backup PostgreSQL database (local or Docker)
param(
    [string]$OutDir = ".\backups",
    [int]$Port = 5433
)

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd_HHmmss"
$file = Join-Path $OutDir "timetable_$stamp.sql"

pg_dump -h localhost -p $Port -U postgres -d timetable -f $file
if ($LASTEXITCODE -eq 0) {
    Write-Host "Backup OK : $file"
} else {
    Write-Error "Echec du backup PostgreSQL (code $LASTEXITCODE)"
}
