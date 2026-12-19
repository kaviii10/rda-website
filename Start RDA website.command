#!/bin/bash
# Mac: double-click to start the Royal Doors website on this computer.
cd "$(dirname "$0")"
echo "Starting the Royal Doors Australia website..."
echo "Keep this window open while you use it. Close it to stop."
python3 rda.py --open
