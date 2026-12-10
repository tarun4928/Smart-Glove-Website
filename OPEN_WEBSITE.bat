@echo off
setlocal
set "PAGE=%~dp0index.html"
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
set "CHROME_USER=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
set "EDGE64=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if exist "%CHROME%" (
  start "" "%CHROME%" "%PAGE%"
) else if exist "%CHROME_USER%" (
  start "" "%CHROME_USER%" "%PAGE%"
) else if exist "%EDGE%" (
  start "" "%EDGE%" "%PAGE%"
) else if exist "%EDGE64%" (
  start "" "%EDGE64%" "%PAGE%"
) else (
  start "" "%PAGE%"
)
endlocal
