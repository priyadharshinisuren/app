@echo off
title ShopOn Web
cd /d "%~dp0"
echo ============================================
echo   ShopOn - starting web app
echo ============================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is not installed or not on PATH.
  echo Please install Node.js 20 or newer from https://nodejs.org
  echo then double-click this file again.
  echo.
  pause
  exit /b 1
)
for /f "tokens=*" %%v in ('node --version') do echo Node version: %%v
echo.
if not exist node_modules (
  echo First run: installing packages. This can take a few minutes...
  echo.
  call npm install
  if errorlevel 1 (
    echo.
    echo ERROR: npm install failed. See the messages above.
    echo Tip: delete the node_modules folder and try again.
    echo.
    pause
    exit /b 1
  )
) else (
  echo Packages already installed, skipping npm install.
)
echo.
echo Starting ShopOn web... your browser will open automatically.
echo If it does not, open http://localhost:8081 in your browser.
echo Keep this window open while using the app. Press Ctrl+C to stop.
echo.
call npm run dev:web
echo.
echo ShopOn stopped or hit an error. See messages above.
pause
