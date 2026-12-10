@echo off
cd /d "%~dp0"
if exist "访问地址.txt" (
  start "" notepad "访问地址.txt"
) else (
  echo 还没有地址文件。请先双击 start-game.cmd 启动服务器。
  pause
)
