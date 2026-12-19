@echo off
REM Windows: double-click to start the Royal Doors website on this computer.
cd /d "%~dp0"
echo Starting the Royal Doors Australia website...
echo Keep this window open while you use it. Close it to stop.
where py >nul 2>nul && (py rda.py --open) || (python rda.py --open)
pause
