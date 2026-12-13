@echo off
rem Runs the audio generator in the qwen3-tts environment.
rem Double-click for a menu, or pass options in a terminal, for example:
rem   scripts\tts\run.bat --only in-oido --force
rem Output is also saved to scripts\tts\last-run.log.

setlocal
set "HERE=%~dp0"
set "ENV=qwen3-tts"
set "CONDA_ROOT="
for %%D in ("%USERPROFILE%\miniconda3" "%USERPROFILE%\anaconda3" "%LOCALAPPDATA%\miniconda3" "%ProgramData%\miniconda3" "%ProgramData%\anaconda3") do (
  if not defined CONDA_ROOT if exist "%%~D\Scripts\activate.bat" set "CONDA_ROOT=%%~D"
)
if not defined CONDA_ROOT (
  echo Could not find Miniconda or Anaconda. Run setup_windows.bat first.
  goto :end
)
call "%CONDA_ROOT%\Scripts\activate.bat" > nul 2>&1
call conda activate %ENV% > nul 2>&1
if errorlevel 1 (
  echo The "%ENV%" environment is missing. Run scripts\tts\setup_windows.bat first.
  goto :end
)
set PYTHONUTF8=1
set PYTHONIOENCODING=utf-8
cd /d "%HERE%..\.."

if not "%~1"=="" (
  python scripts\tts\generate_audio.py %*
  goto :end
)

echo What do you want to do?
echo   1. Design the voices (then listen to scripts\tts\voices\*.wav)
echo   2. Try 10 lines
echo   3. Generate all new or changed lines, then check them with Whisper
echo   4. Show what would be generated, without generating
choice /c 1234 /n /m "Choose 1, 2, 3 or 4: "
if errorlevel 4 python scripts\tts\generate_audio.py --dry-run & goto :end
if errorlevel 3 python scripts\tts\generate_audio.py --check & goto :end
if errorlevel 2 python scripts\tts\generate_audio.py --limit 10 & goto :end
if errorlevel 1 python scripts\tts\generate_audio.py --design-only & goto :end

:end
echo.
pause
endlocal
