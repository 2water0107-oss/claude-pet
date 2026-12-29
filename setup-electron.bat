@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem Electron 실행 파일(electron.exe)이 있는지 확인하고, 없으면 설치합니다.
if exist "node_modules\electron\path.txt" if exist "node_modules\electron\dist\electron.exe" exit /b 0

echo Electron 설치를 준비합니다. 1~3분 걸릴 수 있어요...

rem 내 PC 환경변수가 다운로드를 막고 있을 수 있어서 이번 실행에서만 해제합니다.
if defined ELECTRON_SKIP_BINARY_DOWNLOAD echo [알림] ELECTRON_SKIP_BINARY_DOWNLOAD 환경변수가 설정돼 있어서 해제합니다.
if defined ELECTRON_OVERRIDE_DIST_PATH echo [알림] ELECTRON_OVERRIDE_DIST_PATH 환경변수가 설정돼 있어서 해제합니다.
set ELECTRON_SKIP_BINARY_DOWNLOAD=
set ELECTRON_OVERRIDE_DIST_PATH=
set npm_config_platform=
set npm_config_arch=

if not exist "node_modules\electron\install.js" (
  call npm install
)
if not exist "node_modules\electron\install.js" goto fail

echo Electron 실행 파일을 내려받는 중... (1/2: npm 방식)
if exist "node_modules\electron\dist" rmdir /s /q "node_modules\electron\dist"
node "node_modules\electron\install.js"
if exist "node_modules\electron\path.txt" if exist "node_modules\electron\dist\electron.exe" exit /b 0

echo.
echo npm 방식이 실패했어요. 직접 내려받기로 다시 시도합니다... (2/2: PowerShell 방식)
for /f "delims=" %%v in ('node -p "require('./node_modules/electron/package.json').version"') do set EV=%%v
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0download-electron.ps1" -Version %EV%
if exist "node_modules\electron\path.txt" if exist "node_modules\electron\dist\electron.exe" exit /b 0

:fail
echo.
echo 설치에 실패했어요. 위에 나온 오류 메시지를 알려 주세요. 확인할 것:
echo  1) 인터넷 연결, 백신/방화벽이 github.com 다운로드를 막는지
echo  2) 안 되면 폴더를 C:\claude-pet 처럼 영문 경로로 옮겨 보세요
echo  3) Node.js 는 최신(26) 대신 LTS 버전(22 등)이 가장 안정적이에요
exit /b 1
