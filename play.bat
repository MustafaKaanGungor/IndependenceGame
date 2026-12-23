@echo off
title Independence Game
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get it from https://nodejs.org and run this again.
  pause
  exit /b 1
)

if not exist node_modules (
  echo First run: installing packages...
  call npm install
  if errorlevel 1 (
    echo Installing packages failed.
    pause
    exit /b 1
  )
)

echo Starting the game. It opens in your browser.
echo Keep this window open while playing; close it to stop the game.
call npm run dev -- --open
if errorlevel 1 pause
