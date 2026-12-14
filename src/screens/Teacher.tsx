import { useEffect, useState } from 'preact/hooks';
import { fetchLearners, fetchSnapshot, updateCaptureStatus, type LearnerRow, type Snapshot } from '../lib/remote';
import { profile } from '../lib/store';
import { relativeTime } from '../lib/time';
import type { CaptureRec, CaptureStatus } from '../lib/types';
import { aboutText } from '../lib/content';
import { ProgressView } from '../components/Progress';
import { hasAnswers, type AboutMe } from '../lib/about';

/** Her "About me" answers, leaving out what she didn't answer. */
function AboutView({ a }: { a: AboutMe }) {
  const join = (list: string[], other = '') => [...list, other.trim()].filter(Boolean).join(', ');
  const rows: [string, string][] = [
    ['Works at', join(a.work)],
    ['Does', join(a.role)],
    ['Hard at work', join(a.hard, a.hardOther)],
    ['Needs Spanish for', join(a.outside, a.outsideOther)],
    ['Coming up', a.soon.trim()],
    ['Wants to learn', a.learn.trim()],
    ['Practises', join(a.when)],
    ['Can play sound', a.sound],
  ];
  return (
    <dl class="about-view">
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}

function CaptureRow({ c, onChange }: { c: CaptureRec; onChange: (status: CaptureStatus, note?: string) => Promise<void> }) {
  const [note, setNote] = useState(c.adminNote ?? '');
  const [busy, setBusy] = useState(false);
  const about = aboutText(c.context);
  const act = async (status: CaptureStatus) => {
    setBusy(true);
    try {
      await onChange(status, note.trim() || undefined);
    } finally {
      setBusy(false);
    }
  };
  return (
    <li style={{ padding: '14px 2px' }} class="stack">
      <div class="row" style={{ alignItems: 'flex-start' }}>
        <span class="grow" style={{ flex: 1 }}>
          <span style={{ fontWeight: 650 }}>{c.text}</span>
          <span class="sub small muted" style={{ display: 'block' }}>
            {about ? `Question about “${about}”` : `${c.kind === 'request' ? 'Wants to learn' : 'Heard'}, ${c.context.toLowerCase()}`},{' '}
            {relativeTime(c.createdAt)}
            {c.guess ? `. She thought: ${c.guess}` : ''}
          </span>
        </span>
        <span class="status">{c.status === 'new' ? 'New' : c.status === 'added' ? 'In the app' : 'Answered'}</span>
      </div>
      <textarea
        class="input"
        style={{ minHeight: '64px' }}
        lang="es"
        placeholder={c.kind === 'request' ? 'Your answer, e.g. "El datáfono no funciona."' : 'What it meant, or a note for her'}
        value={note}
        onInput={(e) => setNote(e.currentTarget.value)}
      />
      <div class="row">
        <button class="btn small" disabled={busy} onClick={() => void act('dismissed')}>
          Save answer
        </button>
        <button class="btn quiet small" disabled={busy} onClick={() => void act('added')}>
          Save, and it's in the app
        </button>
      </div>
    </li>
  );
}

export function Teacher() {
  const me = profile.value;
  const [learners, setLearners] = useState<LearnerRow[] | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchLearners()
      .then((list) => {
        const others = list.filter((l) => l.id !== me?.id && l.role !== 'admin');
        setLearners(others);
        if (others[0]) setWho(others[0].id);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const load = (id: string) => {
    setLoading(true);
    setError(null);
    fetchSnapshot(id)
      .then(setSnap)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (who) load(who);
  }, [who]);

  const newNotes = snap?.captures.filter((c) => c.status === 'new') ?? [];
  const oldNotes = snap?.captures.filter((c) => c.status !== 'new') ?? [];
  const name = learners?.find((l) => l.id === who)?.display_name ?? 'Learner';

  return (
    <main class="page">
      <h1>Teacher</h1>
      {error && (
        <p class="error" style={{ marginTop: '12px' }}>
          Couldn't load: {error}. Check the connection and try again.
        </p>
      )}
      {learners && learners.length === 0 && (
        <p class="muted" style={{ marginTop: '12px' }}>
          No learner accounts yet. Create her user in Supabase (see the README).
        </p>
      )}
      {learners && learners.length > 1 && (
        <div class="segmented" style={{ marginTop: '16px' }}>
          {learners.map((l) => (
            <button aria-pressed={who === l.id} onClick={() => setWho(l.id)}>
              {l.display_name ?? l.id.slice(0, 6)}
            </button>
          ))}
        </div>
      )}
      {who && (
        <div class="row" style={{ marginTop: '8px' }}>
          <p class="muted">{loading ? 'Loading…' : `Showing ${name}'s progress, as of her last sync.`}</p>
          <span class="spacer" />
          <button class="btn quiet small" onClick={() => load(who)} disabled={loading}>
            Refresh
          </button>
        </div>
      )}

      {snap && (
        <>
          <section class="section">
            <h2>Notes and requests{newNotes.length ? ` (${newNotes.length} new)` : ''}</h2>
            {snap.captures.length === 0 ? (
              <p class="muted small">Nothing yet. What she writes in Notes shows up here.</p>
            ) : (
              <ul class="list">
                {[...newNotes, ...oldNotes].map((c) => (
                  <CaptureRow
                    key={c.id}
                    c={c}
                    onChange={async (status, note) => {
                      await updateCaptureStatus(c.id, status, note);
                      load(who!);
                    }}
                  />
                ))}
              </ul>
            )}
          </section>
          <section class="section">
            <h2>About me{snap.about ? `, updated ${relativeTime(snap.about.ts)}` : ''}</h2>
            {snap.about && hasAnswers(snap.about.answers) ? (
              <AboutView a={snap.about.answers} />
            ) : (
              <p class="muted small">Not filled in yet. She can do it from Notes, About me.</p>
            )}
          </section>
          <section class="section">
            <ProgressView cards={snap.cards} events={snap.events} />
          </section>
        </>
      )}
    </main>
  );
}
