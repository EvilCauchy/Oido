# Recorded audio with Qwen3-TTS

`generate_audio.py` turns every listenable item and every order into an mp3 in `public/audio/`, using Qwen3-TTS on your own GPU. You run it once on your laptop and commit the files. The app then plays them everywhere, including offline, and nothing runs on your computer afterwards.

It works in two stages:

1. **Design the voices.** The VoiceDesign model creates five voices from the descriptions in `voices.yaml`: a waitress, two customers, a manager and a kitchen worker. Each voice is saved as a short clip in `voices/`. Listen to them and keep the ones you like.
2. **Speak every line.** The Base model clones each saved voice and speaks all of that voice's lines, so a voice sounds the same across the app.

Qwen3-TTS has no built-in Spanish voices; its ready-made voices are Chinese, English, Japanese and Korean. That's why the Spanish voices are designed from descriptions that ask for a Spain accent. Check that the accent really is from Spain (the "z" in *cerveza* sounds like English "th") before generating everything.

## Quick start on Windows

1. Double-click `scripts\tts\setup_windows.bat`. It finds Miniconda, creates a `qwen3-tts` environment, and installs PyTorch (CUDA 12.8), Qwen3-TTS, ffmpeg and Whisper. It takes a while because of the downloads. If something fails, `scripts\tts\setup-log.txt` has the details.
2. Double-click `scripts\tts\run.bat` and choose from the menu. **1. Open the Voice Lab** is the place to experiment (below). The other options design missing voices, try 10 lines, or generate everything. The output of each run is also saved to `scripts\tts\last-run.log`.

## Voice Lab

A page that opens in your browser, running on your own GPU (`python scripts/tts/voice_lab.py`, or option 1 in `run.bat`). The first action in each tab takes a minute while the model loads.

- **Design a voice:** pick an accent (Madrid, Barcelona with a light Catalan accent, Seville, Bilbao, or Latin American for contrast), edit the description, and press **Generate** until you like a result. Then save it under a name.
- **Clone a recording:** upload or record 5–15 seconds of someone speaking Spanish. **Transcribe it** fills in the transcript with Whisper; correct it if needed. **Try the cloned voice** gives three takes of a test line. Save the recording itself, or a take you like. Only use voices whose owners agreed: the generated mp3s are public.
- **Compare voices:** play any line from the app, or your own, in several saved voices side by side.
- **Female and male voices:** every line is made twice, as `<id>.f.mp3` (female) and `<id>.m.mp3` (male), so she can switch in the app. Choose which voices are in each group; the lines are shared out among them, and a line always keeps the same voice.

Saved voices go to `voices/` (the clip, plus `<name>.txt` with the exact transcript for a cloned voice) and `voices.yaml`, which is exactly what the batch uses. `voices/` is not committed, because the repository is public: back it up somewhere private. After changing voices, run the batch: only lines whose voice changed are regenerated.

## Speed

- **Batches.** Each line is built one audio frame at a time, and every frame takes many small steps on the GPU. So one line at a time leaves most of the GPU idle, and generating many lines together is much faster. Run option 5 in `run.bat` (`--benchmark`) once: it tries several batch sizes on your GPU and saves the fastest as the default.
- **Similar lengths together.** Lines are sorted by length, so a batch doesn't wait for one long line.
- **A length limit per batch.** A batch stops at about three times the expected length of its longest line, instead of 2048 frames (almost three minutes), in case one line never ends. Lines that hit the limit are listed at the end of the run.
- **Encoding in the background.** mp3 files are made while the GPU works on the next batch.
- **Laptop power.** Keep it plugged in and on the best-performance power mode. On battery, the GPU runs much slower.
- **Don't run the Voice Lab during a batch.** Both use the same GPU.
- **Fast path.** For every audio frame, the model fills in the rest of the frame with about 15 tiny steps, each run through Hugging Face's general-purpose `generate()`, which adds bookkeeping and makes the CPU wait for the GPU every step. The fast path does the same steps, with the same sampling, in a plain loop. Option 7 in `run.bat` (`diagnose.py`) checks on your GPU that it picks exactly the same codes, times both, and switches it on if it's faster (it saves `fast-path-ok.txt`; delete that file to switch it off). It also logs the power state and decoder time to `diagnose-log.txt`.
- `--size 0.6B` is faster again, with somewhat lower quality.

Each run prints its speed (how many times faster than real time) and the peak GPU memory, so you can compare settings.

## For an agent

Everything the batch needs is in files, so an agent (for example Claude Code on this laptop) can run it unattended: `scripts\tts\run.bat --check` (or `python scripts/tts/generate_audio.py --check` inside the `qwen3-tts` environment) generates new and changed lines, then writes `last-run.log` and `check-report.txt` for review.

The rest of this page explains the same steps by hand, for any system.

## Setup (once)

Needs an NVIDIA GPU (an RTX 5090 is plenty) and about 10 GB of disk space for the models. The mp3s are made in Python (soundfile), so ffmpeg is optional.

```sh
conda create -n qwen3-tts python=3.12 -y
conda activate qwen3-tts

# RTX 50-series cards need a PyTorch build for CUDA 12.8 or newer:
pip install torch --index-url https://download.pytorch.org/whl/cu128

pip install -U qwen-tts pyyaml soundfile soxr scipy
pip install faster-whisper        # optional, for --check
```

FlashAttention 2 is optional. It saves memory, but it can be hard to install on Windows. The script uses PyTorch's built-in attention by default. If you do install it, add `--attn flash_attention_2`.

The models download automatically the first time you run the script: about 4.5 GB for each of the two 1.7B models.

## Use

From the repository folder:

```sh
python scripts/tts/generate_audio.py --design-only
```

Listen to `scripts/tts/voices/*.wav`. Delete any you don't like and run the same command again for a new one. To change what a voice is like, edit its description in `voices.yaml`, delete its wav, and run again.

```sh
python scripts/tts/generate_audio.py --limit 10      # try ten lines first
python scripts/tts/generate_audio.py                 # then everything (about 270 lines)
python scripts/tts/generate_audio.py --check         # optional: Whisper flags lines that sound wrong
```

`--check` writes `scripts/tts/check-report.txt` with the lines to listen to again. Numbers Whisper writes as digits ("15,50", "8:40", "17.43", "2x1") are turned into words first, trying both the everyday way of saying times ("nueve menos veinte") and the timetable way ("diecisiete cuarenta y tres"), so they don't cause false alarms. Lines from the numbers drill must match almost exactly, because there one wrong number is a real mistake. The numbers drill (`content/numbers.yaml`) is read like the other packs. To redo one:

```sh
python scripts/tts/generate_audio.py --only in-oido,o3-cambio-tercios --force
```

Then commit and push `public/audio/`, `scripts/tts/voices.yaml` and `scripts/tts/generated.json` (not `voices/`, which stays private). The site rebuilds, and her phone downloads the audio with the next update.

## Later

- **New or edited content:** run the script again. It only generates lines whose text or voice changed, and removes audio for deleted items.
- **A real speaker's voice:** replace a file in `voices/` with a 5–15 second recording of someone from Spain reading that voice's `ref_text`, made with their permission. The repository is public, so the clip will be too.
- **A line that sounds wrong:** add `say:` to the item in `content/` with a spelling that reads better, then run with `--only <id>`. The written text stays the same in the app.
- `--size 0.6B` uses the smaller, faster model; `--dry-run` lists what would be generated without loading anything.
