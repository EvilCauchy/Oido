#!/usr/bin/env python3
"""Generate the app's Spanish audio with Qwen3-TTS on your own GPU.

Reads every listenable item in content/*.yaml and every order in
content/comanda.yaml, and writes public/audio/<id>.mp3. The app plays a file
whenever one exists, and falls back to the phone's voice otherwise.

Only new or changed lines are generated: scripts/tts/generated.json remembers
what was made from which text and voice. Commit public/audio/, that file and
scripts/tts/voices/ together.

    python scripts/tts/generate_audio.py --design-only   # make the voices, then listen
    python scripts/tts/generate_audio.py --limit 10      # try a few lines
    python scripts/tts/generate_audio.py                 # everything new or changed
    python scripts/tts/generate_audio.py --check         # also flag lines Whisper hears differently

See scripts/tts/README.md for setup.
"""

from __future__ import annotations

import argparse
import os
import difflib
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import yaml

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CONTENT = ROOT / "content"
AUDIO = ROOT / "public" / "audio"
VOICES_DIR = HERE / "voices"
STATE_FILE = HERE / "generated.json"
REPORT_FILE = HERE / "check-report.txt"
LOG_FILE = HERE / "last-run.log"
BATCH_FILE = HERE / "batch-size.txt"  # written by --benchmark
FAST_FILE = HERE / "fast-path-ok.txt"  # written by diagnose.py once the fast path is verified

FAKE = os.environ.get("OIDO_LAB_FAKE") == "1"  # beeps instead of a model, for testing without a GPU

# The 12Hz codec makes 12.5 audio frames per second.
FRAMES_PER_SECOND = 12.5

# Bump to regenerate everything (e.g. after changing the mp3 settings below).
PIPELINE_VERSION = 1

# Trim silence at both ends, add a short lead-in so iOS doesn't clip the
# first syllable, even out loudness, and encode as small mono mp3.
FFMPEG_FILTER = (
    "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,"
    "areverse,"
    "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,"
    "areverse,"
    "adelay=120:all=1,"
    "apad=pad_dur=0.2,"
    "loudnorm=I=-16:TP=-1.5:LRA=11"
)


# ---------------------------------------------------------------------------
# Content
# ---------------------------------------------------------------------------


def load_lines() -> list[dict]:
    """Every line the app can play: listenable items and orders."""
    lines: list[dict] = []
    for path in sorted(CONTENT.glob("*.y*ml")):
        doc = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        if "comanda" in doc:
            for order in doc["comanda"].get("orders", []):
                lines.append({"id": order["id"], "text": order["es"], "speaker": "customer"})
            continue
        for item in doc.get("items", []):
            if "ca" in item or item.get("listen") is False:
                continue  # Catalan and reading-only items are never played
            text = item.get("say") or re.sub(r"[{}]", "", item["es"])
            lines.append({"id": item["id"], "text": text.strip(), "speaker": item.get("speaker", "default")})
    return lines


def pick_voice(line: dict, speakers: dict) -> str:
    options = speakers.get(line["speaker"]) or speakers["default"]
    # Stable choice: the same line always gets the same voice.
    n = int(hashlib.sha1(line["id"].encode()).hexdigest(), 16)
    return options[n % len(options)]


def file_sha(path: Path) -> str:
    return hashlib.sha1(path.read_bytes()).hexdigest()[:12] if path.exists() else "none"


def line_hash(line: dict, voice_sha: str) -> str:
    key = f"{PIPELINE_VERSION}|{line['voice']}|{voice_sha}|{line['text']}"
    return hashlib.sha1(key.encode()).hexdigest()[:16]


# ---------------------------------------------------------------------------
# Audio helpers
# ---------------------------------------------------------------------------


def to_mp3(wav, sr: int, out: Path, bitrate: str) -> None:
    import soundfile as sf

    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / "raw.wav"
        sf.write(raw, wav, sr)
        out.parent.mkdir(parents=True, exist_ok=True)
        # -nostdin: several ffmpeg processes run at once and must not wait on the keyboard.
        subprocess.run(
            ["ffmpeg", "-nostdin", "-y", "-loglevel", "error", "-i", str(raw), "-af", FFMPEG_FILTER,
             "-ac", "1", "-ar", "24000", "-b:a", bitrate, str(out)],
            check=True,
            stdin=subprocess.DEVNULL,
        )


class FakeModel:
    """Beeps instead of speech, for testing the scripts without a GPU (OIDO_LAB_FAKE=1)."""

    sr = 24000

    def _beep(self, text, cap=None):
        secs = 0.4 + 0.06 * len(text)
        if cap:
            secs = min(secs, cap / FRAMES_PER_SECOND)
        t = np.linspace(0, secs, int(self.sr * secs), endpoint=False)
        return (0.2 * np.sin(2 * np.pi * (300 + 5 * (len(text) % 60)) * t)).astype(np.float32)

    def get_supported_languages(self):
        return ["Spanish"]

    def generate_voice_design(self, text, language, instruct, **kw):
        texts = text if isinstance(text, list) else [text]
        return [self._beep(t) for t in texts], self.sr

    def create_voice_clone_prompt(self, ref_audio, ref_text, **kw):
        return [{"ref": ref_text}]

    def generate_voice_clone(self, text, language, voice_clone_prompt, max_new_tokens=2048, **kw):
        texts = text if isinstance(text, list) else [text]
        if len(texts) > 24:
            raise RuntimeError("CUDA out of memory (simulated)")
        time.sleep(0.3 + 0.02 * len(texts))
        return [self._beep(t, max_new_tokens) for t in texts], self.sr


def fast_path_enabled() -> bool:
    """The fast path is used once diagnose.py has checked it on this machine (or OIDO_FAST=1)."""
    flag = os.environ.get("OIDO_FAST")
    if flag is not None:
        return flag == "1"
    return FAST_FILE.exists()


def load_model(name: str, attn: str, fast: bool | None = None):
    if FAKE:
        print(f"Loading {name} (fake) …", flush=True)
        return FakeModel()
    import torch
    from qwen_tts import Qwen3TTSModel

    kwargs = {"device_map": "cuda:0", "dtype": torch.bfloat16}
    if attn != "auto":
        kwargs["attn_implementation"] = attn
    print(f"Loading {name} …", flush=True)
    model = Qwen3TTSModel.from_pretrained(name, **kwargs)
    if fast if fast is not None else fast_path_enabled():
        set_fast_path(model, True)
        print("Fast path on.", flush=True)
    return model


# ---------------------------------------------------------------------------
# Fast path
#
# For every audio frame, Qwen3-TTS fills in the frame's remaining codebooks by
# calling Hugging Face generate() on a small "code predictor": about 15 tiny
# steps, each with generate()'s bookkeeping and a GPU-to-CPU sync. That
# overhead, not the GPU maths, is most of the time. The loop below does the
# same steps with the same sampling, without the bookkeeping or syncs.
# ---------------------------------------------------------------------------


def _pick_tokens(logits, do_sample, top_k, top_p, temperature):
    import torch

    logits = logits.float()
    if not do_sample:
        return logits.argmax(dim=-1)
    if temperature and temperature != 1.0:
        logits = logits / temperature
    if top_k and top_k > 0:
        kth = torch.topk(logits, min(int(top_k), logits.shape[-1]), dim=-1).values[..., -1:]
        logits = logits.masked_fill(logits < kth, float("-inf"))
    if top_p is not None and top_p < 1.0:
        sorted_logits, order = torch.sort(logits, descending=True)
        cumulative = sorted_logits.softmax(dim=-1).cumsum(dim=-1)
        drop = cumulative > top_p
        drop[..., 1:] = drop[..., :-1].clone()
        drop[..., 0] = False
        logits = logits.scatter(-1, order, sorted_logits.masked_fill(drop, float("-inf")))
    return torch.multinomial(logits.softmax(dim=-1), 1).squeeze(-1)


def set_fast_path(model, on: bool) -> None:
    """Swaps the code predictor's generate() for a lean loop (on) or back (off)."""
    from types import SimpleNamespace

    import torch
    from transformers import DynamicCache

    cp = model.model.talker.code_predictor
    if not hasattr(cp, "_oido_original_generate"):
        cp._oido_original_generate = cp.generate
    original = cp._oido_original_generate
    if not on:
        cp.generate = original
        return

    @torch.no_grad()
    def fast_generate(inputs_embeds=None, max_new_tokens=None, do_sample=True, top_k=50, top_p=1.0,
                      temperature=0.9, **kwargs):
        if inputs_embeds is None or not max_new_tokens or kwargs.get("input_ids") is not None:
            return original(inputs_embeds=inputs_embeds, max_new_tokens=max_new_tokens, do_sample=do_sample,
                            top_k=top_k, top_p=top_p, temperature=temperature, **kwargs)
        out = cp(inputs_embeds=inputs_embeds, past_key_values=DynamicCache(), use_cache=True)
        tokens = []
        for i in range(max_new_tokens):
            tok = _pick_tokens(out.logits[:, -1, :], do_sample, top_k, top_p, temperature)
            tokens.append(tok)
            if i + 1 == max_new_tokens:
                break
            out = cp(input_ids=tok[:, None], past_key_values=out.past_key_values, use_cache=True,
                     generation_steps=out.generation_steps)
        return SimpleNamespace(sequences=torch.stack(tokens, dim=1))

    cp.generate = fast_generate


def free(model) -> None:
    import gc

    del model
    gc.collect()
    if not FAKE:
        import torch

        torch.cuda.empty_cache()


def gpu_info() -> str:
    if FAKE:
        return "fake model, no GPU"
    import torch

    return f"{torch.cuda.get_device_name(0)}, PyTorch {torch.__version__}"


def peak_memory_gb() -> float:
    if FAKE:
        return 0.0
    import torch

    return torch.cuda.max_memory_allocated() / 1e9


def is_out_of_memory(err: Exception) -> bool:
    return "out of memory" in str(err).lower()


def frame_cap(texts: list[str]) -> int:
    """Upper limit on audio frames for a batch, from its longest text.

    Generous (about 2.2 frames per character, roughly 3x normal speech), but it
    stops a line that never ends from running the whole batch to 2048 frames.
    """
    return min(2048, int(40 + 2.2 * max(len(t) for t in texts)))


def clone_batch(model, texts, lang, prompt, batch_size):
    """Generates texts in batches. Returns (wavs, sr, batch_size actually used)."""
    out = []
    sr = 24000
    i = 0
    while i < len(texts):
        chunk = texts[i : i + batch_size]
        try:
            wavs, sr = model.generate_voice_clone(
                text=chunk, language=[lang] * len(chunk), voice_clone_prompt=prompt, max_new_tokens=frame_cap(chunk)
            )
        except Exception as e:  # noqa: BLE001
            if is_out_of_memory(e) and batch_size > 1:
                batch_size = max(1, batch_size // 2)
                free_cache()
                print(f"  Out of GPU memory; using batches of {batch_size}.", flush=True)
                continue
            raise
        out.extend(np.asarray(w, dtype=np.float32) for w in wavs)
        i += len(chunk)
    return out, sr, batch_size


def free_cache() -> None:
    if not FAKE:
        import torch

        torch.cuda.empty_cache()


def language_name(model, wanted: str) -> str:
    """Match the configured language against what the model reports."""
    try:
        supported = model.get_supported_languages()
    except Exception:
        return wanted
    for lang in supported or []:
        if str(lang).lower() == wanted.lower():
            return lang
    sys.exit(f"Language {wanted!r} not supported by this model. It supports: {supported}")


# ---------------------------------------------------------------------------
# Whisper check
# ---------------------------------------------------------------------------


def normalize(text: str) -> list[str]:
    text = unicodedata.normalize("NFC", text.lower())
    text = re.sub(r"[^\w\sáéíóúüñ]", " ", text)
    return text.split()


class Whisper:
    """faster-whisper on the GPU, falling back to the CPU if the GPU libraries won't load.

    On Windows, faster-whisper needs NVIDIA's cuBLAS and cuDNN DLLs. PyTorch
    ships them in its own lib folder, so that folder is added to the DLL path.
    """

    def __init__(self):
        self.model = None
        self.device = None

    def _load(self, device: str):
        from faster_whisper import WhisperModel

        if device == "cuda" and os.name == "nt":
            try:
                import torch

                lib = Path(torch.__file__).parent / "lib"
                os.add_dll_directory(str(lib))
                os.environ["PATH"] = str(lib) + os.pathsep + os.environ.get("PATH", "")
            except Exception as e:  # noqa: BLE001
                print(f"Could not add PyTorch's DLL folder: {e}", flush=True)
        if device == "cuda":
            self.model = WhisperModel("large-v3", device="cuda", compute_type="float16")
        else:
            self.model = WhisperModel("medium", device="cpu", compute_type="int8")
        self.device = device

    def transcribe(self, path: str) -> str:
        if FAKE:
            return "Hola, esto es una prueba de grabación para clonar una voz."
        if self.model is None:
            try:
                self._load("cuda")
            except Exception as e:  # noqa: BLE001
                print(f"Whisper could not use the GPU ({e}). Using the CPU instead; it's slower.", flush=True)
                self._load("cpu")
        try:
            segments, _ = self.model.transcribe(path, language="es", beam_size=5)
            return " ".join(s.text.strip() for s in segments).strip()
        except Exception as e:  # noqa: BLE001
            if self.device != "cuda":
                raise
            print(f"Whisper failed on the GPU ({e}). Retrying on the CPU; it's slower.", flush=True)
            self._load("cpu")
            segments, _ = self.model.transcribe(path, language="es", beam_size=5)
            return " ".join(s.text.strip() for s in segments).strip()


def run_check(lines: list[dict], threshold: float) -> None:
    try:
        import faster_whisper  # noqa: F401
    except ImportError:
        sys.exit("--check needs faster-whisper:  pip install faster-whisper")
    print("Checking with Whisper …", flush=True)
    whisper = Whisper()
    flagged = []
    for line in lines:
        path = AUDIO / f"{line['id']}.mp3"
        if not path.exists():
            continue
        heard = whisper.transcribe(str(path))
        score = difflib.SequenceMatcher(None, normalize(line["text"]), normalize(heard)).ratio()
        if score < threshold:
            flagged.append((score, line, heard))
    flagged.sort(key=lambda f: f[0])
    with REPORT_FILE.open("w", encoding="utf-8") as fh:
        fh.write("Lines Whisper heard differently. Listen to each; regenerate with --only <id> --force.\n")
        fh.write("Numbers written as digits (2 instead of dos) can cause false alarms.\n\n")
        for score, line, heard in flagged:
            fh.write(f"{line['id']}  ({score:.2f})\n  text:  {line['text']}\n  heard: {heard}\n\n")
    print(f"{len(flagged)} line(s) to listen to. Details in {REPORT_FILE.relative_to(ROOT)}")


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def clone_prompt(model, name: str, voice: dict):
    import soundfile as sf

    wav, sr = sf.read(VOICES_DIR / f"{name}.wav", dtype="float32")
    if wav.ndim > 1:
        wav = wav.mean(axis=1)
    return model.create_voice_clone_prompt(ref_audio=(wav, sr), ref_text=voice["ref_text"])


def pick_benchmark_voice(lines: list[dict], voices: dict) -> str:
    """The voice with the most lines (customers, usually)."""
    counts: dict[str, int] = {}
    for line in lines:
        counts[line["voice"]] = counts.get(line["voice"], 0) + 1
    return max(counts, key=counts.get)


def run_benchmark(args, lines: list[dict], voices: dict, lang_wanted: str) -> None:
    """Generates the same lines at several batch sizes and keeps the fastest."""
    sizes = sorted({int(x) for x in args.benchmark_sizes.split(",") if x.strip().isdigit() and int(x) > 0})
    v = pick_benchmark_voice(lines, voices)
    pool = sorted((l for l in lines if l["voice"] == v), key=lambda l: len(l["text"]))
    n = min(max(sizes), len(pool))
    # Spread the sample across short and long lines, like a real run.
    sample = [pool[round(k * (len(pool) - 1) / max(n - 1, 1))]["text"] for k in range(n)]
    sample.sort(key=len, reverse=True)

    model = load_model(f"Qwen/Qwen3-TTS-12Hz-{args.size}-Base", args.attn)
    lang = language_name(model, lang_wanted)
    prompt = clone_prompt(model, v, voices[v])
    print(f"GPU: {gpu_info()}. Voice '{v}', {n} lines.", flush=True)
    clone_batch(model, [sample[-1]], lang, prompt, 1)  # warm-up

    results = []
    for size in sizes:
        texts = sample if size > 1 else sample[:4]  # one at a time is slow: time 4 lines and scale up
        t0 = time.perf_counter()
        wavs, sr, used = clone_batch(model, texts, lang, prompt, size)
        dt = time.perf_counter() - t0
        secs = sum(len(w) for w in wavs) / sr
        per_min = len(texts) / dt * 60
        results.append((size, used, per_min, secs / dt))
        note = f" (fell back to {used})" if used != size else ""
        print(f"  batch {size:>3}{note}: {per_min:6.1f} lines/min, {secs / dt:5.1f}x real time", flush=True)
        if used != size:
            break
    best = max(results, key=lambda r: r[2])
    BATCH_FILE.write_text(str(best[1]))
    print(f"Peak GPU memory {peak_memory_gb():.1f} GB.")
    print(f"Fastest: batches of {best[1]} ({best[2]:.0f} lines/min). Saved as the default for future runs.")
    free(model)


class Tee:
    """Writes output to the screen and to last-run.log, so a run can be reviewed later."""

    def __init__(self, stream, log):
        self.stream, self.log = stream, log

    def write(self, data):
        self.stream.write(data)
        self.log.write(data)
        self.log.flush()

    def flush(self):
        self.stream.flush()

    def __getattr__(self, name):
        return getattr(self.stream, name)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--design-only", action="store_true", help="only create missing voices, then stop")
    ap.add_argument("--only", help="comma-separated ids to generate")
    ap.add_argument("--limit", type=int, help="generate at most N lines (for a first try)")
    ap.add_argument("--force", action="store_true", help="regenerate even if nothing changed")
    ap.add_argument("--dry-run", action="store_true", help="list what would be generated")
    ap.add_argument("--check", action="store_true", help="transcribe with Whisper and flag mismatches")
    ap.add_argument("--check-threshold", type=float, default=0.8)
    ap.add_argument("--batch", type=int, help="lines per GPU batch (default: the --benchmark result, else 16)")
    ap.add_argument("--benchmark", action="store_true", help="measure the fastest batch size on this GPU and save it")
    ap.add_argument("--benchmark-sizes", default="1,8,16,24,32", help="batch sizes to try with --benchmark")
    ap.add_argument("--size", choices=["1.7B", "0.6B"], default="1.7B", help="model size")
    ap.add_argument("--attn", default="sdpa", help="sdpa (default), flash_attention_2, or auto")
    ap.add_argument("--bitrate", default="64k")
    args = ap.parse_args()

    log = LOG_FILE.open("w", encoding="utf-8")
    sys.stdout = Tee(sys.stdout, log)
    sys.stderr = Tee(sys.stderr, log)
    print(f"generate_audio.py {' '.join(sys.argv[1:])}")

    cfg = yaml.safe_load((HERE / "voices.yaml").read_text(encoding="utf-8"))
    voices: dict = cfg["voices"]
    speakers: dict = cfg["speakers"]
    lang_wanted: str = cfg.get("language", "Spanish")

    lines = load_lines()
    for line in lines:
        line["voice"] = pick_voice(line, speakers)
        if line["voice"] not in voices:
            sys.exit(f"voices.yaml: speaker list uses unknown voice {line['voice']!r}")

    if args.only:
        wanted = {x.strip() for x in args.only.split(",") if x.strip()}
        unknown = wanted - {l["id"] for l in lines}
        if unknown:
            sys.exit(f"Unknown or non-listenable id(s): {', '.join(sorted(unknown))}")
        lines = [l for l in lines if l["id"] in wanted]

    state: dict = json.loads(STATE_FILE.read_text(encoding="utf-8")) if STATE_FILE.exists() else {}

    def todo_lines() -> list[dict]:
        out = []
        for line in lines:
            h = line_hash(line, file_sha(VOICES_DIR / f"{line['voice']}.wav"))
            line["hash"] = h
            done = state.get(line["id"], {}).get("hash") == h and (AUDIO / f"{line['id']}.mp3").exists()
            if args.force or not done:
                out.append(line)
        return out[: args.limit] if args.limit else out

    todo = todo_lines()
    if args.batch is None:
        saved = BATCH_FILE.read_text().strip() if BATCH_FILE.exists() else ""
        args.batch = int(saved) if saved.isdigit() else 16
    needed = set(voices) if args.design_only else {l["voice"] for l in todo}
    if args.benchmark:
        needed = {pick_benchmark_voice(lines, voices)}
    missing = sorted(v for v in needed if not (VOICES_DIR / f"{v}.wav").exists())

    if args.dry_run:
        print(f"Voices to design: {', '.join(missing) or 'none'}")
        print(f"Lines to generate: {len(todo)}")
        for line in todo:
            print(f"  {line['id']:<28} {line['voice']:<8} {line['text']}")
        return

    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg not found. Install it and make sure it's on your PATH.")

    import soundfile as sf

    # 1. Design any voices that don't exist yet. A cloned voice needs its recording.
    no_source = [v for v in missing if not voices[v].get("instruct")]
    if no_source:
        sys.exit(
            f"No voice file for {', '.join(no_source)} in {VOICES_DIR.relative_to(ROOT)}. "
            "Cloned voices need their recording there; add it or use the Voice Lab."
        )
    if missing:
        name = "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign"
        model = load_model(name, args.attn)
        lang = language_name(model, lang_wanted)
        VOICES_DIR.mkdir(parents=True, exist_ok=True)
        for v in missing:
            print(f"Designing voice '{v}' …", flush=True)
            wavs, sr = model.generate_voice_design(
                text=voices[v]["ref_text"], language=lang, instruct=" ".join(voices[v]["instruct"].split())
            )
            sf.write(VOICES_DIR / f"{v}.wav", wavs[0], sr)
        free(model)
        print(f"Saved {len(missing)} voice(s) in {VOICES_DIR.relative_to(ROOT)}. Listen to them before going on.")
        todo = todo_lines()  # voice files changed, so hashes did too

    if args.design_only:
        print("Delete any voice you don't like and run --design-only again for a new one.")
        return

    if args.benchmark:
        run_benchmark(args, lines, voices, lang_wanted)
        return

    if not todo:
        print("Nothing to generate: every line is up to date.")
        if args.check:
            run_check(lines, args.check_threshold)
        return

    # 2. Clone each voice and speak the lines.
    model = load_model(f"Qwen/Qwen3-TTS-12Hz-{args.size}-Base", args.attn)
    print(f"GPU: {gpu_info()}. Batches of {args.batch}.", flush=True)
    lang = language_name(model, lang_wanted)
    prompts = {v: clone_prompt(model, v, voices[v]) for v in sorted({l["voice"] for l in todo})}

    total = len(todo)
    sent = 0
    saved_count = 0
    audio_secs = 0.0
    maybe_cut: list[str] = []
    started = time.perf_counter()
    pending: list = []
    # mp3 encoding runs in the background while the GPU works on the next batch.
    pool = ThreadPoolExecutor(max_workers=4)

    def collect(wait: bool = False) -> None:
        nonlocal saved_count
        keep = []
        for fut, line in pending:
            if wait or fut.done():
                fut.result()  # raises if ffmpeg failed
                state[line["id"]] = {"hash": line["hash"], "voice": line["voice"], "text": line["text"]}
                saved_count += 1
            else:
                keep.append((fut, line))
        pending[:] = keep
        STATE_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")

    for v in sorted(prompts):
        # Similar lengths in a batch, so short lines don't wait for long ones.
        group = sorted((l for l in todo if l["voice"] == v), key=lambda l: len(l["text"]), reverse=True)
        i = 0
        while i < len(group):
            chunk = group[i : i + args.batch]
            t0 = time.perf_counter()
            wavs, sr, args.batch = clone_batch(model, [l["text"] for l in chunk], lang, prompts[v], args.batch)
            dt = time.perf_counter() - t0
            cap = frame_cap([l["text"] for l in chunk])
            secs = 0.0
            for line, wav in zip(chunk, wavs):
                secs += len(wav) / sr
                if len(wav) / sr >= 0.98 * cap / FRAMES_PER_SECOND:
                    maybe_cut.append(line["id"])
                pending.append((pool.submit(to_mp3, wav, sr, AUDIO / f"{line['id']}.mp3", args.bitrate), line))
            audio_secs += secs
            i += len(chunk)
            sent += len(chunk)
            collect()
            print(
                f"  {sent}/{total}  {v}: {len(chunk)} lines, {secs:.0f} s of audio in {dt:.1f} s "
                f"({secs / max(dt, 1e-6):.1f}x real time)",
                flush=True,
            )
    collect(wait=True)
    pool.shutdown()
    free(model)
    elapsed = time.perf_counter() - started
    print(
        f"Generated {saved_count} lines ({audio_secs / 60:.1f} min of audio) in {elapsed / 60:.1f} min, "
        f"{audio_secs / max(elapsed, 1e-6):.1f}x real time. Peak GPU memory {peak_memory_gb():.1f} GB."
    )
    if maybe_cut:
        print(f"These may be cut off at the length limit; listen to them: {', '.join(maybe_cut)}")

    # Remove audio for items that no longer exist.
    all_ids = {l["id"] for l in load_lines()}
    if not args.only:
        for old in sorted(set(state) - all_ids):
            (AUDIO / f"{old}.mp3").unlink(missing_ok=True)
            del state[old]
        STATE_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")

    print(f"Done: {saved_count} file(s) in public/audio/. Listen to a few, then commit and push.")
    if args.check:
        run_check(todo, args.check_threshold)


if __name__ == "__main__":
    main()
