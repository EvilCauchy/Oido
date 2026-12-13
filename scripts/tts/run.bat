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
echo   1. Open the Voice Lab (design, clone and compare voices in your browser)
echo   2. Design any voices that don't have a voice file yet
echo   3. Try 10 lines
echo   4. Generate all new or changed lines, then check them with Whisper
echo   5. Find the fastest batch size for this GPU (takes a few minutes)
echo   6. Show what would be generated, without generating
echo   7. Check why generation is slow, and switch on the fast path if it's safe
choice /c 1234567 /n /m "Choose 1 to 7: "
if errorlevel 7 python scripts\tts\diagnose.py & goto :end
if errorlevel 6 python scripts\tts\generate_audio.py --dry-run & goto :end
if errorlevel 5 python scripts\tts\generate_audio.py --benchmark & goto :end
if errorlevel 4 python scripts\tts\generate_audio.py --check & goto :end
if errorlevel 3 python scripts\tts\generate_audio.py --limit 10 & goto :end
if errorlevel 2 python scripts\tts\generate_audio.py --design-only & goto :end
if errorlevel 1 python scripts\tts\voice_lab.py & goto :end

:end
echo.
pause
endlocal
