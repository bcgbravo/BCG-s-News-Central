# Creates (or with -Remove deletes) a scheduled task that collects news every 15 minutes, without a window.
param([switch]$Remove)

$TaskName = 'NewsCentral Collector'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

if ($Remove) {
    schtasks /Delete /TN $TaskName /F
    $OldVbs = Join-Path $Root 'run-hidden.vbs'
    if (Test-Path -LiteralPath $OldVbs) { Remove-Item -LiteralPath $OldVbs -Force }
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
    # schtasks defaults stop the task on battery; let it run on battery and catch up after sleep or shutdown.
    $Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
    Set-ScheduledTask -TaskName $TaskName -Settings $Settings | Out-Null
    schtasks /Run /TN $TaskName | Out-Null
    Write-Host "Scheduled '$TaskName' every 15 minutes. First run started."
}
