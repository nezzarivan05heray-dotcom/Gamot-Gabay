# Registers a Windows Task Scheduler job that backs up Gamot Gabay every day at 02:00.
# Run once from an elevated PowerShell:  powershell -ExecutionPolicy Bypass -File scripts\register-backup-task.ps1
# (The API server also runs the same backup on a node-cron schedule while it is running.)
$serverDir = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node).Source
$action = New-ScheduledTaskAction -Execute $node -Argument "scripts\backup.js" -WorkingDirectory $serverDir
$trigger = New-ScheduledTaskTrigger -Daily -At 2:00am
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable:$false
Register-ScheduledTask -TaskName "GamotGabay-DailyBackup" -Action $action -Trigger $trigger -Settings $settings -Description "Daily MongoDB backup for Gamot Gabay" -Force
Write-Host "Scheduled task 'GamotGabay-DailyBackup' registered (daily 02:00)."
