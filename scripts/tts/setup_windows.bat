@echo off
rem Sets up Qwen3-TTS on Windows for generating the app's audio.
rem Run it once: double-click it, or type  scripts\tts\setup_windows.bat  in a terminal.
rem It creates a conda environment called "qwen3-tts" and installs everything into it.
rem Details of every step go to scripts\tts\setup-log.txt.

setlocal
set "HERE=%~dp0"
set "LOG=%HERE%setup-log.txt"
set "ENV=qwen3-tts"
echo Setup started %date% %time%> "%LOG%"

call :say Looking for Miniconda or Anaconda...
set "CONDA_ROOT="
for %%D in ("%USERPROFILE%\miniconda3" "%USERPROFILE%\anaconda3" "%LOCALAPPDATA%\miniconda3" "%ProgramData%\miniconda3" "%ProgramData%\anaconda3") do (
  if not defined CONDA_ROOT if exist "%%~D\Scripts\activate.bat" set "CONDA_ROOT=%%~D"
)
if not defined CONDA_ROOT (
  call :say Could not find Miniconda or Anaconda. Install Miniconda, then run this again.
  goto :fail
)
call :say Found %CONDA_ROOT%
call "%CONDA_ROOT%\Scripts\activate.bat" >> "%LOG%" 2>&1 || goto :fail

call :say Checking the graphics card...
nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader >> "%LOG%" 2>&1
if errorlevel 1 (
  call :say nvidia-smi did not run. Check that the NVIDIA driver is installed.
  goto :fail
)
for /f "delims=" %%G in ('nvidia-smi --query-gpu^=name^,memory.total^,driver_version --format^=csv^,noheader') do call :say   %%G

call conda env list | findstr /b /c:"%ENV% " > nul
if errorlevel 1 (
  call :say Creating the "%ENV%" environment with Python 3.12...
  call conda create -y -n %ENV% python=3.12 >> "%LOG%" 2>&1 || goto :fail
) else (
  call :say The "%ENV%" environment already exists. Updating it.
)
call conda activate %ENV% >> "%LOG%" 2>&1 || goto :fail

call :say Installing ffmpeg...
call conda install -y -c conda-forge ffmpeg >> "%LOG%" 2>&1 || goto :fail

call :say Installing PyTorch for CUDA 12.8 (about 3 GB, this takes a while)...
python -m pip install --upgrade pip >> "%LOG%" 2>&1
python -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128 >> "%LOG%" 2>&1 || goto :fail

call :say Installing Qwen3-TTS and helpers...
python -m pip install -U qwen-tts pyyaml soundfile faster-whisper gradio ruamel.yaml >> "%LOG%" 2>&1 || goto :fail

call :say Checking that PyTorch can use the GPU...
python -c "import torch,sys; sys.exit(0 if torch.cuda.is_available() else 1)" >> "%LOG%" 2>&1
if errorlevel 1 (
  call :say A package replaced the GPU build of PyTorch. Reinstalling it...
  python -m pip install --force-reinstall --no-deps torch torchaudio --index-url https://download.pytorch.org/whl/cu128 >> "%LOG%" 2>&1 || goto :fail
)
python -c "import torch; print('PyTorch', torch.__version__, '| CUDA', torch.version.cuda, '| GPU:', torch.cuda.get_device_name(0))" > "%TEMP%\oido-check.txt" 2>&1 || (type "%TEMP%\oido-check.txt" >> "%LOG%" & goto :fail)
for /f "usebackq delims=" %%L in ("%TEMP%\oido-check.txt") do call :say   %%L

call :say Checking Qwen3-TTS loads...
python -c "from qwen_tts import Qwen3TTSModel; import soundfile, yaml, gradio, ruamel.yaml; print('ok')" >> "%LOG%" 2>&1 || goto :fail

call :say
call :say Setup finished. Next, run scripts\tts\run.bat and choose "Open the Voice Lab".
goto :end

:say
echo(%*
echo(%*>> "%LOG%"
exit /b 0

:fail
echo.
echo Setup stopped with an error. The details are in:
echo   %LOG%
echo Send that file (or its last lines) to Claude.
echo Setup FAILED>> "%LOG%"

:end
echo.
pause
endlocal
