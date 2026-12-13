#!/usr/bin/env python3
"""Voice Lab: try out voices for the app's audio before generating everything.

Opens a page in your browser where you can:
  * design a voice from a description (accent, age, mood),
  * clone a voice from a recording (upload or record it there),
  * hear any line in several saved voices side by side,
  * choose the female and the male voices (every line is made in one of each).

Saved voices go to scripts/tts/voices/ and scripts/tts/voices.yaml, which is
exactly what generate_audio.py uses for the full batch.

    python scripts/tts/voice_lab.py          (or run.bat, option 5)

Set OIDO_LAB_FAKE=1 to try the page without a GPU (it plays beeps).
"""

from __future__ import annotations

import os
import re
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import generate_audio as ga  # noqa: E402

FAKE = os.environ.get("OIDO_LAB_FAKE") == "1"
VOICES_YAML = HERE / "voices.yaml"
LAB_LOG = HERE / "lab.log"
MAX_CLONE_SECONDS = 15
SPEAKER_ROLES = list(ga.GENDERS)
ROLE_LABELS = {"f": "Female voices", "m": "Male voices"}

ACCENTS = {
    "Madrid (standard Spain Spanish)": (
        "speaking Castilian Spanish from Madrid, Spain, with a clear peninsular accent "
        '("z" and "ce/ci" pronounced like English "th")'
    ),
    "Barcelona (Spanish with a light Catalan accent)": (
        "a native of Barcelona speaking Spanish with a light Catalan accent: clear vowels, "
        'a dark "l", "z" and "ce/ci" pronounced like English "th"'
    ),
    "Seville (Andalusian)": (
        "speaking Andalusian Spanish from Seville, Spain: relaxed, dropping some final 's' sounds, fast and warm"
    ),
    "Northern Spain (Bilbao)": "speaking Spanish from the Basque Country, Spain, with a firm, clear peninsular accent",
    "Latin American (for contrast)": "speaking neutral Latin American Spanish (seseo: 'z' pronounced like 's')",
}

DEFAULT_DESCRIPTION = (
    "A woman in her thirties, {accent}. Friendly and relaxed, like a regular customer at a busy bar. "
    "Natural conversational speed."
)
DEFAULT_SAMPLE = "Hola, buenas. ¿Me pones un café con leche y una tostada con tomate? Y la cuenta cuando puedas."


# ---------------------------------------------------------------------------
# voices.yaml, kept with its comments
# ---------------------------------------------------------------------------


def yaml_rt():
    from ruamel.yaml import YAML

    y = YAML()
    y.preserve_quotes = True
    y.width = 4096
    return y


def load_cfg():
    with VOICES_YAML.open(encoding="utf-8") as fh:
        return yaml_rt().load(fh)


def save_cfg(cfg) -> None:
    with VOICES_YAML.open("w", encoding="utf-8") as fh:
        yaml_rt().dump(cfg, fh)


def voice_names() -> list[str]:
    return list(load_cfg()["voices"].keys())


def playable_voices() -> list[str]:
    """Voices that have a saved voice file, so they can speak."""
    return [v for v in voice_names() if (ga.VOICES_DIR / f"{v}.wav").exists()]


def voice_table() -> list[list[str]]:
    cfg = load_cfg()
    rows = []
    for name, v in cfg["voices"].items():
        kind = "cloned" if v.get("source") == "clone" else "designed"
        has_wav = "yes" if (ga.VOICES_DIR / f"{name}.wav").exists() else "not yet"
        roles = [ga.GENDER_NAMES.get(g, g) for g, vs in cfg["genders"].items() if name in (vs or [])]
        rows.append([name, kind, has_wav, ", ".join(roles) or "-"])
    return rows


# ---------------------------------------------------------------------------
# Models (loaded on first use, then kept)
# ---------------------------------------------------------------------------


_models: dict = {}
_prompts: dict = {}


def model(kind: str):
    if kind not in _models:
        name = {
            "design": "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign",
            "base": "Qwen/Qwen3-TTS-12Hz-1.7B-Base",
        }[kind]
        _models[kind] = ga.load_model(name, os.environ.get("OIDO_ATTN", "sdpa"))
    return _models[kind]


def language(kind: str) -> str:
    return ga.language_name(model(kind), str(load_cfg().get("language", "Spanish")))


def clone_prompt(name: str):
    path = ga.VOICES_DIR / f"{name}.wav"
    key = (name, ga.file_sha(path))
    if key not in _prompts:
        wav, sr = sf.read(path, dtype="float32")
        if wav.ndim > 1:
            wav = wav.mean(axis=1)
        ref_text = ga.ref_text(name, load_cfg()["voices"][name])
        _prompts[key] = model("base").create_voice_clone_prompt(ref_audio=(wav, sr), ref_text=ref_text)
    return _prompts[key]


def speak_many(names: list[str], text: str):
    """One line in several voices, generated together in a single batch."""
    items = []
    for name in names:
        items.extend(clone_prompt(name))
    n = len(names)
    wavs, sr = model("base").generate_voice_clone(
        text=[text] * n, language=[language("base")] * n, voice_clone_prompt=items,
        max_new_tokens=ga.frame_cap([text]),
    )
    return [(sr, np.asarray(w, dtype=np.float32)) for w in wavs]


_whisper = ga.Whisper()


def transcribe(path: str) -> str:
    return _whisper.transcribe(path)


# ---------------------------------------------------------------------------
# Actions
# ---------------------------------------------------------------------------

NAME_RE = re.compile(r"^[a-z][a-z0-9_-]{1,30}$")


def check_name(name: str, overwrite: bool) -> str:
    name = (name or "").strip().lower()
    if not NAME_RE.match(name):
        raise ValueError("Use a short name in lowercase letters, like 'lucia' or 'manager-2'.")
    if name in voice_names() and not overwrite:
        raise ValueError(f"There's already a voice called '{name}'. Tick 'Replace it' or choose another name.")
    return name


def as_mono(audio) -> tuple[int, np.ndarray]:
    sr, data = audio
    data = np.asarray(data)
    if data.dtype.kind == "i":
        data = data.astype(np.float32) / np.iinfo(data.dtype).max
    if data.ndim > 1:
        data = data.mean(axis=1)
    return int(sr), data.astype(np.float32)


DESIGN_OPTIONS = 3


def design(description: str, sample: str):
    """Three different voices for the same description, generated together."""
    if not description.strip() or not sample.strip():
        raise ValueError("Write a description and a sample sentence first.")
    n = DESIGN_OPTIONS
    wavs, sr = model("design").generate_voice_design(
        text=[sample.strip()] * n, language=[language("design")] * n, instruct=[" ".join(description.split())] * n,
        max_new_tokens=ga.frame_cap([sample.strip()]),
    )
    options = [(sr, np.asarray(w, dtype=np.float32)) for w in wavs]
    return (*options, options)


def save_designed(options, choice: str, description: str, sample: str, name: str, overwrite: bool):
    if not options:
        raise ValueError("Generate voices first, then save the one you like.")
    audio = options[int(choice) - 1]
    name = check_name(name, overwrite)
    sr, data = as_mono(audio)
    ga.VOICES_DIR.mkdir(parents=True, exist_ok=True)
    sf.write(ga.VOICES_DIR / f"{name}.wav", data, sr)
    cfg = load_cfg()
    cfg["voices"][name] = {"instruct": " ".join(description.split()), "ref_text": sample.strip()}
    save_cfg(cfg)
    return f"Saved '{name}'. It's now available in the other tabs and for the batch.", voice_table()


def accent_text(accent: str) -> str:
    return DEFAULT_DESCRIPTION.format(accent=ACCENTS.get(accent, ACCENTS["Madrid (standard Spain Spanish)"]))


def trim(audio):
    sr, data = as_mono(audio)
    cut = data[: sr * MAX_CLONE_SECONDS]
    note = f"Using the first {MAX_CLONE_SECONDS} seconds." if len(data) > len(cut) else ""
    return sr, cut, note


def do_transcribe(audio):
    if audio is None:
        raise ValueError("Upload or record a sample first.")
    sr, data, note = trim(audio)
    tmp = HERE / "_lab_sample.wav"
    sf.write(tmp, data, sr)
    try:
        text = transcribe(str(tmp))
    finally:
        tmp.unlink(missing_ok=True)
    return text, ("Check the transcript matches the recording exactly. " + note).strip()


CLONE_TAKES = 3


def try_clone(audio, transcript: str, test_line: str):
    """Three takes of the test line in the cloned voice, generated together in one batch."""
    if audio is None or not transcript.strip():
        raise ValueError("Add a recording and its exact transcript first.")
    sr, data, _ = trim(audio)
    prompt = model("base").create_voice_clone_prompt(ref_audio=(data, sr), ref_text=transcript.strip())
    line = test_line.strip() or DEFAULT_SAMPLE
    n = CLONE_TAKES
    wavs, out_sr = model("base").generate_voice_clone(
        text=[line] * n, language=[language("base")] * n, voice_clone_prompt=list(prompt) * n,
        max_new_tokens=ga.frame_cap([line]),
    )
    takes = [(out_sr, np.asarray(w, dtype=np.float32)) for w in wavs]
    return (*takes, {"takes": takes, "line": line})


def save_clone(audio, transcript: str, name: str, note: str, consent: bool, overwrite: bool, what: str, tried):
    """Saves the recording itself, or one of the takes (then the test line becomes the voice's reference text)."""
    if not consent:
        raise ValueError("Tick the box confirming the speaker agreed to their voice being used.")
    if what.startswith("Take"):
        if not tried:
            raise ValueError("Press 'Try the cloned voice' first, then save the take you like.")
        sr, data = as_mono(tried["takes"][int(what.split()[-1]) - 1])
        ref_text = tried["line"]
    else:
        if audio is None or not transcript.strip():
            raise ValueError("Add a recording and its exact transcript first.")
        sr, data, _ = trim(audio)
        ref_text = transcript.strip()
    name = check_name(name, overwrite)
    ga.VOICES_DIR.mkdir(parents=True, exist_ok=True)
    sf.write(ga.VOICES_DIR / f"{name}.wav", data, sr)
    cfg = load_cfg()
    # The transcript stays next to the recording, out of git; voices.yaml is public.
    (ga.VOICES_DIR / f"{name}.txt").write_text(ref_text + "\n", encoding="utf-8")
    entry = {"source": "clone"}
    if note.strip():
        entry["note"] = note.strip()
    cfg["voices"][name] = entry
    save_cfg(cfg)
    return f"Saved '{name}' ({what.lower()}) in scripts/tts/voices/{name}.wav (kept on this laptop, not committed).", voice_table()


MAX_COMPARE = 6


def app_lines() -> list[str]:
    return [f"{l['id']}: {l['text']}" for l in ga.load_lines()]


def compare(selected: list[str], text: str, picked_line: str):
    line = (text or "").strip()
    if not line and picked_line:
        line = picked_line.split(": ", 1)[1]
    if not line:
        raise ValueError("Type a line or pick one from the app.")
    if not selected:
        raise ValueError("Tick at least one voice.")
    names = selected[:MAX_COMPARE]
    for name in names:
        if not (ga.VOICES_DIR / f"{name}.wav").exists():
            raise ValueError(f"'{name}' has no voice file yet. Design it first (or run 'Design the voices').")
    return list(zip(names, speak_many(names, line)))


def save_roles(*chosen):
    cfg = load_cfg()
    for role, voices in zip(SPEAKER_ROLES, chosen):
        if not voices:
            raise ValueError(f"Pick at least one voice for: {ROLE_LABELS[role]}.")
        cfg["genders"][role] = list(voices)
    save_cfg(cfg)
    counts: dict[str, int] = {}
    plain = {k: list(v) for k, v in cfg["genders"].items()}
    for line in ga.expand(ga.load_lines(), plain):
        counts[line["voice"]] = counts.get(line["voice"], 0) + 1
    summary = ", ".join(f"{v}: {n} lines" for v, n in sorted(counts.items()))
    return f"Saved. {summary}. Run the batch to generate any lines whose voice changed.", voice_table()


# ---------------------------------------------------------------------------
# Page
# ---------------------------------------------------------------------------


def build():
    import gradio as gr

    def safe(fn):
        """Shows problems as a message on the page, and logs unexpected ones to lab.log."""

        def wrapped(*a):
            try:
                return fn(*a)
            except ValueError as e:
                raise gr.Error(str(e))
            except Exception as e:  # noqa: BLE001
                import datetime
                import traceback

                with LAB_LOG.open("a", encoding="utf-8") as fh:
                    fh.write(f"\n--- {datetime.datetime.now():%Y-%m-%d %H:%M:%S} {fn.__name__}\n")
                    fh.write(traceback.format_exc())
                raise gr.Error(f"{type(e).__name__}: {e} (details in scripts/tts/lab.log)")

        return wrapped

    with gr.Blocks(title="Oído Voice Lab") as app:
        gr.Markdown(
            "# Oído Voice Lab\n"
            "Design or clone voices, compare them, and choose who speaks what. "
            "Everything you save is used the next time you generate the app's audio."
        )
        table = gr.Dataframe(
            value=voice_table(), headers=["Voice", "Kind", "Voice file", "Speaks for"], interactive=False,
            label="Saved voices",
        )

        with gr.Tab("Design a voice"):
            gr.Markdown(
                f"Describe the voice in English. Each press of **Generate** gives {DESIGN_OPTIONS} different voices "
                "at once; save the one you like. The sample sentence becomes the voice's reference, so make it "
                "typical of what this voice will say."
            )
            accent = gr.Dropdown(list(ACCENTS), value=list(ACCENTS)[0], label="Start from an accent")
            description = gr.Textbox(value=accent_text(list(ACCENTS)[0]), lines=4, label="Description")
            sample = gr.Textbox(value=DEFAULT_SAMPLE, lines=2, label="Sample sentence (Spanish)")
            gen = gr.Button("Generate", variant="primary")
            with gr.Row():
                designed = [
                    gr.Audio(label=f"Option {k + 1}", type="numpy", interactive=False) for k in range(DESIGN_OPTIONS)
                ]
            last = gr.State(None)
            choice = gr.Radio([str(k + 1) for k in range(DESIGN_OPTIONS)], value="1", label="Option to save")
            with gr.Row():
                d_name = gr.Textbox(label="Save as (name)", placeholder="e.g. lucia")
                d_over = gr.Checkbox(label="Replace it if the name exists")
            d_save = gr.Button("Save this voice")
            d_msg = gr.Markdown()
            accent.change(accent_text, accent, description)
            gen.click(safe(design), [description, sample], [*designed, last])
            d_save.click(safe(save_designed), [last, choice, description, sample, d_name, d_over], [d_msg, table])

        with gr.Tab("Clone a recording"):
            gr.Markdown(
                f"Upload or record 5 to {MAX_CLONE_SECONDS} seconds of one person speaking Spanish clearly, "
                "with no music or background noise. Only use a voice whose owner agreed to it."
            )
            rec = gr.Audio(sources=["upload", "microphone"], type="numpy", label="Recording")
            tr_btn = gr.Button("Transcribe it")
            transcript = gr.Textbox(lines=2, label="Exact transcript of the recording")
            tr_note = gr.Markdown()
            test_line = gr.Textbox(value="¿Qué os pongo? ¿Para tomar aquí o para llevar?", label="Test line")
            c_try = gr.Button("Try the cloned voice", variant="primary")
            gr.Markdown(
                f"Each press gives {CLONE_TAKES} takes of the test line. Save the recording itself, or the take "
                "you like best: a saved take becomes the voice, with the test line as its reference text."
            )
            with gr.Row():
                c_out = [
                    gr.Audio(label=f"Take {k + 1}", type="numpy", interactive=False) for k in range(CLONE_TAKES)
                ]
            c_last = gr.State(None)
            c_pick = gr.Radio(
                ["Recording"] + [f"Take {k + 1}" for k in range(CLONE_TAKES)], value="Recording", label="What to save"
            )
            with gr.Row():
                c_name = gr.Textbox(label="Save as (name)", placeholder="e.g. ana")
                c_note = gr.Textbox(label="Note (who it is, optional)")
            with gr.Row():
                consent = gr.Checkbox(label="The speaker agreed to their voice being used in this app")
                c_over = gr.Checkbox(label="Replace it if the name exists")
            c_save = gr.Button("Save this voice")
            c_msg = gr.Markdown()
            tr_btn.click(safe(do_transcribe), rec, [transcript, tr_note])
            c_try.click(safe(try_clone), [rec, transcript, test_line], [*c_out, c_last])
            c_save.click(
                safe(save_clone), [rec, transcript, c_name, c_note, consent, c_over, c_pick, c_last], [c_msg, table]
            )

        with gr.Tab("Compare voices"):
            gr.Markdown(
                "Hear the same line in several saved voices. Voices without a voice file yet don't appear here: "
                "design them first, or run 'Design the voices' from run.bat."
            )
            pick = gr.CheckboxGroup(playable_voices(), value=playable_voices()[:3], label="Voices")
            refresh = gr.Button("Refresh the list of voices", size="sm")
            from_app = gr.Dropdown(app_lines(), label="Pick a line from the app", value=None)
            own = gr.Textbox(label="…or type your own line (Spanish)")
            cmp_btn = gr.Button("Play in each voice", variant="primary")
            players = [gr.Audio(visible=False, type="numpy", interactive=False) for _ in range(MAX_COMPARE)]

            def run_compare(selected, text, picked):
                results = safe(compare)(selected, text, picked)
                out = []
                for i in range(MAX_COMPARE):
                    if i < len(results):
                        name, audio = results[i]
                        out.append(gr.Audio(value=audio, label=name, visible=True))
                    else:
                        out.append(gr.Audio(value=None, visible=False))
                return out

            cmp_btn.click(run_compare, [pick, own, from_app], players)
            refresh.click(lambda: gr.CheckboxGroup(choices=playable_voices()), None, pick)

        with gr.Tab("Female and male voices"):
            gr.Markdown(
                "Every line is made twice, once in a female voice and once in a male voice, and she can switch "
                "between them in the app. With several voices per group, the lines are shared out among them "
                "(a line always keeps the same voice)."
            )
            cfg = load_cfg()
            pickers = [
                gr.Dropdown(
                    voice_names(), value=list(cfg["genders"].get(role) or []), multiselect=True,
                    label=ROLE_LABELS[role],
                )
                for role in SPEAKER_ROLES
            ]
            r_save = gr.Button("Save", variant="primary")
            r_msg = gr.Markdown()
            r_refresh = gr.Button("Refresh the list of voices", size="sm")
            r_save.click(safe(save_roles), pickers, [r_msg, table])
            r_refresh.click(
                lambda: [gr.Dropdown(choices=voice_names()) for _ in SPEAKER_ROLES], None, pickers
            )

    return app


def main() -> None:
    app = build()
    app.queue(default_concurrency_limit=1)
    app.launch(inbrowser=not FAKE, server_name="127.0.0.1")


if __name__ == "__main__":
    main()
