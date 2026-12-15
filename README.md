# Oído

Hospitality Spanish for Barcelona: a phone web app with listening and reading practice, an order-pad drill, and shared progress between learner and teacher.

Live at **https://evilcauchy.github.io/Oido/** once GitHub Pages is switched on (setup step 4 below).

## What's in it

- **Listen** and **Read** sessions with spaced repetition (FSRS). Each item is tracked separately for reading and listening, so a word she can read but doesn't catch by ear stays visible.
- **Sort a pack**: a quick know / not sure / new pass, so she isn't drilled on what she already knows.
- **Mastered**: hides an item from reading practice. It still appears in listening, and gets a spot check after 60 days (then 120, 240…). A miss puts it back into practice.
- **Take the order**: hear a customer order and write the ticket. Three levels, graded line by line. It also has a read-only mode for when she can't use sound.
- **Notes**: she writes down what she heard and didn't understand ("I heard something"), or asks for a word or phrase she wants to learn ("I want to learn…"). Both appear on the Teacher tab, where you write an answer she sees in her Notes and can mark it as added to the app.
- **Ask**: a floating Ask button on every practice screen (Listen, Read, Sort, Take the order). Her question is saved as a note with the card or order attached, shows on the Teacher tab as "Question about …", and your answer appears in her Notes.
- **Progress**: streak, daily activity, how much she's remembering, pack progress, most-missed items, and "known on paper, missed by ear". She sees her own page, and the **Teacher** tab shows you hers.
- **Works offline.** Progress is saved on the phone first and synced to Supabase when there's a connection.

## Setup (once)

1. **Supabase database.** Open your project, go to **SQL Editor > New query**, paste all of [`supabase/setup.sql`](supabase/setup.sql) and press **Run**.
2. **Users.** Go to **Authentication > Users > Add user > Create new user**. Create one user for you and one for her, each with an email and a password, and tick **Auto Confirm User**.
3. **Make yourself the teacher.** Back in the SQL Editor, run the two `update` lines at the bottom of `setup.sql` with the real emails and names filled in. The names the app uses for her and for you ("Hola, Karen", "Ask Jorge") are set in `src/config.ts`.
4. **Turn off public sign-ups**, so nobody else can register. In Supabase, open **Authentication > Sign In / Providers** and switch off **Allow new users to sign up**. Menu names in Supabase change from time to time; look for the sign-up setting under Authentication.
5. **GitHub Pages.** In the repo, open **Settings > Pages** and set **Source** to **GitHub Actions**. Then open the **Actions** tab and re-run the latest **Deploy** run, or push any change.
6. **On her iPhone,** follow the install guide (Safari, then Add to Home Screen, then sign in from the icon). In short: open the site in Safari, tap **Share > Add to Home Screen**, and open it from there. Home-screen apps keep their data. A site that's only opened in Safari can lose stored data after a week of not being used.

## Editing content

All content is in [`content/`](content/), one YAML file per pack. You can edit it in GitHub's web editor (press `.` on the repo page, or the pencil icon on a file). Every commit rebuilds the site within a couple of minutes, and her phone shows **Update** the next time she opens the app.

```yaml
  - id: cb-cortado              # never change an id once it's live: progress is saved against it
    es: "Un {cortado}, por favor."   # {braces} mark the key word for fill-the-gap cards
    en: "An espresso with a splash of milk, please."
    speaker: customer           # you, customer, manager, kitchen, colleague, interviewer,
                                # pharmacist, doctor, receptionist, shop, sign, menu
    priority: 1                 # 1 = learn first, 2 = normal (default), 3 = later
    note: "Optional tip shown after the answer."
```

- **Fixing text** (spelling, a better translation): just edit `es` / `en`. Progress is kept.
- **Removing an item**: delete it. Old progress for it is ignored.
- **A new pack**: copy a file, change its `id`, `title`, `description` and `order`, and pick an `icon` (chat, coffee, plate, card, chef, briefcase, sign, cross, bag; new pictures go in `src/components/PackIcon.tsx`). Add `optional: true` for a pack about life outside work: it starts switched off and is listed under "Life outside work" until she turns it on. Lesson packs work the same way, for example `content/10-lesson-dec-20.yaml`.
- **Catalan reading items** use `ca:` for the Catalan, plus `es:` and `en:` for the answer. They never appear in listening.
- **Order-pad drill**: `content/comanda.yaml` has the menu, the extras, and the orders.
- **Numbers by ear**: `content/numbers.yaml` is made by `node scripts/numbers/make_numbers.mjs`; change the sentences there, run it, and commit both. Ids are `nu-<template>-<number>`, so never rename a live template.
- **Word help** (tap a word on a Read card, and the Verbs list under Packs) comes from `content/words/lexicon.yaml`: one entry per base word (meaning, gender, irregular), the forms that point back to it (`pones: { of: poner, tense: presente, person: tú }`), and per-card fixes when a word means something special in one card. A new word in a card shows a warning in the build until it has an entry. Verb tables are in `content/words/verbs.yaml`, made by `scripts/words/make_verbs.py` (Python with the `verbecc` package): run it again after adding a verb to the lexicon.
- If you make a mistake (a duplicate id, a missing field, an unclosed brace), the **Deploy** run fails with a message naming the file and item, and the live app stays on the last good version.

## Audio

Without audio files, the app uses the iPhone's built-in Spanish (Spain) voice. Settings has a voice picker and speed control, plus a tip for downloading a better "Enhanced" voice.

Recorded lines go in `public/audio/`, two per item or order id: a female voice and a male voice (for example `cb-cortado.f.mp3` and `cb-cortado.m.mp3`). Settings > Recorded voice picks Female, Male or Mix (alternating card by card), and each card has a button to replay the line in the other voice. If a line has only one voice the app plays that one; a plain `<id>.mp3` also still works. Without any file it falls back to the phone's voice. The app downloads all the audio in the background after it starts (not as part of an update, so updates stay small), and then it plays offline.

To generate them all with Qwen3-TTS on your own GPU, see [`scripts/tts/README.md`](scripts/tts/README.md).

## Running locally

```sh
npm install
npm run dev        # http://localhost:5173
npm run build      # content check + type check + tests + production build
```

Add `?demo` to the address (for example `http://localhost:5173/?demo`) to try the app without an account. Nothing is saved online in demo mode. Open Settings > Sign out to leave it.

## Keeping the free database awake

Supabase pauses free projects after about a week of low activity. Daily use prevents that, and the **Keep database awake** workflow also pings it every three days. GitHub stops scheduled workflows in a repo that has had no commits for 60 days. If that happens, the Actions tab shows a button to turn it back on. If the project does get paused, open the Supabase dashboard and press **Resume project**. Nothing is lost, and the app keeps working offline until it's back.

## Structure

```
content/          the Spanish: one YAML file per pack, plus comanda.yaml and numbers.yaml
scripts/          build-content.mjs checks and compiles content
src/lib/          scheduling, sessions, sync, speech, stats (no UI)
src/screens/      one file per screen
supabase/         setup.sql: tables and access rules
tests/            unit tests for scheduling, grading and stats
```
