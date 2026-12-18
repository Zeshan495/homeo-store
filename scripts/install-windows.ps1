# HomeoStore installer for Windows (x64)
# Usage (PowerShell):  irm https://raw.githubusercontent.com/Zeshan495/homeo-store/main/scripts/install-windows.ps1 | iex
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # makes Invoke-WebRequest much faster

$Repo = 'Zeshan495/homeo-store'
$File = 'HomeoStore-Setup-x64.exe'
$Out  = Join-Path $env:TEMP $File

Write-Host "> Downloading $File ..."
$useGh = $false
if (Get-Command gh -ErrorAction SilentlyContinue) { gh auth status *> $null; $useGh = ($LASTEXITCODE -eq 0) }
if ($useGh) {
    gh release download --repo $Repo --pattern $File --dir $env:TEMP --clobber   # works for private repos too
} else {
    Invoke-WebRequest "https://github.com/$Repo/releases/latest/download/$File" -OutFile $Out
}
Unblock-File $Out

Write-Host "> Installing (silent) ..."
Get-Process HomeoStore -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Process -FilePath $Out -ArgumentList '/S' -Wait
Remove-Item $Out -Force

Write-Host "Done: HomeoStore is installed (Start menu + desktop shortcut). Your data is kept between updates."
$exe = Join-Path $env:LOCALAPPDATA 'Programs\HomeoStore\HomeoStore.exe'
if (Test-Path $exe) { Start-Process $exe }
