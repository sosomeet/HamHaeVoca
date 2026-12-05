@echo off
setlocal
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%CSC%" (
  echo The Windows .NET Framework 4 compiler was not found.
  exit /b 1
)

"%CSC%" /nologo /codepage:65001 /target:exe /optimize+ /out:"%~dp0..\..\HamHaeVoca-Web.exe" "%~dp0Program.cs"
exit /b %ERRORLEVEL%
