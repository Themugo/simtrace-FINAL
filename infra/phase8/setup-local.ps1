$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$envFile = Join-Path $root '.env.phase8'
if (-not (Test-Path $envFile)) {
  $template = Get-Content (Join-Path $root '.env.phase8.example') -Raw
  function New-Secret { $bytes = New-Object byte[] 32; $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }; ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant() }
  $template = $template.Replace('REPLACE_WITH_LONG_RANDOM_ROOT_PASSWORD', (New-Secret))
  $template = $template.Replace('REPLACE_WITH_LONG_RANDOM_MONGO_APP_PASSWORD', (New-Secret))
  $template = $template.Replace('REPLACE_WITH_LONG_RANDOM_MINIO_ROOT_PASSWORD', (New-Secret))
  $template = $template.Replace('REPLACE_WITH_LONG_RANDOM_MINIO_APP_PASSWORD', (New-Secret))
  Set-Content -Path $envFile -Value $template -Encoding Ascii -NoNewline
  Write-Host 'Created .env.phase8 with locally generated development credentials.'
} else {
  Write-Host 'Using existing .env.phase8; credentials were not changed.'
}
docker compose --env-file $envFile -f (Join-Path $root 'docker-compose.phase8.yml') up -d --wait
if ($LASTEXITCODE -ne 0) { throw 'Phase 8 infrastructure did not become healthy. Inspect docker compose logs.' }
Write-Host 'Phase 8 local infrastructure started. See docs/audit/PHASE-8-OPERATIONS.md for application connection and certification commands.'
