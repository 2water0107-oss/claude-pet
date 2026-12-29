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
echo [1/3] 필요한 파일을 설치하는 중입니다 (처음에는 몇 분 걸려요)...
call setup-electron.bat
if errorlevel 1 ( pause & exit /b )
call npm install --no-audit --no-fund
if errorlevel 1 ( echo npm install 에 실패했어요. 인터넷 연결을 확인해 주세요. & pause & exit /b )

echo [2/3] 설치 프로그램(ClaudePet-Setup)을 만드는 중입니다... (처음에는 도구를 내려받느라 오래 걸릴 수 있어요)
set CSC_IDENTITY_AUTO_DISCOVERY=false
if exist "dist\ClaudePet-Setup-*.exe" del /q "dist\ClaudePet-Setup-*.exe"
call npx electron-builder --win nsis -c.win.signAndEditExecutable=false
if errorlevel 1 goto fail
echo [3/3] 완료! dist 폴더의 ClaudePet-Setup-버전.exe 를 실행하면 설치됩니다. (시작 메뉴·바탕화면 바로가기가 생기고, 제어판에서 제거할 수 있어요)
explorer dist
pause
exit /b 0

:fail
echo.
echo 설치 프로그램 만들기에 실패했어요. 위에 나온 오류를 알려 주세요.
echo 팁: 폴더를 C:\claude-pet 처럼 영문 경로로 옮기거나, 윈도우 설정 ^> 개발자용에서 개발자 모드를 켜 보세요.
echo     그래도 안 되면 build-exe.bat 으로 설치 없이 쓰는 exe 를 만들 수 있어요.
pause
exit /b 1
