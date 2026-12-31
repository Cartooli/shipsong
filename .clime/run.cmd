@echo off
setlocal EnableExtensions DisableDelayedExpansion
if /i not "%PROCESSOR_ARCHITECTURE%"=="AMD64" if /i not "%PROCESSOR_ARCHITEW6432%"=="AMD64" goto unsupported
set "ERRORLEVEL="
if not defined TEMP goto unavailable
set "CLIME_PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
set "CLIME_CURL=%SystemRoot%\System32\curl.exe"
if not exist "%CLIME_PS%" goto unavailable
if not exist "%CLIME_CURL%" goto unavailable
set "CLIME_WORK=%TEMP%\clime-%RANDOM%-%RANDOM%-%RANDOM%"
mkdir "%CLIME_WORK%" 2>nul || goto unavailable
set "CLIME_RESULT=20"
set "CLIME_INPUT=%CLIME_WORK%\download.bin"
set "CLIME_OUTPUT=%CLIME_WORK%\clime.exe"
"%CLIME_CURL%" -q --fail --silent --proto "=https" --max-time 90 --output "%CLIME_INPUT%" "https://clime-two.vercel.app/dl/clime/0.2.0/clime-windows-amd64.exe"
if not "%ERRORLEVEL%"=="0" goto network
rem Only write an executable from the exact buffer whose hash matched.
"%CLIME_PS%" -NoLogo -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; try { $bytes=[IO.File]::ReadAllBytes($env:CLIME_INPUT); $hash=[Security.Cryptography.SHA256]::Create(); try { $hex=[BitConverter]::ToString($hash.ComputeHash($bytes)).Replace('-','').ToLowerInvariant() } finally { $hash.Dispose() }; if ($hex -cne '19de2f2b55763a5b6c889ed0a6cafba40751929883a6925dd9989196ec699506') { exit 21 }; [IO.File]::WriteAllBytes($env:CLIME_OUTPUT,$bytes); exit 0 } catch { exit 22 }"
if "%ERRORLEVEL%"=="21" goto mismatch
if not "%ERRORLEVEL%"=="0" goto verification
if not exist "%CLIME_OUTPUT%" goto verification
pushd "%~dp0.." || goto verification
"%CLIME_OUTPUT%" %*
set "CLIME_RESULT=%ERRORLEVEL%"
popd
goto cleanup
:network
echo What happened: The download failed. 1>&2
echo Next step: Check your connection and try again. 1>&2
goto cleanup
:mismatch
echo What happened: The download did not match the guide. Nothing ran. 1>&2
echo Next step: Ask the project owner for a fresh guide. 1>&2
goto cleanup
:verification
echo What happened: Windows could not verify the download. Nothing ran. 1>&2
echo Next step: Check your temporary folder and try again. 1>&2
:cleanup
del /q "%CLIME_INPUT%" "%CLIME_OUTPUT%" 2>nul
rmdir "%CLIME_WORK%" 2>nul
exit /b %CLIME_RESULT%
:unavailable
echo What happened: Windows could not prepare the download. 1>&2
echo Next step: Check curl, PowerShell and your temporary folder. 1>&2
exit /b 20
:unsupported
echo What happened: This computer needs a different runner. 1>&2
echo Next step: Follow .clime\GUIDE.md instead. 1>&2
exit /b 20
