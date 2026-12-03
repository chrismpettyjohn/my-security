param([Parameter(Mandatory = $true)][string]$ApiUrl, [Parameter(Mandatory = $true)][string]$Token)

$ApiUrl = $ApiUrl.TrimEnd('/')

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Write-Error 'Docker Desktop is required: https://docs.docker.com/desktop/setup/install/windows-install/'; return
}
docker info 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { Write-Error "Docker isn't running. Start Docker Desktop and run this again."; return }

$alias = if ($ApiUrl -match '^http://(localhost|127\.0\.0\.1)([:/]|$)') { 'host.docker.internal' } else { '' }
$local = if ($PSScriptRoot -and (Test-Path (Join-Path $PSScriptRoot '..\src\agent.ts'))) { (Resolve-Path (Join-Path $PSScriptRoot '..')).Path } else { '' }
$Name = if ($local) { 'security-bridge-local' } else { 'security-bridge' }

Write-Host "Building $Name image..."
if ($local) {
  if (-not (Get-Command bun -ErrorAction SilentlyContinue)) { Write-Error 'bun is required to build the bridge from source'; return }
  $build = Join-Path ([System.IO.Path]::GetTempPath()) ([System.Guid]::NewGuid())
  New-Item -ItemType Directory $build | Out-Null
  bun build (Join-Path $local 'src\agent.ts') --target=bun --outfile (Join-Path $build 'agent.js') | Out-Null
  "FROM oven/bun:1-alpine`nCOPY agent.js /app/agent.js`nCMD [`"bun`", `"/app/agent.js`"]`n" | docker build --pull -q -t $Name -f - $build | Out-Null
  Remove-Item -Recurse -Force $build
} else {
  "FROM oven/bun:1-alpine`nADD --chmod=644 $ApiUrl/bridge/agent.js /app/agent.js`nCMD [`"bun`", `"/app/agent.js`"]`n" | docker build --pull --no-cache -q -t $Name - | Out-Null
}
if ($LASTEXITCODE -ne 0) { Write-Error 'docker build failed'; return }

docker rm -f $Name 2>&1 | Out-Null
docker run -d --name $Name --restart unless-stopped `
  -e "API_URL=$ApiUrl" `
  -e "BRIDGE_TOKEN=$Token" `
  -e "BRIDGE_HOSTNAME=$env:COMPUTERNAME" `
  -e "LOCALHOST_ALIAS=$alias" `
  -e "BRIDGE_AUTO_UPDATE=1" `
  $Name | Out-Null
if ($LASTEXITCODE -ne 0) { Write-Error 'docker run failed'; return }

Write-Host 'Security bridge is running.'
Write-Host "  Logs:      docker logs -f $Name"
Write-Host "  Uninstall: docker rm -f $Name"
Write-Host 'It restarts with Docker. Turn on Docker Desktop > Settings > General > Start Docker Desktop when you sign in.'
