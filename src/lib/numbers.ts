import { dayKey, lastDays } from './time';
import type { DayPart, EventRec, NumberAsk, NumberDrill, NumberLine } from './types';

/** "Numbers by ear": she hears a work sentence and types the number in it. Its Times side does the same with clock times. */

export const drillOf = (l: Pick<NumberLine, 'drill'>): NumberDrill => l.drill ?? 'numbers';
export const linesOf = (lines: NumberLine[], drill: NumberDrill) => lines.filter((l) => drillOf(l) === drill);
/** Which drill an answer was for (answers saved before Times existed have none). */
const eventDrill = (e: EventRec): NumberDrill => (e.data.drill === 'times' ? 'times' : 'numbers');

export const DRILL_NAME: Record<NumberDrill, string> = { numbers: 'Numbers by ear', times: 'Times by ear' };

export const LEVELS: Record<NumberDrill, readonly { n: number; label: string }[]> = {
  numbers: [
    { n: 1, label: '1 to 20' },
    { n: 2, label: 'Up to 99' },
    { n: 3, label: 'Harder' },
  ],
  times: [
    { n: 1, label: 'Easy' },
    { n: 2, label: 'Every 5 min' },
    { n: 3, label: 'Any minute' },
  ],
};

export const ASK_TEXT: Record<NumberAsk, string> = {
  table: 'Which table?',
  count: 'How many?',
  price: 'How much?',
  time: 'What time?',
  day: 'Which day?',
  minutes: 'How many minutes?',
};

export const ROUND_SIZE = 10;

/** The three parts of the day she picks from, in order, with a plain English hint. */
export const DAY_PARTS: readonly { part: DayPart; en: string }[] = [
  { part: 'mañana', en: 'morning' },
  { part: 'tarde', en: 'afternoon, evening' },
  { part: 'noche', en: 'night' },
];
export const isDayPart = (s: unknown): s is DayPart => s === 'mañana' || s === 'tarde' || s === 'noche';

/** Prices in cents, or null if it isn't one. Accepts "12,50", "12.50", "12,5", "12" and "12,50 €". */
function cents(s: string): number | null {
  const m = s
    .replace(/€|euros?/gi, '')
    .trim()
    .match(/^(\d+)(?:[.,'](\d{1,2}))?$/);
  if (!m) return null;
  return Number(m[1]) * 100 + (m[2] ? Number(m[2].padEnd(2, '0')) : 0);
}

/** A time as [hour 0–11, minutes], or null. Accepts "8:30", "8.30", "8,30", "8 30", "830", "20:30" and "8". */
function clock(s: string): [number, number] | null {
  const t = s.trim();
  let m = t.match(/^(\d{1,2})(?:\s*[:.,h\s]\s*(\d{2}))?$/i);
  if (!m) {
    const d = t.match(/^(\d{1,2})(\d{2})$/);
    if (d) m = d;
  }
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h > 24 || min > 59) return null;
  return [h % 12, min];
}

/**
 * Whether what she typed means the same number as the answer. Times count with or without the 12 hours;
 * a time said with "de la tarde" etc. also needs the part of the day she picked.
 */
export function isRight(line: Pick<NumberLine, 'ask' | 'answer' | 'part'>, typed: string, part?: DayPart): boolean {
  const t = typed.trim();
  if (!t) return false;
  if (line.ask === 'time') {
    const a = clock(line.answer);
    const b = clock(t);
    return !!a && !!b && a[0] === b[0] && a[1] === b[1] && (!line.part || part === line.part);
  }
  if (line.ask === 'price') {
    const a = cents(line.answer);
    return a !== null && a === cents(t);
  }
  return /^\d+$/.test(t) && Number(t) === Number(line.answer);
}

/** The answer the way it's shown: "12,50 €", "8:30", "17:43 (5:43 pm)", "7:30 de la tarde (19:30)", "23". */
export function shownAnswer(line: Pick<NumberLine, 'ask' | 'answer' | 'part'>): string {
  if (line.ask === 'price') return `${line.answer} €`;
  const h = line.ask === 'time' ? Number(line.answer.split(':')[0]) : 0;
  const m = line.answer.split(':')[1];
  if (line.part) return `${h > 12 ? h - 12 : h}:${m} de la ${line.part}${h > 12 ? ` (${line.answer})` : ''}`;
  return h > 12 ? `${line.answer} (${h - 12}:${m} pm)` : line.answer;
}

/** What she answered, as shown back to her: "7:30", "7:30 de la mañana". */
export function shownTyped(typed: string, part?: DayPart): string {
  return part && typed ? `${typed} de la ${part}` : typed;
}

export interface NumberStat {
  tries: number;
  misses: number;
  lastOk: boolean;
  lastTs: string;
}

export function numberStats(events: EventRec[]): Map<string, NumberStat> {
  const out = new Map<string, NumberStat>();
  for (const e of events) {
    if (e.kind !== 'numbers' || !e.itemId) continue;
    const ok = !!e.data.ok;
    const s = out.get(e.itemId) ?? { tries: 0, misses: 0, lastOk: ok, lastTs: '' };
    s.tries++;
    if (!ok) s.misses++;
    if (e.ts >= s.lastTs) {
      s.lastOk = ok;
      s.lastTs = e.ts;
    }
    out.set(e.itemId, s);
  }
  return out;
}

/**
 * Ten lines for a round at a level: ones she got wrong last time come first, then ones she
 * hasn't heard, then the rest, shuffled within each group. `rand` is for tests.
 */
export function pickRound(
  lines: NumberLine[],
  level: number,
  stats: Map<string, NumberStat>,
  size = ROUND_SIZE,
  rand = Math.random,
): NumberLine[] {
  const pool = lines.filter((l) => l.level === level);
  const rank = (l: NumberLine) => {
    const s = stats.get(l.id);
    if (s && !s.lastOk) return 0;
    if (!s) return 1;
    return 2;
  };
  const keyed = pool.map((l) => ({ l, k: rank(l), r: rand() }));
  keyed.sort((a, b) => a.k - b.k || a.r - b.r);
  // Keep a few known ones in even when there are many misses, so a round never feels like a test of failures.
  const misses = keyed.filter((x) => x.k === 0).slice(0, Math.ceil(size / 2));
  const rest = keyed.filter((x) => x.k !== 0);
  const picked = [...misses, ...rest].slice(0, size);
  return picked
    .map((x) => ({ l: x.l, r: rand() }))
    .sort((a, b) => a.r - b.r)
    .map((x) => x.l);
}

/** Share of numbers and times typed right over the last `days` days. Null if none. */
export function numbersRate(events: EventRec[], days: number, now = new Date()) {
  const rows = [...numbersByLevel(events, days, now, 'numbers'), ...numbersByLevel(events, days, now, 'times')];
  const total = rows.reduce((a, r) => a + r.n, 0);
  return total ? { rate: rows.reduce((a, r) => a + r.rate * r.n, 0) / total, total } : null;
}

/** Right answers per level over the last `days` days, for one drill (levels not tried are left out). */
export function numbersByLevel(events: EventRec[], days: number, now = new Date(), drill: NumberDrill = 'numbers') {
  const since = new Set(lastDays(days, now));
  const rows = [1, 2, 3].map((level) => ({ level, n: 0, right: 0 }));
  for (const e of events) {
    if (e.kind !== 'numbers' || eventDrill(e) !== drill || !since.has(dayKey(e.ts))) continue;
    const row = rows[Number(e.data.level) - 1];
    if (!row) continue;
    row.n++;
    if (e.data.ok) row.right++;
  }
  return rows.filter((r) => r.n).map((r) => ({ level: r.level, n: r.n, rate: r.right / r.n }));
}

export interface NumberMix {
  answer: string;
  typed: string;
  count: number;
  example: string;
}

/** What she typed instead of the right number, most frequent first ("70" heard as "60"). */
export function numberMixUps(events: EventRec[], lines: NumberLine[], days: number, now = new Date()): NumberMix[] {
  const since = new Set(lastDays(days, now));
  const byId = new Map(lines.map((l) => [l.id, l]));
  const out = new Map<string, NumberMix>();
  for (const e of events) {
    if (e.kind !== 'numbers' || e.data.ok || !e.itemId || !since.has(dayKey(e.ts))) continue;
    const l = byId.get(e.itemId);
    if (!l) continue;
    const typed =
      shownTyped(String(e.data.typed ?? '').trim(), isDayPart(e.data.part) ? e.data.part : undefined) || '(nothing)';
    const key = `${l.answer}|${typed}`;
    const m = out.get(key) ?? { answer: shownAnswer(l), typed, count: 0, example: l.es };
    m.count++;
    out.set(key, m);
  }
  return [...out.values()].sort((a, b) => b.count - a.count);
}
