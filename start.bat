@echo off
echo ====================================================
echo   Starting Blazing Fast Background File Organizer
echo ====================================================

cd /d "%~dp0"

echo [1/3] Compiling C Daemon...
cd daemon
if exist organizer-daemon.exe del organizer-daemon.exe

where gcc >nul 2>nul
if %errorlevel%==0 (
    gcc -O3 -Wall -o organizer-daemon.exe main.c cJSON.c -lshlwapi
    goto COMPILED
)

where clang >nul 2>nul
if %errorlevel%==0 (
    clang -O3 -Wall -o organizer-daemon.exe main.c cJSON.c -lshlwapi
    goto COMPILED
)

where cl >nul 2>nul
if %errorlevel%==0 (
    cl /O2 /Fe:organizer-daemon.exe main.c cJSON.c shlwapi.lib
    goto COMPILED
)

echo WARNING: No C compiler (gcc, clang, or cl) found in PATH.
echo Please ensure GCC, MinGW, or MSVC is installed to build the C daemon.

:COMPILED
if exist organizer-daemon.exe (
    echo [Daemon] Successfully compiled organizer-daemon.exe
)

cd ..\ui
echo.
echo [2/3] Checking UI Dependencies...
if not exist node_modules (
    call npm.cmd install
)

echo.
echo [3/3] Starting Next.js Control Panel...
start http://localhost:3000
call npm.cmd run dev
