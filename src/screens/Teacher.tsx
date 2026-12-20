import { useEffect, useState } from 'preact/hooks';
import { updateCaptureStatus, type Snapshot } from '../lib/remote';
import { dayKey, lastDays, relativeTime } from '../lib/time';
import type { CaptureRec, CaptureStatus } from '../lib/types';
import { aboutText, content } from '../lib/content';
import { go } from '../lib/router';
import { ProgressView } from '../components/Progress';
import { hasAnswers, type AboutMe } from '../lib/about';
import { comandaByLevel, streak } from '../lib/stats';
import { numbersByLevel } from '../lib/numbers';
import { buildReport, reportFileName, saveTextFile } from '../lib/report';
import { deleteMessage, fetchMessages, MESSAGE_MAX, sendMessage, type MessageRow } from '../lib/messages';
import {
  ensureTeacherData,
  learnerId,
  learnerName,
  learners,
  nameOf,
  pickLearner,
  refreshTeacherData,
  setPractising,
  snapshot,
  teacherState,
} from '../lib/teacher';

/** The learner's data for the teacher screens, loaded once and shared between tabs. */
export function useLearnerData(): Snapshot | null {
  useEffect(() => {
    void ensureTeacherData();
  }, []);
  return snapshot.value;
}

/** Title, whose data this is, and a Refresh button. `picker` adds the learner choice. */
export function LearnerHeader({ title, picker = false }: { title: string; picker?: boolean }) {
  const st = teacherState.value;
  const list = learners.value;
  return (
    <>
      <h1>{title}</h1>
      {picker && list && list.length > 1 && (
        <div class="segmented" role="group" aria-label="Learner" style={{ marginTop: '12px' }}>
          {list.map((l) => (
            <button aria-pressed={learnerId.value === l.id} onClick={() => pickLearner(l.id)}>
              {nameOf(l)}
            </button>
          ))}
        </div>
      )}
      <div class="row" style={{ marginTop: '6px' }}>
        <p class="small muted">
          {st.loading
            ? 'Loading…'
            : st.loadedAt
              ? `${learnerName.value}'s data from her last sync. Loaded ${relativeTime(st.loadedAt)}.`
              : ''}
        </p>
        <span class="spacer" />
        <button class="btn quiet small" onClick={() => void refreshTeacherData()} disabled={st.loading}>
          Refresh
        </button>
      </div>
      {st.error && (
        <p class="error" style={{ marginTop: '12px' }}>
          Couldn't load: {st.error}. Check the connection and try again.
        </p>
      )}
      {list && list.length === 0 && (
        <p class="muted" style={{ marginTop: '12px' }}>
          No learner accounts yet. Create her user in Supabase (see the README).
        </p>
      )}
    </>
  );
}

/** Her "About me" answers, leaving out what she didn't answer. */
function AboutView({ a }: { a: AboutMe }) {
  const join = (list: string[], other = '') => [...list, other.trim()].filter(Boolean).join(', ');
  const rows: [string, string][] = [
    ['Does', join(a.role)],
    ['Hard at work', join(a.hard, a.hardOther)],
    ['Needs Spanish for', join(a.outside, a.outsideOther)],
    ['Coming up', a.soon.trim()],
    ['Wants to learn', a.learn.trim()],
    ['Practises', join(a.when)],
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

const noteWhere = (c: CaptureRec) => {
  const about = aboutText(c.context);
  return about
    ? `Question about “${about}”`
    : `${c.kind === 'request' ? 'Wants to learn' : 'Heard'}, ${c.context.toLowerCase()}`;
};

function CaptureRow({
  c,
  onChange,
}: {
  c: CaptureRec;
  onChange: (status: CaptureStatus, note?: string) => Promise<void>;
}) {
  const answered = c.status !== 'new';
  const [note, setNote] = useState(c.adminNote ?? '');
  // Answered notes show the answer as text; "Edit answer" opens the box again.
  const [editing, setEditing] = useState(!answered);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setNote(c.adminNote ?? '');
    setEditing(c.status === 'new');
  }, [c.status, c.adminNote, c.updatedAt]);
  const act = async (status: CaptureStatus) => {
    setBusy(true);
    setError(null);
    try {
      await onChange(status, note.trim() || undefined);
      setEditing(false);
    } catch (e) {
      setError((e as Error).message);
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
            {noteWhere(c)}, {relativeTime(c.createdAt)}
            {c.guess ? `. She thought: ${c.guess}` : ''}
          </span>
        </span>
        <span class="status">{c.status === 'new' ? 'New' : c.status === 'added' ? 'In the app' : 'Answered'}</span>
      </div>
      {editing ? (
        <>
          <textarea
            class="input"
            style={{ minHeight: '64px' }}
            lang="es"
            placeholder={
              c.kind === 'request' ? 'Your answer, e.g. "El datáfono no funciona."' : 'What it meant, or a note for her'
            }
            value={note}
            onInput={(e) => setNote(e.currentTarget.value)}
          />
          <div class="row" style={{ flexWrap: 'wrap' }}>
            <button class="btn small" disabled={busy} onClick={() => void act('dismissed')}>
              Save answer
            </button>
            <button class="btn quiet small" disabled={busy} onClick={() => void act('added')}>
              Save, and it's in the app
            </button>
            {answered && (
              <button
                class="btn quiet small"
                disabled={busy}
                onClick={() => {
                  setNote(c.adminNote ?? '');
                  setEditing(false);
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </>
      ) : (
        <div class="answer-sent">
          {c.adminNote ? (
            <span class="note answer-note" lang="es">
              {c.adminNote}
            </span>
          ) : (
            <span class="small muted">Marked as done, with no answer.</span>
          )}
          <span class="sub small muted" style={{ display: 'block', marginTop: '6px' }}>
            Sent {relativeTime(c.updatedAt)}
          </span>
          <button class="btn quiet small" style={{ marginTop: '8px' }} onClick={() => setEditing(true)}>
            {c.adminNote ? 'Edit answer' : 'Write an answer'}
          </button>
        </div>
      )}
      {error && <p class="small error">{error}</p>}
    </li>
  );
}

function MessageSection({ userId }: { userId: string }) {
  const [rows, setRows] = useState<MessageRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const loadedAt = teacherState.value.loadedAt;
  const load = async () => {
    const r = await fetchMessages(userId);
    setRows(r.rows);
    setError(r.error);
  };
  useEffect(() => {
    void load();
  }, [userId, loadedAt]);
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const send = () =>
    run(async () => {
      const row = await sendMessage(userId, text);
      setRows([row, ...(rows ?? [])]);
      setText('');
    });
  const remove = (id: string) =>
    run(async () => {
      await deleteMessage(id);
      setRows((rows ?? []).filter((m) => m.id !== id));
    });
  const waiting = rows?.filter((m) => !m.seen_at) ?? [];
  const seen = rows?.filter((m) => m.seen_at).slice(0, 3) ?? [];
  return (
    <section class="section stack message-box">
      <h2>Startup message</h2>
      <p class="small muted">
        She sees it at the top of Today the first time she opens the app after you send it, and only once. With no new
        message, the app opens as usual.
      </p>
      {error === 'not set up' ? (
        <p class="small error">
          Messages need one more step in Supabase: open SQL Editor, New query, paste all of supabase/setup.sql and press
          Run. It is safe to run again.
        </p>
      ) : (
        <>
          <textarea
            class="input"
            placeholder="Write a short message for her"
            maxLength={MESSAGE_MAX}
            value={text}
            onInput={(e) => setText(e.currentTarget.value)}
          />
          <div class="row">
            <button class="btn small" disabled={busy || !text.trim()} onClick={() => void send()}>
              Send
            </button>
            {waiting.length > 0 && text.trim() && (
              <span class="small muted">She hasn't seen the last one yet: both will show.</span>
            )}
          </div>
          {error && <p class="small error">{error}</p>}
          {(waiting.length > 0 || seen.length > 0) && (
            <ul class="list">
              {waiting.map((m) => (
                <li class="list-row">
                  <span class="grow">
                    <span class="message-sent">{m.text}</span>
                    <span class="sub">Sent {relativeTime(m.created_at)}. Not seen yet.</span>
                  </span>
                  <button class="btn quiet small" disabled={busy} onClick={() => void remove(m.id)}>
                    Delete
                  </button>
                </li>
              ))}
              {seen.map((m) => (
                <li class="list-row">
                  <span class="grow">
                    <span class="message-sent">{m.text}</span>
                    <span class="sub">Seen {relativeTime(m.seen_at ?? m.created_at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function ReportSection({ snap, name }: { snap: Snapshot; name: string }) {
  const [days, setDays] = useState(30);
  const [msg, setMsg] = useState<string | null>(null);
  const text = () => buildReport({ name, snap, content, days });
  return (
    <section class="section stack">
      <h2>Report</h2>
      <p class="small muted">
        One Markdown file with her About me, practice, packs, the items she struggles with, notes and order pad scores.
        Useful for planning lessons and new content.
      </p>
      <div class="segmented" role="group" aria-label="Period">
        {[7, 30, 120].map((d) => (
          <button
            aria-pressed={days === d}
            onClick={() => {
              setDays(d);
              setMsg(null);
            }}
          >
            Last {d} days
          </button>
        ))}
      </div>
      <div class="row">
        <button
          class="btn"
          style={{ flex: 1 }}
          onClick={async () => {
            const r = await saveTextFile(reportFileName(name), text());
            setMsg(r === 'downloaded' ? 'Downloaded.' : r === 'shared' ? 'Shared.' : null);
          }}
        >
          Download
        </button>
        <button
          class="btn quiet"
          style={{ flex: 1 }}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text());
              setMsg('Copied. You can paste it anywhere.');
            } catch {
              setMsg("Couldn't copy here. Use Download instead.");
            }
          }}
        >
          Copy text
        </button>
      </div>
      {msg && (
        <p class="small muted" aria-live="polite">
          {msg}
        </p>
      )}
    </section>
  );
}

/** Teacher mode's first tab: how she is doing, what is waiting, About me, and the report. */
export function TeacherHome() {
  const snap = useLearnerData();
  const name = learnerName.value;
  const activity =
    snap?.events.filter((e) => e.kind === 'review' || e.kind === 'comanda' || e.kind === 'numbers') ?? [];
  const last = activity.length ? activity[activity.length - 1].ts : undefined;
  const week = new Set(lastDays(7));
  const thisWeek = activity.filter((e) => week.has(dayKey(e.ts)));
  const daysThisWeek = new Set(thisWeek.map((e) => dayKey(e.ts))).size;
  const waiting = snap?.captures.filter((c) => c.status === 'new') ?? [];

  return (
    <main class="page">
      <p class="today-date">Teacher view</p>
      <LearnerHeader title={name} picker />
      {snap && (
        <>
          <div class="tiles" style={{ marginTop: '16px' }}>
            <div class="tile">
              <b class="tile-text">{last ? relativeTime(last) : 'Not yet'}</b>
              <span>last practice</span>
            </div>
            <div class="tile">
              <b>{streak(snap.events)}</b>
              <span>day streak</span>
            </div>
            <div class="tile">
              <b>{daysThisWeek} of 7</b>
              <span>days this week</span>
            </div>
            <div class="tile">
              <b>{thisWeek.length}</b>
              <span>cards this week</span>
            </div>
          </div>

          {learnerId.value && <MessageSection key={learnerId.value} userId={learnerId.value} />}

          <section class="section">
            <h2>Waiting for an answer{waiting.length ? ` (${waiting.length})` : ''}</h2>
            {waiting.length === 0 ? (
              <p class="muted small">Nothing waiting. New notes and questions show up here.</p>
            ) : (
              <ul class="list">
                {waiting.slice(0, 3).map((c) => (
                  <li>
                    <a class="list-row" href="#/notes">
                      <span class="grow">
                        {c.text}
                        <span class="sub">
                          {noteWhere(c)}, {relativeTime(c.createdAt)}
                        </span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {waiting.length > 3 && (
              <button class="link" style={{ marginTop: '8px' }} onClick={() => go('notes')}>
                All {waiting.length} in Notes
              </button>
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

          <ReportSection snap={snap} name={name} />

          <section class="section stack">
            <h2>Practise as a learner</h2>
            <p class="small muted">
              See the app the way she sees it, with your own test progress. A link at the top of Today brings you back
              here.
            </p>
            <button
              class="btn quiet"
              onClick={() => {
                setPractising(true);
                go('');
              }}
            >
              Practise as a learner
            </button>
          </section>
        </>
      )}
    </main>
  );
}

/** Her notes and questions, newest waiting first, with the reply box. */
export function TeacherNotes() {
  const snap = useLearnerData();
  const waiting = snap?.captures.filter((c) => c.status === 'new') ?? [];
  const done = snap?.captures.filter((c) => c.status !== 'new') ?? [];
  const row = (c: CaptureRec) => (
    <CaptureRow
      key={c.id}
      c={c}
      onChange={async (status, note) => {
        await updateCaptureStatus(c.id, status, note);
        await refreshTeacherData();
      }}
    />
  );
  return (
    <main class="page">
      <LearnerHeader title="Notes" />
      {snap && snap.captures.length === 0 && (
        <p class="muted" style={{ marginTop: '16px' }}>
          Nothing yet. What she writes in Notes, and her questions from Ask, show up here.
        </p>
      )}
      {waiting.length > 0 && (
        <section class="section">
          <h2>Waiting for an answer ({waiting.length})</h2>
          <ul class="list">{waiting.map(row)}</ul>
        </section>
      )}
      {done.length > 0 && (
        <section class="section">
          <h2>Answered</h2>
          <ul class="list">{done.map(row)}</ul>
        </section>
      )}
    </main>
  );
}

/** Her progress page, plus the order pad and numbers by level. */
export function TeacherProgress() {
  const snap = useLearnerData();
  const levels = snap ? comandaByLevel(snap.events, 30) : [];
  const numberLevels = snap ? numbersByLevel(snap.events, 30) : [];
  const timeLevels = snap ? numbersByLevel(snap.events, 30, new Date(), 'times') : [];
  return (
    <main class="page">
      <LearnerHeader title="Progress" />
      {snap && (
        <>
          <div style={{ marginTop: '20px' }}>
            <ProgressView cards={snap.cards} events={snap.events} />
          </div>
          <section class="section">
            <h2>Order pad by level, last 30 days</h2>
            {levels.length === 0 ? (
              <p class="muted small">Not used in the last 30 days.</p>
            ) : (
              <div class="tiles" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                {levels.map((l) => (
                  <div class="tile">
                    <b>{Math.round(l.avg * 100)}%</b>
                    <span>
                      level {l.level}, {l.n} {l.n === 1 ? 'order' : 'orders'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section class="section">
            <h2>Numbers by ear by level, last 30 days</h2>
            {numberLevels.length === 0 ? (
              <p class="muted small">Not used in the last 30 days.</p>
            ) : (
              <div class="tiles" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                {numberLevels.map((l) => (
                  <div class="tile">
                    <b>{Math.round(l.rate * 100)}%</b>
                    <span>
                      level {l.level}, {l.n} heard
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section class="section">
            <h2>Times by ear by level, last 30 days</h2>
            {timeLevels.length === 0 ? (
              <p class="muted small">Not used in the last 30 days.</p>
            ) : (
              <div class="tiles" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                {timeLevels.map((l) => (
                  <div class="tile">
                    <b>{Math.round(l.rate * 100)}%</b>
                    <span>
                      level {l.level}, {l.n} heard
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
