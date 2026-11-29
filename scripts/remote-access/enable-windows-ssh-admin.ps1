# Self-elevating setup for DESKTOP-05FH7VP.
# Run from any PowerShell prompt; accept the UAC prompt.
$ErrorActionPreference = 'Stop'

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  $scriptPath = $MyInvocation.MyCommand.Path
  if (-not $scriptPath -or -not (Test-Path -LiteralPath $scriptPath)) {
    throw 'Cannot resolve the current script path for elevation.'
  }
  Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList @(
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    ('"{0}"' -f $scriptPath)
  )
  Write-Output 'ELEVATION_REQUESTED'
  exit 0
}

$publicKey = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOUZWBDofesSgjyf/eqHvEUGORcOZiHpaAhscBvWA9D/ windows-desktop-tailscale'

$capability = Get-WindowsCapability -Online -Name 'OpenSSH.Server~~~~0.0.1.0'
if ($capability.State -ne 'Installed') {
  Add-WindowsCapability -Online -Name 'OpenSSH.Server~~~~0.0.1.0'
}

Set-Service -Name sshd -StartupType Automatic
Start-Service -Name sshd

$sshDir = 'C:\ProgramData\ssh'
$keyPath = Join-Path $sshDir 'administrators_authorized_keys'
New-Item -ItemType Directory -Force -Path $sshDir | Out-Null

$lines = @()
if (Test-Path -LiteralPath $keyPath) {
  $lines = Get-Content -LiteralPath $keyPath
}
if ($lines -notcontains $publicKey) {
  $lines += $publicKey
  Set-Content -LiteralPath $keyPath -Value $lines -Encoding ascii
}

icacls.exe $keyPath /inheritance:r /grant 'Administrators:F' /grant 'SYSTEM:F'

$rule = Get-NetFirewallRule -Name 'sshd' -ErrorAction SilentlyContinue
if (-not $rule) {
  New-NetFirewallRule -Name 'sshd' -DisplayName 'OpenSSH Server (sshd)' -Enabled True -Direction Inbound -Protocol TCP -Action Allow -LocalPort 22 | Out-Null
} else {
  Enable-NetFirewallRule -Name 'sshd'
}

Write-Output 'WINDOWS_SSH_SETUP_OK'
Get-Service -Name sshd | Select-Object Name, Status, StartType
Get-NetTCPConnection -LocalPort 22 -State Listen -ErrorAction SilentlyContinue | Select-Object LocalAddress, LocalPort, State
