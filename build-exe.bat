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

echo [2/3] exe 파일을 만드는 중입니다...
set CSC_IDENTITY_AUTO_DISCOVERY=false
if exist "dist\ClaudePet.exe" del /q "dist\ClaudePet.exe"
rem 서명/아이콘 삽입 단계(winCodeSign)는 윈도우 개발자 모드가 꺼져 있으면 권한 오류로 실패하므로 처음부터 건너뜁니다.
call npx electron-builder --win portable -c.win.signAndEditExecutable=false
if exist "dist\ClaudePet.exe" goto done_single

echo.
echo 한 파일짜리 exe 만들기에 실패해서, 폴더 형태의 exe 로 만들어 볼게요. (인터넷 없이 지금 설치된 Electron 으로 만듭니다)
set OUT=dist\ClaudePet
if exist "%OUT%" rmdir /s /q "%OUT%"
mkdir "%OUT%\resources\app"
xcopy "node_modules\electron\dist\*" "%OUT%\" /e /i /q /y >nul
if not exist "%OUT%\electron.exe" goto fail
ren "%OUT%\electron.exe" ClaudePet.exe
for %%f in (main.js preload-pet.js preload-panel.js preload-bubble.js preload-settings.js pet.js chat.js panels.js bubble.js settings.js fx.js i18n.js theme.js sound.js index.html chat.html bubble.html settings.html pet.css ui.css panel.css bubble.css settings.css theme.css package.json) do copy /y "%%f" "%OUT%\resources\app\" >nul
xcopy "lib" "%OUT%\resources\app\lib\" /e /i /q /y >nul
xcopy "assets" "%OUT%\resources\app\assets\" /e /i /q /y >nul
if not exist "%OUT%\ClaudePet.exe" goto fail
echo [3/3] 완료! dist\ClaudePet 폴더 안의 ClaudePet.exe 를 더블클릭하면 실행됩니다. (폴더째로 옮겨서 쓰십시오. 바탕화면에는 바로가기를 만들어 두면 편해요)
explorer "%OUT%"
pause
exit /b 0

:done_single
echo [3/3] 완료! dist\ClaudePet.exe 를 원하는 곳에 두고 더블클릭하면 실행됩니다. (설치 필요 없음)
explorer dist
pause
exit /b 0

:fail
echo.
echo exe 만들기에 실패했어요. 위에 나온 오류를 알려 주세요.
echo 팁: 폴더를 C:\claude-pet 처럼 영문 경로로 옮기거나, 윈도우 설정 ^> 개발자용에서 개발자 모드를 켜 보세요.
pause
exit /b 1
