@echo off
chcp 65001 >nul
cd /d "%~dp0"
call setup-electron.bat
if errorlevel 1 (
  pause
  exit /b
)
echo 화면에 오류가 보이는 실행입니다. 창을 닫으면 클로드 비서도 꺼져요.
call npm start
pause
