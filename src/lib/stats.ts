import type { CardRec, EventRec, Item, Pack } from './types';
import { cardKey, isLearned, State } from './srs';
import { dayKey, lastDays } from './time';

const isActivity = (e: EventRec) => e.kind === 'review' || e.kind === 'comanda' || e.kind === 'numbers';

/** Consecutive study days, ending today (or yesterday if nothing yet today). */
export function streak(events: EventRec[], now = new Date()): number {
  const days = new Set(events.filter(isActivity).map((e) => dayKey(e.ts)));
  const keys = lastDays(400, now).reverse();
  let i = days.has(keys[0]) ? 0 : 1;
  let n = 0;
  for (; i < keys.length && days.has(keys[i]); i++) n++;
  return n;
}

export interface DayCount {
  day: string;
  read: number;
  listen: number;
  comanda: number;
  numbers: number;
}

export function dailyCounts(events: EventRec[], days: number, now = new Date()): DayCount[] {
  const keys = lastDays(days, now);
  const map = new Map(keys.map((k) => [k, { day: k, read: 0, listen: 0, comanda: 0, numbers: 0 }]));
  for (const e of events) {
    const row = map.get(dayKey(e.ts));
    if (!row) continue;
    if (e.kind === 'review' && e.skill === 'read') row.read++;
    else if (e.kind === 'review' && e.skill === 'listen') row.listen++;
    else if (e.kind === 'comanda') row.comanda++;
    else if (e.kind === 'numbers') row.numbers++;
  }
  return keys.map((k) => map.get(k)!);
}

/** Share of reviews not marked "Again", over the last `days` days. Null if no data. */
export function passRate(events: EventRec[], skill: 'read' | 'listen', days: number, now = new Date()) {
  const since = new Set(lastDays(days, now));
  let pass = 0;
  let total = 0;
  for (const e of events) {
    if (e.kind !== 'review' || e.skill !== skill || !since.has(dayKey(e.ts))) continue;
    if (e.data.wasNew) continue; // first sight of a card says nothing about memory
    total++;
    if (Number(e.data.rating) > 1) pass++;
  }
  return total ? { rate: pass / total, total } : null;
}

export function comandaAverage(events: EventRec[], days: number, now = new Date()) {
  const since = new Set(lastDays(days, now));
  const scores = events.filter((e) => e.kind === 'comanda' && since.has(dayKey(e.ts))).map((e) => Number(e.data.score));
  return scores.length ? { avg: scores.reduce((a, b) => a + b, 0) / scores.length, total: scores.length } : null;
}

/** Order pad average score per level, over the last `days` days. Levels not tried are left out. */
export function comandaByLevel(events: EventRec[], days: number, now = new Date()) {
  const since = new Set(lastDays(days, now));
  const rows = [1, 2, 3].map((level) => ({ level, n: 0, sum: 0 }));
  for (const e of events) {
    if (e.kind !== 'comanda' || !since.has(dayKey(e.ts))) continue;
    const row = rows[Number(e.data.level) - 1];
    if (!row) continue;
    row.n++;
    row.sum += Number(e.data.score);
  }
  return rows.filter((r) => r.n).map((r) => ({ level: r.level, n: r.n, avg: r.sum / r.n }));
}

export interface PackProgress {
  pack: Pack;
  total: number;
  mastered: number;
  learned: number;
  learning: number;
  fresh: number;
}

export function packProgress(pack: Pack, cards: Map<string, CardRec>): PackProgress {
  let mastered = 0;
  let learned = 0;
  let learning = 0;
  for (const id of pack.items) {
    const rec = cards.get(cardKey(id, 'read'));
    if (rec?.mastered) mastered++;
    else if (isLearned(rec)) learned++;
    else if (rec?.fsrs && rec.fsrs.state !== State.New) learning++;
  }
  const total = pack.items.length;
  return { pack, total, mastered, learned, learning, fresh: total - mastered - learned - learning };
}

export function learnedCount(cards: Map<string, CardRec>, skill: 'read' | 'listen'): number {
  let n = 0;
  for (const c of cards.values()) if (c.skill === skill && isLearned(c)) n++;
  return n;
}

export interface Trouble {
  item: Item;
  skill: 'read' | 'listen';
  misses: number;
}

/** Items she keeps missing recently (counts "Again" in the last 30 days). */
export function troubleItems(events: EventRec[], items: Record<string, Item>, limit = 10, now = new Date()): Trouble[] {
  const since = new Set(lastDays(30, now));
  const misses = new Map<string, Trouble>();
  for (const e of events) {
    if (e.kind !== 'review' || !e.itemId || Number(e.data.rating) !== 1 || e.data.wasNew) continue;
    if (!since.has(dayKey(e.ts))) continue;
    const item = items[e.itemId];
    if (!item) continue;
    const skill = e.skill === 'listen' ? 'listen' : 'read';
    const k = `${e.itemId}|${skill}`;
    const t = misses.get(k) ?? { item, skill, misses: 0 };
    t.misses++;
    misses.set(k, t);
  }
  return [...misses.values()].sort((a, b) => b.misses - a.misses).slice(0, limit);
}

/** Known on paper (learned or mastered in reading) but missed when listening in the last 30 days. */
export function paperNotEar(
  events: EventRec[],
  cards: Map<string, CardRec>,
  items: Record<string, Item>,
  limit = 10,
  now = new Date(),
): Trouble[] {
  return troubleItems(events, items, 200, now)
    .filter((t) => t.skill === 'listen' && isLearned(cards.get(cardKey(t.item.id, 'read'))))
    .slice(0, limit);
}

export function reviewsToday(events: EventRec[], now = new Date()): number {
  const today = dayKey(now);
  return events.filter((e) => isActivity(e) && dayKey(e.ts) === today).length;
}

export function minutesToday(events: EventRec[], now = new Date()): number {
  const today = dayKey(now);
  let ms = 0;
  for (const e of events) {
    if (!isActivity(e) || dayKey(e.ts) !== today) continue;
    ms += Math.min(Number(e.data.ms ?? 0), 120_000);
  }
  return Math.round(ms / 60_000);
}
