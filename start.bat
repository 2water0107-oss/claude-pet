@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 가 필요해요. 설치 페이지를 열게요. 설치 후 이 파일을 다시 실행해 주세요.
  start https://nodejs.org/ko
  pause
  exit /b
)
call setup-electron.bat
if errorlevel 1 (
  pause
  exit /b
)
wscript //nologo run-hidden.vbs
