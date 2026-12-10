@echo off
setlocal
cd /d "%~dp0"
title 开放松雪营地局域网访问
net session >nul 2>&1
if errorlevel 1 (
  echo 需要管理员权限来添加 Windows 防火墙规则，正在请求授权...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
echo.
echo 当前网络可能是“公用网络”，为了让同一 Wi-Fi 的设备能访问，
echo 将允许 TCP 8787 在所有 Windows 网络配置文件中入站，
echo 但只接受“本地子网”的设备（remoteip=localsubnet）。
echo 请只在可信的家庭/宿舍 Wi-Fi 使用；不要在公司/公共网络随意开放。
echo.
netsh advfirewall firewall delete rule name="Snow Camp 8787" >nul 2>&1
netsh advfirewall firewall add rule name="Snow Camp 8787" dir=in action=allow protocol=TCP localport=8787 remoteip=localsubnet profile=private,domain,public
if errorlevel 1 (
  echo.
  echo 添加失败。请确认网络类型是“专用网络”，或手动允许 Node.js 通过防火墙。
) else (
  echo.
  echo 已允许同一局域网访问 TCP 8787。
  echo 其他设备现在可以打开“访问地址.txt”里的 http://你的局域网IP:8787
)
echo.
pause
