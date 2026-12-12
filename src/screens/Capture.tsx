import { useState } from 'preact/hooks';
import { go } from '../lib/router';
import { addCapture, captures } from '../lib/store';
import { syncNow } from '../lib/sync';
import { relativeTime } from '../lib/time';
import { Back } from '../components/icons';

const CONTEXTS = ['At work', 'Interview', 'Shop or café', 'Street', 'Other'];

const STATUS_TEXT = { new: 'Sent', added: 'Added to the app', dismissed: 'Seen' } as const;

export function Capture() {
  const [text, setText] = useState('');
  const [guess, setGuess] = useState('');
  const [context, setContext] = useState(CONTEXTS[0]);
  const [saved, setSaved] = useState(false);

  const save = async (e: Event) => {
    e.preventDefault();
    if (!text.trim()) return;
    await addCapture({ text, context, guess });
    setText('');
    setGuess('');
    setSaved(true);
    void syncNow();
  };

  return (
    <main class="page">
      <button class="link" onClick={() => go('')} style={{ display: 'inline-flex', gap: '4px', alignItems: 'center' }}>
        <Back width={18} height={18} />
        Today
      </button>
      <h1 style={{ marginTop: '8px' }}>Heard something?</h1>
      <p class="muted" style={{ marginTop: '6px' }}>
        Write what you heard or saw, as best you can. Spelling doesn't matter. It goes to your teacher for the next
        lesson.
      </p>

      <form class="stack" style={{ marginTop: '20px' }} onSubmit={save}>
        <label class="field">
          <span>What did you hear or see?</span>
          <textarea
            class="input"
            lang="es"
            value={text}
            onInput={(e) => {
              setText(e.currentTarget.value);
              setSaved(false);
            }}
            placeholder="me pones un cortado de…"
            required
          />
        </label>
        <div class="field">
          <span>Where?</span>
          <div class="segmented" role="group" aria-label="Where">
            {CONTEXTS.map((c) => (
              <button type="button" aria-pressed={context === c} onClick={() => setContext(c)}>
                {c}
              </button>
            ))}
          </div>
        </div>
        <label class="field">
          <span>What do you think it meant? (optional)</span>
          <input class="input" value={guess} onInput={(e) => setGuess(e.currentTarget.value)} />
        </label>
        <button class="btn block" type="submit" disabled={!text.trim()}>
          Send to my lessons
        </button>
        {saved && <p class="notice">Saved. It syncs as soon as you're online.</p>}
      </form>

      {captures.value.length > 0 && (
        <section class="section">
          <h2>Your notes</h2>
          <ul class="list">
            {captures.value.map((c) => (
              <li class="list-row" style={{ alignItems: 'flex-start' }}>
                <span class="grow">
                  <span lang="es">{c.text}</span>
                  <span class="sub">
                    {c.context}, {relativeTime(c.createdAt)}
                    {c.guess ? `. You thought: ${c.guess}` : ''}
                  </span>
                  {c.adminNote && <span class="note" style={{ display: 'block', marginTop: '6px' }}>{c.adminNote}</span>}
                </span>
                <span class="status">{c.synced ? STATUS_TEXT[c.status] : 'Not sent yet'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
