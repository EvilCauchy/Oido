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
import difflib
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CONTENT = ROOT / "content"
AUDIO = ROOT / "public" / "audio"
VOICES_DIR = HERE / "voices"
STATE_FILE = HERE / "generated.json"
REPORT_FILE = HERE / "check-report.txt"
LOG_FILE = HERE / "last-run.log"

# Bump to regenerate everything (e.g. after changing the mp3 settings below).
PIPELINE_VERSION = 1

# Trim silence at both ends, even out loudness, add a short lead-in so iOS
# doesn't clip the first syllable, and encode as small mono mp3.
FFMPEG_FILTER = (
    "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,"
    "areverse,"
    "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,"
    "areverse,"
    "loudnorm=I=-16:TP=-1.5:LRA=11,"
    "adelay=120:all=1,"
    "apad=pad_dur=0.2"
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
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", str(raw), "-af", FFMPEG_FILTER,
             "-ac", "1", "-ar", "24000", "-b:a", bitrate, str(out)],
            check=True,
        )


def load_model(name: str, attn: str):
    import torch
    from qwen_tts import Qwen3TTSModel

    kwargs = {"device_map": "cuda:0", "dtype": torch.bfloat16}
    if attn != "auto":
        kwargs["attn_implementation"] = attn
    print(f"Loading {name} …", flush=True)
    return Qwen3TTSModel.from_pretrained(name, **kwargs)


def free(model) -> None:
    import gc

    import torch

    del model
    gc.collect()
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


def run_check(lines: list[dict], threshold: float) -> None:
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        sys.exit("--check needs faster-whisper:  pip install faster-whisper")
    print("Checking with Whisper (large-v3) …", flush=True)
    model = WhisperModel("large-v3", device="cuda", compute_type="float16")
    flagged = []
    for line in lines:
        path = AUDIO / f"{line['id']}.mp3"
        if not path.exists():
            continue
        segments, _ = model.transcribe(str(path), language="es", beam_size=5)
        heard = " ".join(s.text for s in segments).strip()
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
    ap.add_argument("--batch", type=int, default=8, help="lines per GPU batch")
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
    needed = set(voices) if args.design_only else {l["voice"] for l in todo}
    missing = sorted(v for v in needed if not (VOICES_DIR / f"{v}.wav").exists())

    if args.dry_run:
        print(f"Voices to design: {', '.join(missing) or 'none'}")
        print(f"Lines to generate: {len(todo)}")
        for line in todo:
            print(f"  {line['id']:<28} {line['voice']:<8} {line['text']}")
        return

    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg not found. Install it and make sure it's on your PATH.")

    import numpy as np  # noqa: F401  (soundfile needs it)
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

    if not todo:
        print("Nothing to generate: every line is up to date.")
        if args.check:
            run_check(lines, args.check_threshold)
        return

    # 2. Clone each voice and speak the lines.
    model = load_model(f"Qwen/Qwen3-TTS-12Hz-{args.size}-Base", args.attn)
    lang = language_name(model, lang_wanted)
    prompts = {}
    for v in sorted({l["voice"] for l in todo}):
        wav, sr = sf.read(VOICES_DIR / f"{v}.wav", dtype="float32")
        if wav.ndim > 1:
            wav = wav.mean(axis=1)
        prompts[v] = model.create_voice_clone_prompt(ref_audio=(wav, sr), ref_text=voices[v]["ref_text"])

    total = len(todo)
    done = 0
    for v in sorted(prompts):
        group = [l for l in todo if l["voice"] == v]
        for i in range(0, len(group), args.batch):
            chunk = group[i : i + args.batch]
            wavs, sr = model.generate_voice_clone(
                text=[l["text"] for l in chunk],
                language=[lang] * len(chunk),
                voice_clone_prompt=prompts[v],
                max_new_tokens=2048,
            )
            for line, wav in zip(chunk, wavs):
                to_mp3(wav, sr, AUDIO / f"{line['id']}.mp3", args.bitrate)
                state[line["id"]] = {"hash": line["hash"], "voice": v, "text": line["text"]}
            done += len(chunk)
            STATE_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
            print(f"  {done}/{total}  ({v})", flush=True)
    free(model)

    # Remove audio for items that no longer exist.
    all_ids = {l["id"] for l in load_lines()}
    if not args.only:
        for old in sorted(set(state) - all_ids):
            (AUDIO / f"{old}.mp3").unlink(missing_ok=True)
            del state[old]
        STATE_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")

    print(f"Done: {done} file(s) in public/audio/. Listen to a few, then commit and push.")
    if args.check:
        run_check(todo, args.check_threshold)


if __name__ == "__main__":
    main()
