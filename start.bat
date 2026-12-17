@echo off

rem The demo argument serves the sample arrays without starting MySQL or Express.
if /i "%~1"=="demo" (
    cd /d "%~dp0frontend"
    call npm run dev -- --mode demo
    exit /b
)
rem [DB 전환] 데모 실행 기능을 없앨 때는 위의 demo 인자 검사 블록을 닫는 괄호까지 삭제합니다.
rem 대체 명령은 아래에 이미 있습니다. frontend에서 npm run build 후 backend에서 node server.js를 실행합니다.
rem DB 설정을 마친 뒤에는 지금도 인자 없이 .\start.bat 를 실행하면 이 경로를 사용합니다.

echo [1/2] Frontend build...
cd /d "%~dp0frontend"
call npm run build

if errorlevel 1 (
    echo Frontend build failed!
    pause
    exit /b 1
)

echo [2/2] Starting backend...
cd /d "%~dp0backend"
node server.js
if errorlevel 1 (
    echo Backend startup failed. Check the error above.
    pause
    exit /b 1
)
