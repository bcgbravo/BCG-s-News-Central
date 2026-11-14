# Creates (or with -Remove deletes) a scheduled task that collects news every 15 minutes, without a window.
param([switch]$Remove)

$TaskName = 'NewsCentral Collector'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

if ($Remove) {
    schtasks /Delete /TN $TaskName /F
    return
}

$Node = (Get-Command node -ErrorAction Stop).Source
$Vbs = Join-Path $Root 'run-hidden.vbs'
$Script = Join-Path $Root 'collector\collect.js'

$vbsText = @"
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "$Root"
sh.Run """$Node"" ""$Script""", 0, False
"@
Set-Content -Path $Vbs -Value $vbsText -Encoding ASCII

schtasks /Create /TN $TaskName /TR "wscript.exe `"$Vbs`"" /SC MINUTE /MO 15 /F
if ($LASTEXITCODE -eq 0) {
    schtasks /Run /TN $TaskName | Out-Null
    Write-Host "Scheduled '$TaskName' every 15 minutes. First run started."
}
