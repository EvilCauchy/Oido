"""Makes content/words/verbs.yaml: the verb tables shown in the app.

It reads every verb in content/words/lexicon.yaml and conjugates it with
verbecc (https://github.com/bretttolbert/verbecc). Run it after adding a verb:

    pip install verbecc pyyaml
    python scripts/words/make_verbs.py

It also checks that every verb form named in lexicon.yaml (for example
"pones: presente, tú") matches the table, and stops if one does not.
"""

import json
import logging
import sys
import unicodedata
from pathlib import Path

import yaml

logging.disable(logging.CRITICAL)
from verbecc import CompleteConjugator  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
LEXICON = ROOT / "content" / "words" / "lexicon.yaml"
OUT = ROOT / "content" / "words" / "verbs.yaml"

PERSONS = ["yo", "tú", "él", "nosotros", "vosotros", "ellos"]
IMPERATIVE = ["tú", "usted", "vosotros", "ustedes"]
INDICATIVE = {
    "presente": "presente",
    "perfecto": "pretérito-perfecto-compuesto",
    "indefinido": "pretérito-perfecto-simple",
    "imperfecto": "pretérito-imperfecto",
    "futuro": "futuro",
}
PERSON_KEY = {"usted": "él", "ustedes": "ellos"}
HABER = ["he", "has", "ha", "hemos", "habéis", "han"]

# Mistakes in verbecc's data, found by checking every table by hand (Dec 2026).
FIXES = {
    "atender": {"participio": "atendido"},
    "incluir": {"participio": "incluido"},
    # As a helper verb: él ha hecho. "Hay" (there is) is shown in the word popup.
    "haber": {"presente": HABER, "imperativo": [], "perfecto": []},
}

REGULAR = {
    "ar": (["o", "as", "a", "amos", "áis", "an"], ["a", "e", "ad", "en"],
           ["é", "aste", "ó", "amos", "asteis", "aron"], ["aba", "abas", "aba", "ábamos", "abais", "aban"], "ando", "ado"),
    "er": (["o", "es", "e", "emos", "éis", "en"], ["e", "a", "ed", "an"],
           ["í", "iste", "ió", "imos", "isteis", "ieron"], ["ía", "ías", "ía", "íamos", "íais", "ían"], "iendo", "ido"),
    "ir": (["o", "es", "e", "imos", "ís", "en"], ["e", "a", "id", "an"],
           ["í", "iste", "ió", "imos", "isteis", "ieron"], ["ía", "ías", "ía", "íamos", "íais", "ían"], "iendo", "ido"),
}


def regular_table(verb: str) -> dict:
    """For a fully regular verb with no spelling change (used when verbecc fails)."""
    stem, (pres, imp, ind, impf, ger, part) = verb[:-2], REGULAR[verb[-2:]]
    return {
        "presente": [stem + e for e in pres],
        "imperativo": [stem + e for e in imp],
        "perfecto": [f"{h} {stem}{part}" for h in HABER],
        "indefinido": [stem + e for e in ind],
        "imperfecto": [stem + e for e in impf],
        "gerundio": stem + ger,
        "participio": stem + part,
    }


def strip_pronoun(text: str, pronoun: str) -> str:
    return text[len(pronoun) + 1 :] if text.startswith(pronoun + " ") else text


def by_person(rows, persons):
    out = {}
    for row in rows:
        if row.get("pr") in persons and row["pr"] not in out:
            out[row["pr"]] = strip_pronoun(row["c"][0], row["pr"])
    return [out[p] for p in persons]


def plain(text: str) -> str:
    """Lowercase without accents, so pon + me = ponme matches 'pon'."""
    return "".join(c for c in unicodedata.normalize("NFD", text.lower()) if unicodedata.category(c) != "Mn")


def main() -> int:
    lexicon = yaml.safe_load(LEXICON.read_text(encoding="utf-8"))
    verbs = sorted(k for k, v in lexicon["lemmas"].items() if v.get("pos") == "verb")
    cg = CompleteConjugator(lang="es")
    tables, full, problems = {}, {}, []
    for verb in verbs:
        try:
            conj = json.loads(cg.conjugate(verb).to_json())
        except Exception as e:  # verbecc fails on a few verbs
            info = lexicon["lemmas"][verb]
            if info.get("irr") or info.get("stem") or verb[-3] in "cgz":
                problems.append(f"{verb}: verbecc failed ({e!r}); write its table by hand")
                continue
            tables[verb] = regular_table(verb)
            full[verb] = {
                "presente": dict(zip(PERSONS, tables[verb]["presente"])),
                "imperativo": dict(zip(IMPERATIVE, tables[verb]["imperativo"])),
            }
            continue
        if conj["verb"].get("predicted"):
            problems.append(f"{verb}: verbecc guessed this verb; check its table by hand")
        moods = conj["moods"]
        ind = moods["indicativo"]
        imp = moods["imperativo"]["afirmativo"]
        table = {name: by_person(ind[key], PERSONS) for name, key in INDICATIVE.items() if name != "futuro"}
        table = {
            "presente": table["presente"],
            "imperativo": by_person(imp, IMPERATIVE),
            "perfecto": table["perfecto"],
            "indefinido": table["indefinido"],
            "imperfecto": table["imperfecto"],
            "gerundio": moods["gerundio"]["gerundio"][0]["c"][0],
            "participio": moods["participo"]["participo"][0]["c"][0],
        }
        fix = FIXES.get(verb, {})
        table.update(fix)
        if "participio" in fix:
            table["perfecto"] = [f"{h} {fix['participio']}" for h in HABER]
        tables[verb] = table
        full[verb] = {
            **{name: dict(zip(PERSONS, by_person(ind[key], PERSONS))) for name, key in INDICATIVE.items()},
            "subjuntivo": dict(zip(PERSONS, by_person(moods["subjuntivo"]["presente"], PERSONS))),
            "condicional": dict(zip(PERSONS, by_person(moods["condicional"]["presente"], PERSONS))),
            "imperativo": dict(zip(IMPERATIVE, table["imperativo"])),
        }
        if "presente" in fix:
            full[verb]["presente"] = dict(zip(PERSONS, fix["presente"]))

    # Check the forms named in lexicon.yaml against the tables.
    checks = dict(lexicon.get("forms", {}))
    for card, words in (lexicon.get("cards") or {}).items():
        for word, entry in words.items():
            if entry.get("tense"):
                base = checks.get(word.split("#")[0], {})
                checks[f"{card}:{word}"] = {**base, **entry, "_word": word.split("#")[0]}
    for word, f in checks.items():
        verb, tense = f.get("of"), f.get("tense")
        if verb not in tables or not tense:
            continue
        written = f.get("_word", word)
        shown = f["parts"].split("+")[0].strip() if f.get("parts") else written
        if tense == "infinitivo":
            expected = verb
        elif tense == "gerundio":
            expected = tables[verb]["gerundio"]
        elif tense == "participio":
            expected = tables[verb]["participio"]
            if f.get("g") == "f":
                expected = expected[:-1] + "a"
        else:
            person = f.get("person")
            if tense == "imperativo":
                expected = full[verb]["imperativo"].get(person)
            else:
                person = PERSON_KEY.get(person, person) or "él"
                expected = full[verb].get(tense, {}).get(person)
        if expected is None or plain(expected) != plain(shown):
            problems.append(f"{word}: says {verb}, {tense} {f.get('person', '')}, but that form is '{expected}'")

    header = (
        "# Verb tables for the Verbs screen. Made by scripts/words/make_verbs.py from\n"
        "# the verbs in lexicon.yaml; run it again after adding a verb.\n"
        "# presente, perfecto, indefinido, imperfecto: yo, tú, él/ella/usted,\n"
        "#   nosotros, vosotros, ellos/ellas/ustedes\n"
        "# imperativo: tú, usted, vosotros, ustedes\n\n"
    )
    body = yaml.safe_dump(tables, allow_unicode=True, sort_keys=True, width=200, default_flow_style=None)
    OUT.write_text(header + body, encoding="utf-8")
    print(f"Wrote {len(tables)} verbs to {OUT.relative_to(ROOT)}")
    for p in problems:
        print("  - " + p)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
