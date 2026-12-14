import { useState } from 'preact/hooks';
import { ABOUT_CHOICES, EMPTY_ABOUT, about, type AboutMe } from '../lib/about';
import { go } from '../lib/router';
import { saveAbout } from '../lib/store';
import { syncNow } from '../lib/sync';
import { relativeTime } from '../lib/time';
import { Back } from '../components/icons';
import { TEACHER_NAME } from '../config';

type ListKey = 'work' | 'role' | 'hard' | 'outside' | 'when';

/** Buttons that can each be on or off (or only one on, for `single`). */
function Chips({
  label,
  options,
  value,
  single = false,
  onChange,
}: {
  label: string;
  options: readonly string[];
  value: string[];
  single?: boolean;
  onChange: (v: string[]) => void;
}) {
  return (
    <div class="field">
      <span>{label}</span>
      <div class="segmented" role="group" aria-label={label}>
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onChange(single ? (on ? [] : [o]) : on ? value.filter((x) => x !== o) : [...value, o])}
            >
              {o}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** "About me": her work and life, so the teacher can make packs that fit. Every question is optional. */
export function About() {
  const saved = about.value;
  const [a, setA] = useState<AboutMe>(saved?.answers ?? EMPTY_ABOUT);
  const [done, setDone] = useState(false);
  const set = (patch: Partial<AboutMe>) => {
    setA({ ...a, ...patch });
    setDone(false);
  };
  const list = (k: ListKey, label: string, single = false) => (
    <Chips
      label={label}
      options={ABOUT_CHOICES[k]}
      value={a[k]}
      single={single}
      onChange={(v) => set({ [k]: v } as Partial<AboutMe>)}
    />
  );

  const save = async (e: Event) => {
    e.preventDefault();
    await saveAbout(a);
    setDone(true);
    void syncNow();
  };

  return (
    <main class="page">
      <button
        class="link"
        onClick={() => go('notes')}
        style={{ display: 'inline-flex', gap: '4px', alignItems: 'center' }}
      >
        <Back width={18} height={18} />
        Notes
      </button>
      <h1 style={{ marginTop: '8px' }}>About me</h1>
      <p class="muted" style={{ marginTop: '6px' }}>
        Tell {TEACHER_NAME} about your work and your life here, so new cards fit what you need. Answer only what you
        want, and change it any time. Write in English, Japanese or Spanish.
      </p>

      <form class="stack about-form" onSubmit={save}>
        <section class="section stack">
          <h2>Work</h2>
          {list('work', 'Where do you work?')}
          {list('role', 'What do you do there?')}
          {list('hard', 'What is hard at work? Tap any.')}
          <label class="field">
            <span>Something else that's hard</span>
            <input class="input" value={a.hardOther} onInput={(e) => set({ hardOther: e.currentTarget.value })} />
          </label>
        </section>

        <section class="section stack">
          <h2>Outside work</h2>
          {list('outside', 'Where else do you need Spanish? Tap any.')}
          <label class="field">
            <span>Somewhere else</span>
            <input class="input" value={a.outsideOther} onInput={(e) => set({ outsideOther: e.currentTarget.value })} />
          </label>
        </section>

        <section class="section stack">
          <h2>Next</h2>
          <label class="field">
            <span>Anything coming up soon?</span>
            <textarea
              class="input"
              value={a.soon}
              placeholder="A job interview on Friday, a doctor's visit…"
              onInput={(e) => set({ soon: e.currentTarget.value })}
            />
          </label>
          <label class="field">
            <span>What would you like to learn next?</span>
            <textarea class="input" value={a.learn} onInput={(e) => set({ learn: e.currentTarget.value })} />
          </label>
        </section>

        <section class="section stack">
          <h2>How you practise</h2>
          {list('when', 'When do you practise?')}
          <Chips
            label="Can you usually play sound?"
            options={ABOUT_CHOICES.sound}
            value={a.sound ? [a.sound] : []}
            single
            onChange={(v) => set({ sound: v[0] ?? '' })}
          />
        </section>

        <button class="btn block" type="submit" style={{ marginTop: '8px' }}>
          Save
        </button>
        {done ? (
          <p class="notice">Saved. {TEACHER_NAME} will see it the next time the app syncs.</p>
        ) : (
          saved && <p class="small muted">Last saved {relativeTime(saved.ts)}.</p>
        )}
      </form>
    </main>
  );
}
