$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$envFile = Join-Path $root '.env.phase8'
if (-not (Test-Path $envFile)) { throw '.env.phase8 not found.' }
Write-Warning 'This removes Phase 8 containers and volumes, including local MongoDB, MinIO and ClamAV data.'
$confirm = Read-Host 'Type DELETE-PHASE8-LOCAL-DATA to continue'
if ($confirm -ne 'DELETE-PHASE8-LOCAL-DATA') { Write-Host 'Cancelled.'; exit 1 }
docker compose --env-file $envFile -f (Join-Path $root 'docker-compose.phase8.yml') down -v
