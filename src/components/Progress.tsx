import { useState } from 'preact/hooks';
import { items as allItemsById, content, packs, plain } from '../lib/content';
import { numberMixUps, numbersRate } from '../lib/numbers';
import {
  comandaAverage,
  dailyCounts,
  learnedCount,
  packProgress,
  paperNotEar,
  passRate,
  streak,
  troubleItems,
  type PackProgress,
} from '../lib/stats';
import type { CardRec, EventRec, Pack } from '../lib/types';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const weekday = (key: string) => new Date(key + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'narrow' });
const longDay = (key: string) =>
  new Date(key + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });

export function PackBar({ p }: { p: PackProgress }) {
  const segs = [
    { n: p.mastered, c: 'var(--p3)', label: 'mastered' },
    { n: p.learned, c: 'var(--p2)', label: 'learned' },
    { n: p.learning, c: 'var(--p1)', label: 'learning' },
    { n: p.fresh, c: 'var(--p0)', label: 'new' },
  ].filter((s) => s.n > 0);
  const label = segs.map((s) => `${s.n} ${s.label}`).join(', ');
  return (
    <div class="stackbar" role="img" aria-label={label}>
      {segs.map((s) => (
        <span style={{ flex: s.n, background: s.c }} />
      ))}
    </div>
  );
}

export function PackLegend() {
  return (
    <div class="legend" aria-hidden="true">
      <span>
        <i style={{ background: 'var(--p3)' }} />
        Mastered
      </span>
      <span>
        <i style={{ background: 'var(--p2)' }} />
        Learned
      </span>
      <span>
        <i style={{ background: 'var(--p1)' }} />
        Learning
      </span>
      <span>
        <i style={{ background: 'var(--p0)' }} />
        New
      </span>
    </div>
  );
}

function ActivityChart({ events }: { events: EventRec[] }) {
  const days = dailyCounts(events, 14);
  const [sel, setSel] = useState<number>(days.length - 1);
  const totals = days.map((d) => d.read + d.listen + d.comanda + d.numbers);
  const max = Math.max(4, ...totals);
  const d = days[sel];
  return (
    <div class="chart">
      <div class="chart-plot">
        {days.map((day, i) => {
          const t = totals[i];
          return (
            <button
              class={`chart-col${i === days.length - 1 ? ' today' : ''}${i === sel ? ' sel' : ''}`}
              onClick={() => setSel(i)}
              aria-label={`${longDay(day.day)}: ${t} cards`}
            >
              {t > 0 && <span class="b" style={{ height: `${(t / max) * 100}%` }} />}
            </button>
          );
        })}
      </div>
      <div class="chart-axis" aria-hidden="true">
        {days.map((day) => (
          <span>{weekday(day.day)}</span>
        ))}
      </div>
      <p class="chart-tip" aria-live="polite">
        {longDay(d.day)}:{' '}
        {totals[sel] === 0
          ? 'no practice'
          : [
              d.read && `${d.read} read`,
              d.listen && `${d.listen} listening`,
              d.comanda && `${d.comanda} ${d.comanda === 1 ? 'order' : 'orders'}`,
              d.numbers && `${d.numbers} ${d.numbers === 1 ? 'number' : 'numbers'}`,
            ]
              .filter(Boolean)
              .join(', ')}
      </p>
    </div>
  );
}

export function ProgressView({
  cards,
  events,
  isOn = (pk) => !pk.optional,
}: {
  cards: Map<string, CardRec>;
  events: EventRec[];
  /** Whether a pack is switched on. Off packs she hasn't started are left out. */
  isOn?: (pk: Pack) => boolean;
}) {
  const read7 = passRate(events, 'read', 7);
  const listen7 = passRate(events, 'listen', 7);
  const orders7 = comandaAverage(events, 7);
  const numbers7 = numbersRate(events, 7);
  const mixUps = numberMixUps(events, content.numbers, 30).slice(0, 6);
  const trouble = troubleItems(events, allItemsById, 8);
  const gap = paperNotEar(events, cards, allItemsById, 8);
  return (
    <div>
      <div class="tiles">
        <div class="tile">
          <b>{streak(events)}</b>
          <span>day streak</span>
        </div>
        <div class="tile">
          <b>{learnedCount(cards, 'read')}</b>
          <span>known by reading</span>
        </div>
        <div class="tile">
          <b>{learnedCount(cards, 'listen')}</b>
          <span>known by ear</span>
        </div>
        <div class="tile">
          <b>{[...cards.values()].filter((c) => c.mastered).length}</b>
          <span>marked mastered</span>
        </div>
      </div>

      <section class="section">
        <h2>Last 14 days</h2>
        <ActivityChart events={events} />
      </section>

      <section class="section">
        <h2>Remembered this week</h2>
        <div class="tiles" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
          <div class="tile">
            <b>{read7 ? pct(read7.rate) : 'n/a'}</b>
            <span>reading{read7 ? `, ${read7.total} ${read7.total === 1 ? 'review' : 'reviews'}` : ''}</span>
          </div>
          <div class="tile">
            <b>{listen7 ? pct(listen7.rate) : 'n/a'}</b>
            <span>listening{listen7 ? `, ${listen7.total} ${listen7.total === 1 ? 'review' : 'reviews'}` : ''}</span>
          </div>
          <div class="tile">
            <b>{orders7 ? pct(orders7.avg) : 'n/a'}</b>
            <span>order pad{orders7 ? `, ${orders7.total} ${orders7.total === 1 ? 'order' : 'orders'}` : ''}</span>
          </div>
          <div class="tile">
            <b>{numbers7 ? pct(numbers7.rate) : 'n/a'}</b>
            <span>numbers and times{numbers7 ? `, ${numbers7.total} heard` : ''}</span>
          </div>
        </div>
        <p class="small muted" style={{ marginTop: '8px' }}>
          Reading and listening: share of reviews not marked "Missed". Around 85–90% is healthy.
        </p>
      </section>

      <section class="section">
        <h2>Packs</h2>
        <ul class="list">
          {packs.map((pk) => {
            const p = packProgress(pk, cards);
            if (!isOn(pk) && p.fresh === p.total) return null;
            return (
              <li>
                <a class="list-row" href={`#/packs/${pk.id}`}>
                  <span class="grow">
                    <span>{pk.title}</span>
                    <PackBar p={p} />
                    <span class="sub">
                      {p.mastered + p.learned} of {p.total} known
                    </span>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
        <PackLegend />
      </section>

      {mixUps.length > 0 && (
        <section class="section">
          <h2>Numbers and times mixed up, last 30 days</h2>
          <ul class="list">
            {mixUps.map((m) => (
              <li class="list-row">
                <span class="grow">
                  <b>{m.answer}</b> typed as <b>{m.typed}</b>
                  <span class="sub" lang="es">
                    {m.example}
                  </span>
                </span>
                <span class="status">{m.count}×</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section class="section">
        <h2>Known on paper, missed by ear</h2>
        {gap.length === 0 ? (
          <p class="muted small">
            Nothing yet. Items show up here when something known by reading is missed in listening.
          </p>
        ) : (
          <ul class="list">
            {gap.map((t) => (
              <li class="list-row">
                <span class="grow">
                  {plain(t.item.es)}
                  <span class="sub">{t.item.en}</span>
                </span>
                <span class="status">{t.misses}×</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section class="section">
        <h2>Most missed, last 30 days</h2>
        {trouble.length === 0 ? (
          <p class="muted small">No misses yet.</p>
        ) : (
          <ul class="list">
            {trouble.map((t) => (
              <li class="list-row">
                <span class="grow">
                  {t.item.ca ?? plain(t.item.es)}
                  <span class="sub">
                    {t.item.en}, {t.skill === 'listen' ? 'listening' : 'reading'}
                  </span>
                </span>
                <span class="status">{t.misses}×</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
