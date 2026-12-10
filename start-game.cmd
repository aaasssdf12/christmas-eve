@echo off
cd /d "%~dp0"

if not exist "node_modules\three\build\three.module.js" (
  where npm >nul 2>&1
  if errorlevel 1 (
    echo.
    echo   没有找到 Node.js。请先安装 Node.js LTS：https://nodejs.org/
    echo   如果只是想直接在浏览器玩，请打开 GitHub Pages 地址。
    echo.
    pause
    exit /b 1
  )
  echo.
  echo   第一次启动，正在安装 Three.js 依赖...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo   依赖安装失败，请确认网络和 Node.js 安装后重试。
    pause
    exit /b 1
  )
)

netstat -ano | findstr /C:":8787" | findstr /C:"LISTENING" >nul
if not errorlevel 1 (
  start "" "http://127.0.0.1:8787"
  if exist "%~dp0访问地址.txt" start "" notepad "%~dp0访问地址.txt"
  exit /b
)

echo.
echo   圣诞夜 · 松雪营地
echo   正在点亮营地...
echo   同一 Wi-Fi 的其他人，请使用“访问地址.txt”里的局域网地址。
echo.
start "Snow Camp Server" /min cmd /c "node server.mjs"
timeout /t 2 >nul
start "" "http://127.0.0.1:8787"
if exist "%~dp0访问地址.txt" start "" notepad "%~dp0访问地址.txt"
exit /b
