import { useEffect, useState } from 'preact/hooks';
import { route } from '../lib/router';
import { addCapture, captures } from '../lib/store';
import { syncNow } from '../lib/sync';
import { relativeTime } from '../lib/time';
import type { CaptureKind, CaptureRec } from '../lib/types';
import { aboutText } from '../lib/content';
import { TEACHER_NAME } from '../config';
import { about as aboutMe, hasAnswers } from '../lib/about';
import { Next, Person } from '../components/icons';
import { answeredSince, markNotesSeen, notesSeenAt } from '../lib/updates';

const PLACES: Record<CaptureKind, string[]> = {
  heard: ['At work', 'Interview', 'Shop or café', 'Street', 'Other'],
  request: ['At work', 'Interview', 'Daily life', 'Other'],
};

/** What she sees as the status of a note. */
export function noteStatus(c: CaptureRec): string {
  if (!c.synced) return 'Not sent yet';
  if (c.status === 'added') return 'In the app';
  if (c.status === 'dismissed') return c.adminNote ? 'Answered' : 'Seen';
  return 'Sent';
}

function NoteForm({ kind }: { kind: CaptureKind }) {
  const [text, setText] = useState('');
  const [guess, setGuess] = useState('');
  const [place, setPlace] = useState(PLACES[kind][0]);
  const [saved, setSaved] = useState(false);

  const save = async (e: Event) => {
    e.preventDefault();
    if (!text.trim()) return;
    await addCapture({ kind, text, context: place, guess: kind === 'heard' ? guess : undefined });
    setText('');
    setGuess('');
    setSaved(true);
    void syncNow();
  };

  const heard = kind === 'heard';
  return (
    <form class="stack" style={{ marginTop: '20px' }} onSubmit={save}>
      <p class="muted">
        {heard
          ? "Write what you heard or saw, as best you can. Spelling doesn't matter."
          : 'A word, a phrase, or a situation. Write it in English, Japanese or Spanish.'}
      </p>
      <label class="field">
        <span>{heard ? 'What did you hear or see?' : 'What do you want to be able to say or understand?'}</span>
        <textarea
          class="input"
          value={text}
          onInput={(e) => {
            setText(e.currentTarget.value);
            setSaved(false);
          }}
          placeholder={heard ? 'me pones un cortado de…' : 'How do I say "the card machine isn’t working"?'}
          required
        />
      </label>
      <div class="field">
        <span>{heard ? 'Where?' : 'Where would you use it?'}</span>
        <div class="segmented" role="group" aria-label="Where">
          {PLACES[kind].map((c) => (
            <button type="button" aria-pressed={place === c} onClick={() => setPlace(c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
      {heard && (
        <label class="field">
          <span>What do you think it meant? (optional)</span>
          <input class="input" value={guess} onInput={(e) => setGuess(e.currentTarget.value)} />
        </label>
      )}
      <button class="btn block" type="submit" disabled={!text.trim()}>
        {heard ? 'Send' : 'Ask'}
      </button>
      {saved && (
        <p class="notice">
          Got it! It's sent as soon as you're online, and the answer will show up below.
        </p>
      )}
    </form>
  );
}

function NoteItem({ c, fresh }: { c: CaptureRec; fresh?: boolean }) {
  const about = aboutText(c.context);
  return (
    <li class="list-row" style={{ alignItems: 'flex-start' }}>
      <span class="grow">
        <span lang={c.kind === 'heard' ? 'es' : undefined}>{c.text}</span>
        <span class="sub">
          {about ? `Question about “${about}”` : `${c.kind === 'request' ? 'Request' : 'Heard'}, ${c.context.toLowerCase()}`},{' '}
          {relativeTime(c.createdAt)}
          {c.guess ? `. You thought: ${c.guess}` : ''}
        </span>
        {c.adminNote && (
          <span class="note answer-note" lang="es">
            {c.adminNote}
          </span>
        )}
      </span>
      <span class="row-tags">
        {fresh && <span class="mark-tag">New answer</span>}
        <span class="status">{noteStatus(c)}</span>
      </span>
    </li>
  );
}

export function Notes() {
  const kind: CaptureKind = route.value.query.get('kind') === 'request' ? 'request' : 'heard';
  const setKind = (k: CaptureKind) => (location.hash = `#/notes?kind=${k}`);
  const all = captures.value;
  const answered = all.filter((c) => c.adminNote || c.status !== 'new');
  const waiting = all.filter((c) => !c.adminNote && c.status === 'new');
  // Answers newer than her last visit are marked; opening Notes counts as seeing them.
  const [since] = useState(notesSeenAt);
  useEffect(() => markNotesSeen(), [all]);

  return (
    <main class="page">
      <h1>Notes</h1>
      <p class="muted" style={{ marginTop: '6px' }}>
        {TEACHER_NAME} reads these, answers them, and adds the useful ones to the app.
      </p>

      <a class="about-link" href="#/about">
        <Person />
        <span class="grow">
          <b>About me</b>
          <span class="sub">
            {aboutMe.value && hasAnswers(aboutMe.value.answers)
              ? `Your work and life, for new cards that fit. Updated ${relativeTime(aboutMe.value.ts)}.`
              : 'Your work and life here, so new cards fit what you need.'}
          </span>
        </span>
        <Next />
      </a>

      <div class="levels" role="group" aria-label="Kind of note" style={{ marginTop: '20px', gridTemplateColumns: '1fr 1fr' }}>
        <button aria-pressed={kind === 'heard'} onClick={() => setKind('heard')}>
          I heard something
        </button>
        <button aria-pressed={kind === 'request'} onClick={() => setKind('request')}>
          I want to learn…
        </button>
      </div>

      <NoteForm kind={kind} key={kind} />

      {answered.length > 0 && (
        <section class="section">
          <h2>Answered</h2>
          <ul class="list">
            {answered.map((c) => (
              <NoteItem c={c} key={c.id} fresh={answeredSince(c, since)} />
            ))}
          </ul>
        </section>
      )}

      {waiting.length > 0 && (
        <section class="section">
          <h2>Waiting for an answer</h2>
          <ul class="list">
            {waiting.map((c) => (
              <NoteItem c={c} key={c.id} />
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
