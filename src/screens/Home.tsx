import { useEffect, useState } from 'preact/hooks';
import { allItems, optionalPacks, packOrder } from '../lib/content';
import { go } from '../lib/router';
import { dueCounts, newCountToday } from '../lib/session';
import { minutesToday, reviewsToday, streak } from '../lib/stats';
import { captures, cards, events, profile, settings, syncState } from '../lib/store';
import { relativeTime } from '../lib/time';
import type { Skill } from '../lib/types';
import { Book, Headphones, Note, Plus } from '../components/icons';
import { unlockSpeech } from '../lib/speech';
import { Welcome, welcomeSeen } from '../components/Welcome';
import { isAdmin, setPractising } from '../lib/teacher';
import { closeStartupMessages, markSeen, startupMessages } from '../lib/messages';
import { christmasDay, christmasGreeting, isNochevieja } from '../lib/season';
import { packById } from '../lib/content';
import { PackIcon } from '../components/PackIcon';

/** Christmas look: a card for the Christmas pack, or the twelve grapes on New Year's Eve. */
function SeasonCard() {
  const day = christmasDay();
  if (!day) return null;
  const pack = packById('christmas');
  if (isNochevieja(day))
    return (
      <div class="season-card" style={{ cursor: 'default' }}>
        <span class="pack-badge fun">
          <PackIcon name="gift" />
        </span>
        <span class="grow">
          <b lang="es">Esta noche: las doce uvas</b>
          <span class="sub">At midnight, eat one grape with each of the 12 bells. ¡Suerte!</span>
        </span>
      </div>
    );
  if (!pack) return null;
  return (
    <button class="season-card" onClick={() => go(`packs/${pack.id}`)}>
      <span class="pack-badge fun">
        <PackIcon name={pack.icon} />
      </span>
      <span class="grow">
        <b>{pack.title}</b>
        <span class="sub">{pack.description}</span>
      </span>
    </button>
  );
}

/** A message the teacher wrote, shown once: the first time Today opens after it was sent. */
function StartupMessage() {
  const list = startupMessages.value;
  const userId = profile.value?.id;
  const ids = list.map((m) => m.id).join(',');
  useEffect(() => {
    if (userId && list.length)
      void markSeen(
        userId,
        list.map((m) => m.id),
      );
  }, [ids, userId]);
  if (!list.length) return null;
  return (
    <section class="startup-message" aria-label="Message">
      <p class="startup-message-head">
        <Note width={18} height={18} />
        <span>{list.length === 1 ? 'A message for you' : `${list.length} messages for you`}</span>
      </p>
      {list.map((m) => (
        <p class="startup-message-text">{m.text}</p>
      ))}
      <button class="btn small" onClick={closeStartupMessages}>
        OK
      </button>
    </section>
  );
}

function countsFor(skill: Skill) {
  return dueCounts({
    skill,
    items: allItems,
    cards: cards.value,
    settings: settings.value,
    now: new Date(),
    newDoneToday: newCountToday(events.value, skill),
    packOrder,
    optionalPacks,
  });
}

function countText(c: ReturnType<typeof countsFor>) {
  if (c.review === 0 && c.newToday === 0) return 'All done for now. ¡Bien!';
  const parts: string[] = [];
  if (c.review) parts.push(`${c.review} to review`);
  if (c.newToday) parts.push(`${c.newToday} new`);
  return parts.join(', ');
}

export function Home() {
  const p = profile.value;
  // Learner accounts are always greeted as LEARNER_NAME (set at sign-in in app.tsx).
  const name = p?.displayName ?? '';
  const listen = countsFor('listen');
  const read = countsFor('read');
  const today = reviewsToday(events.value);
  const mins = minutesToday(events.value);
  const st = streak(events.value);
  const sync = syncState.value;
  // Replies from the last 7 days.
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const answeredNew = captures.value.filter((c) => c.adminNote && c.updatedAt > weekAgo).length;
  const raw = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  const date = raw.charAt(0).toUpperCase() + raw.slice(1);
  const [welcome, setWelcome] = useState(() => !welcomeSeen());
  const day = christmasDay();
  const greeting = day && christmasGreeting(day);

  if (welcome) return <Welcome name={name} onDone={() => setWelcome(false)} />;

  return (
    <main class="page home">
      <div class="panot" aria-hidden="true" />
      {isAdmin.value && (
        <button class="link teacher-back" onClick={() => setPractising(false)}>
          Practising as a learner. Back to the teacher view
        </button>
      )}
      <p class="today-date">{date}</p>
      <h1>{greeting ? `${greeting}${name ? `, ${name}` : ''}!` : `Hola${name ? `, ${name}` : ''}`}</h1>
      <StartupMessage />
      <SeasonCard />

      <div class="modes">
        <button
          class={`mode${listen.review + listen.newToday === 0 ? ' done' : ''}`}
          onClick={() => {
            unlockSpeech();
            go('study/listen');
          }}
        >
          <Headphones />
          <span class="mode-name">Listen</span>
          <span class="mode-when">Headphones in. Listen, make a guess, then check.</span>
          <span class="mode-count">{countText(listen)}</span>
        </button>
        <button
          class={`mode${read.review + read.newToday === 0 ? ' done' : ''}`}
          onClick={() => {
            unlockSpeech();
            go('study/read');
          }}
        >
          <Book />
          <span class="mode-name">Read</span>
          <span class="mode-when">No sound needed. Words, phrases and Catalan signs.</span>
          <span class="mode-count">{countText(read)}</span>
        </button>
      </div>

      <button
        class="pad pad-teaser"
        onClick={() => {
          unlockSpeech();
          go('comanda');
        }}
      >
        <span class="pad-head">
          <span>Mesa 4</span>
          <span>Pers. 2</span>
          <span class="pad-no">Nº 0412</span>
        </span>
        <span class="hand">2 cañas, 1 clara, bravas…</span>
        <span class="pad-cta">Take an order: listen, then write the ticket</span>
      </button>

      <div class="numbers-teaser">
        <span class="numbers-sample" aria-hidden="true">
          <span>23</span>
          <span>12,50</span>
          <span>8:30</span>
        </span>
        <span class="grow">
          <b>By ear: numbers and times</b>
          <span class="sub small muted" style={{ display: 'block' }}>
            Hear a table, a price or a time, then type it.
          </span>
          <span class="numbers-go">
            <button
              class="btn quiet small"
              onClick={() => {
                unlockSpeech();
                go('numbers');
              }}
            >
              Numbers
            </button>
            <button
              class="btn quiet small"
              onClick={() => {
                unlockSpeech();
                go('numbers?drill=times');
              }}
            >
              Times
            </button>
          </span>
        </span>
      </div>

      <button class="capture-link" onClick={() => go('notes?kind=heard')}>
        <Note />
        <span>
          <b>Heard something you didn't get?</b>
          <span class="sub small muted" style={{ display: 'block' }}>
            Write it down and go over it in your next lesson.
          </span>
        </span>
      </button>
      <button class="capture-link" style={{ marginTop: '10px' }} onClick={() => go('notes?kind=request')}>
        <Plus />
        <span>
          <b>Want to learn a word or phrase?</b>
          <span class="sub small muted" style={{ display: 'block' }}>
            Ask for it, and the answer shows up in Notes.
            {answeredNew > 0 ? ` ${answeredNew} new ${answeredNew === 1 ? 'answer' : 'answers'}.` : ''}
          </span>
        </span>
      </button>

      <div class="home-foot">
        <span>{st === 1 ? '1 day streak' : `${st} day streak`}</span>
        <span>
          {today} cards today{mins ? `, about ${mins} min` : ''}
        </span>
        <span>
          {sync.status === 'local'
            ? 'Demo mode: not saved online'
            : sync.status === 'offline'
              ? `Offline, ${sync.pending} waiting to sync`
              : sync.status === 'error'
                ? 'Sync problem, see Settings'
                : `Synced ${relativeTime(sync.last)}`}
        </span>
      </div>
    </main>
  );
}
