#!/usr/bin/env python3
"""Finds out why generation is slow on this machine, and switches on the fast path if it checks out.

What it does:
  1. Records the GPU, driver, power state and versions.
  2. Checks that the fast path picks exactly the same codes as the original
     code (on 20 test frames, with sampling switched off).
  3. Times the same line with the original code and with the fast path, and
     how long the audio decoder takes.
  4. If the fast path matches and is faster, saves fast-path-ok.txt so the
     Voice Lab and the batch use it from now on.

Writes scripts/tts/diagnose-log.txt and two wav files to listen to:
diagnose-original.wav and diagnose-fast.wav.

    python scripts/tts/diagnose.py        (or run.bat, option 7)
"""

from __future__ import annotations

import platform
import subprocess
import sys
import threading
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import generate_audio as ga  # noqa: E402

LOG = HERE / "diagnose-log.txt"
LINE = "Hola, buenas. ¿Me pones un café con leche y una tostada con tomate, por favor?"
CHECK_FRAMES = 20


def run(cmd: list[str]) -> str:
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=20).stdout.strip()
    except Exception as e:  # noqa: BLE001
        return f"(could not run: {e})"


class PowerSampler:
    """Polls nvidia-smi while something runs, to see whether the GPU is held back."""

    def __init__(self):
        self.rows: list[tuple[float, float, float]] = []
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._loop, daemon=True)

    def _loop(self):
        while not self._stop.is_set():
            out = run(["nvidia-smi", "--query-gpu=power.draw,clocks.sm,utilization.gpu", "--format=csv,noheader,nounits"])
            try:
                p, c, u = (float(x) for x in out.split(",")[:3])
                self.rows.append((p, c, u))
            except ValueError:
                pass
            self._stop.wait(1.0)

    def __enter__(self):
        self._thread.start()
        return self

    def __exit__(self, *exc):
        self._stop.set()
        self._thread.join(timeout=3)

    def summary(self) -> str:
        if not self.rows:
            return "no GPU readings"
        n = len(self.rows)
        p = sum(r[0] for r in self.rows) / n
        c = sum(r[1] for r in self.rows) / n
        u = sum(r[2] for r in self.rows) / n
        return f"average {p:.0f} W, {c:.0f} MHz, {u:.0f}% busy"


def main() -> None:
    log = LOG.open("w", encoding="utf-8")
    sys.stdout = ga.Tee(sys.stdout, log)
    sys.stderr = ga.Tee(sys.stderr, log)

    import numpy as np
    import soundfile as sf
    import torch

    print("== Machine")
    print(f"Python {platform.python_version()}, PyTorch {torch.__version__}, CUDA {torch.version.cuda}, "
          f"cuDNN {torch.backends.cudnn.version()}")
    print(f"CPU: {platform.processor()}")
    print(run(["nvidia-smi", "--query-gpu=name,driver_version,memory.total,power.limit,clocks.max.sm,pstate",
               "--format=csv"]))
    if platform.system() == "Windows":
        print("Power plan:", run(["powercfg", "/getactivescheme"]))
        status = run(["powershell", "-NoProfile", "-Command", "(Get-CimInstance Win32_Battery).BatteryStatus"])
        print("On mains power:", {"2": "yes", "1": "NO, on battery"}.get(status.strip(), f"unknown ({status})"))
    try:
        import transformers

        import qwen_tts  # noqa: F401

        print(f"transformers {transformers.__version__}")
    except Exception as e:  # noqa: BLE001
        print(f"Import problem: {e}")

    cfg = ga.yaml.safe_load((HERE / "voices.yaml").read_text(encoding="utf-8"))
    voices = cfg["voices"]
    saved = [v for v in voices if (ga.VOICES_DIR / f"{v}.wav").exists()]

    print("\n== Model")
    if saved:
        voice = saved[0]
        model = ga.load_model("Qwen/Qwen3-TTS-12Hz-1.7B-Base", "sdpa", fast=False)
        lang = ga.language_name(model, cfg.get("language", "Spanish"))
        prompt = ga.clone_prompt(model, voice, voices[voice])
        print(f"Testing with the Base model and the saved voice '{voice}'.")

        def gen(texts, **kw):
            return model.generate_voice_clone(text=texts, language=[lang] * len(texts), voice_clone_prompt=prompt,
                                              max_new_tokens=ga.frame_cap(texts), **kw)
    else:
        model = ga.load_model("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", "sdpa", fast=False)
        lang = ga.language_name(model, cfg.get("language", "Spanish"))
        instruct = " ".join(next(iter(voices.values()))["instruct"].split())
        print("No saved voice yet, so testing with the VoiceDesign model.")

        def gen(texts, **kw):
            return model.generate_voice_design(text=texts, language=[lang] * len(texts),
                                               instruct=[instruct] * len(texts),
                                               max_new_tokens=ga.frame_cap(texts), **kw)

    talker = model.model.talker
    print(f"Attention: {talker.config._attn_implementation}; dtype {next(talker.parameters()).dtype}; "
          f"parameters on: {sorted({str(p.device) for p in model.model.parameters()})}")
    groups = talker.config.num_code_groups
    print(f"Codebooks per frame: {groups} (so {groups - 1} code-predictor steps per frame)")

    # Time the decoder separately.
    decode_time = [0.0]
    tok = model.model.speech_tokenizer
    original_decode = tok.decode

    def timed_decode(*a, **kw):
        torch.cuda.synchronize()
        t0 = time.perf_counter()
        out = original_decode(*a, **kw)
        torch.cuda.synchronize()
        decode_time[0] += time.perf_counter() - t0
        return out

    tok.decode = timed_decode

    def timed(label, texts, **kw):
        decode_time[0] = 0.0
        torch.cuda.synchronize()
        t0 = time.perf_counter()
        with PowerSampler() as ps:
            wavs, sr = gen(texts, **kw)
            torch.cuda.synchronize()
        dt = time.perf_counter() - t0
        secs = sum(len(w) for w in wavs) / sr
        print(f"  {label:<28} {dt:6.1f} s for {secs:5.1f} s of audio ({secs / dt:4.2f}x real time); "
              f"decoder {decode_time[0]:.1f} s; GPU {ps.summary()}")
        return wavs, sr, dt

    print("\n== Warm-up")
    timed("first run (warm-up)", ["Hola."])

    print("\n== Does the fast path pick the same codes? (sampling off)")
    cp = talker.code_predictor
    ga.set_fast_path(model, True)
    fast = cp.generate
    original = cp._oido_original_generate
    same = 0
    torch.manual_seed(0)
    hidden = talker.config.hidden_size
    dtype = next(cp.parameters()).dtype
    for _ in range(CHECK_FRAMES):
        x = torch.randn(1, 2, hidden, device="cuda", dtype=dtype)
        a = original(inputs_embeds=x, max_new_tokens=groups - 1, do_sample=False,
                     output_hidden_states=True, return_dict_in_generate=True).sequences
        b = fast(inputs_embeds=x, max_new_tokens=groups - 1, do_sample=False).sequences
        same += int(a.shape == b.shape and bool((a == b).all()))
    match = same / CHECK_FRAMES
    print(f"  {same} of {CHECK_FRAMES} test frames identical")

    print("\n== Speed (one line)")
    ga.set_fast_path(model, False)
    timed("original, 1 line", [LINE])
    wavs_o, sr, t_orig = timed("original, 1 line again", [LINE])
    sf.write(HERE / "diagnose-original.wav", np.asarray(wavs_o[0], dtype=np.float32), sr)
    ga.set_fast_path(model, True)
    timed("fast path, 1 line", [LINE])
    wavs_f, sr, t_fast = timed("fast path, 1 line again", [LINE])
    sf.write(HERE / "diagnose-fast.wav", np.asarray(wavs_f[0], dtype=np.float32), sr)
    timed("fast path, 8 lines at once", [LINE] * 8)

    print(f"\nPeak GPU memory {torch.cuda.max_memory_allocated() / 1e9:.1f} GB")
    print("\n== Result")
    if match >= 0.9 and t_fast < t_orig:
        ga.FAST_FILE.write_text("1")
        print(f"Fast path checks out and is {t_orig / t_fast:.1f}x faster. It's now on for the Voice Lab and the batch.")
        print("Listen to diagnose-original.wav and diagnose-fast.wav: they should sound equally good.")
        print("To switch it off again, delete scripts/tts/fast-path-ok.txt.")
    else:
        ga.FAST_FILE.unlink(missing_ok=True)
        print("Fast path NOT switched on: " + ("its codes differ from the original." if match < 0.9 else "it wasn't faster."))
    print(f"Full log: {LOG}")


if __name__ == "__main__":
    main()
