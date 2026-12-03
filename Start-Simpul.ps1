$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if (!(Test-Path .env)) { $pw=[guid]::NewGuid().ToString('N'); "POSTGRES_PASSWORD=$pw" | Set-Content .env -Encoding ascii }
$pw=(Get-Content .env | Where-Object {$_ -like 'POSTGRES_PASSWORD=*'} | Select-Object -First 1).Split('=',2)[1]
podman network exists simpul-net
if ($LASTEXITCODE -ne 0) { podman network create simpul-net; if($LASTEXITCODE){throw 'Network failed'} }
podman volume exists simpul-db-data
if ($LASTEXITCODE -ne 0) { podman volume create simpul-db-data; if($LASTEXITCODE){throw 'Volume failed'} }
podman container exists simpul-db
if ($LASTEXITCODE -ne 0) { podman run -d --name simpul-db --network simpul-net --restart unless-stopped -e "POSTGRES_PASSWORD=$pw" -e POSTGRES_USER=simpul -e POSTGRES_DB=simpul -v simpul-db-data:/var/lib/postgresql/data docker.io/library/postgres:17-alpine; if($LASTEXITCODE){throw 'DB failed'} } else { podman start simpul-db }
for($i=0;$i -lt 30;$i++){podman exec simpul-db pg_isready -U simpul -d simpul; if($LASTEXITCODE -eq 0){break}; Start-Sleep 1}
if($LASTEXITCODE){throw 'Database not ready'}
podman container exists simpul-app
if ($LASTEXITCODE -eq 0) {podman rm -f simpul-app}
podman run -d --name simpul-app --network simpul-net --restart unless-stopped -p 127.0.0.1:4290:4290 -e "DATABASE_URL=postgresql://simpul:${pw}@simpul-db:5432/simpul" localhost/simpul:0.1
if($LASTEXITCODE){throw 'App failed'}
Write-Output 'Simpul: http://127.0.0.1:4290'
