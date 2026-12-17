param([ValidateSet('start','stop')][string]$Action='start')
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$root=(Get-Location).Path
$backend=Join-Path $root 'backend'
$frontend=Join-Path $root 'frontend'
$state=Join-Path $root '.local/demo.json'
if ($Action -eq 'stop') {
    if (Test-Path -LiteralPath $state) {
        $entries=Get-Content -Raw -LiteralPath $state | ConvertFrom-Json
        foreach ($entry in $entries) {
            $process=Get-Process -Id $entry.id -ErrorAction SilentlyContinue
            if ($process -and $process.ProcessName -eq 'node' -and $process.StartTime.ToUniversalTime().Ticks.ToString() -eq $entry.ticks) {
                if ($entry.name -eq 'database') {
                    $control=Join-Path $backend 'node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe'
                    if (Test-Path -LiteralPath $control) {
                        & $control -D "$backend/.local/db" stop -m fast
                        continue
                    }
                }
                Stop-Process -Id $entry.id
            }
        }
        Remove-Item -LiteralPath $state
    }
    return
}
if (Test-Path -LiteralPath $state) {throw 'Stop the previous demo before starting it again.'}
if (!(Test-Path 'frontend/.next/BUILD_ID') -or !(Test-Path 'backend/dist/server/api.js')) {throw 'Run npm run build first.'}
node --env-file=backend/.env -e "if(process.env.MAIL_MODE!=='local'||process.env.STORAGE!=='local'||(process.env.AI_PROVIDER||'off')!=='off'||process.env.BEDROCK_MODEL||new URL(process.env.DATABASE_URL).host!=='127.0.0.1:55439')process.exit(1)"
if ($LASTEXITCODE) {throw 'Local synthetic configuration required.'}
$entries=@()
if (!(Test-Path -LiteralPath 'backend/.local/db/PG_VERSION')) {throw 'Initialize the database and run migrations first.'}
New-Item -ItemType Directory -Path '.local' -Force | Out-Null
$postgresRunning=$false
if (Test-Path -LiteralPath 'backend/.local/db/postmaster.pid') {
    $serverId=Get-Content -LiteralPath 'backend/.local/db/postmaster.pid' -TotalCount 1
    $postgresRunning=(Get-Process -Id $serverId -ErrorAction SilentlyContinue).ProcessName -eq 'postgres'
}
if (!$postgresRunning) {
    $process=Start-Process -FilePath node -WorkingDirectory $backend -WindowStyle Hidden -ArgumentList 'scripts/database.mjs' -RedirectStandardOutput '.local/db.log' -RedirectStandardError '.local/db-err.log' -PassThru
    $entries+=@{id=$process.Id;name='database';ticks=$process.StartTime.ToUniversalTime().Ticks.ToString()}
    for ($j=0;$j -lt 60;$j++){
        Start-Sleep -Milliseconds 500
        if ($process.HasExited) {throw 'Database startup failed. Check .local/db-err.log.'}
        if (Select-String -Path '.local/db.log' -Pattern 'Local PostgreSQL ready' -Quiet) {break}
    }
}
foreach ($name in 'api','listener','worker','web') {
    $cwd=if($name -eq 'web'){$frontend}else{$backend}
    $arguments=if($name -eq 'web'){'node_modules/next/dist/bin/next start -H 127.0.0.1'}else{"dist/server/$name.js"}
    $process=Start-Process -FilePath node -WorkingDirectory $cwd -WindowStyle Hidden -ArgumentList $arguments -RedirectStandardOutput ".local/$name.log" -RedirectStandardError ".local/$name-err.log" -PassThru
    $entries+=@{id=$process.Id;name=$name;ticks=$process.StartTime.ToUniversalTime().Ticks.ToString()}
    $entries | ConvertTo-Json | Set-Content -LiteralPath $state
}
Write-Output 'Demo starting on http://127.0.0.1:3000. Use the credentials in backend/.env.'
