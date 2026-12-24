@echo off
cd /d "%~dp0"
echo Sideout volleyball - leave this window open while scoring.
powershell -NoProfile -Command "Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notmatch '^(127|169\.254)\.' } | ForEach-Object { 'Phone URL  http://' + $_.IPAddress + ':8787/' }"
python server.py
pause
