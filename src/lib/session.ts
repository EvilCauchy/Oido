import type { CardRec, EventRec, Item, Settings, Skill } from './types';
import { cardKey, isNew, State } from './srs';
import { dayKey } from './time';

export type Variant = 'intro' | 'es-en' | 'en-es' | 'cloze' | 'ca' | 'listen';
export type EntryKind = 'new' | 'review' | 'check';

export interface QueueEntry {
  itemId: string;
  skill: Skill;
  kind: EntryKind;
}

export interface QueueInput {
  skill: Skill;
  items: Item[];
  cards: Map<string, CardRec>;
  settings: Settings;
  now: Date;
  /** New cards already introduced today for this skill. */
  newDoneToday: number;
  /** Extra new cards allowed on top of the daily limit ("learn more"). */
  extraNew?: number;
  /** Restrict to one pack. */
  packId?: string;
  packOrder: Map<string, number>;
  /** Packs that start switched off and only count once she turns them on. */
  optionalPacks?: ReadonlySet<string>;
}

/** A normal pack is on unless she switched it off; an optional pack is off unless she switched it on. */
export function packIsOn(packId: string, settings: Settings, optionalPacks: ReadonlySet<string> = new Set()): boolean {
  return optionalPacks.has(packId)
    ? (settings.activePacks ?? []).includes(packId)
    : !settings.inactivePacks.includes(packId);
}

const MAX_CHECKS = 3;

export function newCountToday(events: EventRec[], skill: Skill, now = new Date()): number {
  const today = dayKey(now);
  let n = 0;
  for (const e of events) {
    if (e.kind === 'review' && e.skill === skill && e.data.wasNew && dayKey(e.ts) === today) n++;
  }
  return n;
}

function eligible(input: QueueInput): Item[] {
  const { items, skill, settings, packId, optionalPacks } = input;
  return items.filter((it) => {
    if (packId ? it.pack !== packId : !packIsOn(it.pack, settings, optionalPacks)) return false;
    if (skill === 'listen' && !it.listen) return false;
    return true;
  });
}

/** Spreads `b` evenly through `a`. */
function interleave<T>(a: T[], b: T[]): T[] {
  if (!a.length) return b;
  if (!b.length) return a;
  const out: T[] = [];
  const step = (a.length + 1) / (b.length + 1);
  let bi = 0;
  let next = step;
  for (let i = 0; i < a.length; i++) {
    while (bi < b.length && i + 1 >= next) {
      out.push(b[bi++]);
      next += step;
    }
    out.push(a[i]);
  }
  while (bi < b.length) out.push(b[bi++]);
  return out;
}

export function buildQueue(input: QueueInput): QueueEntry[] {
  const { skill, cards, settings, now, newDoneToday, extraNew = 0, packOrder } = input;
  const pool = eligible(input);
  const size = settings.sessionSize;
  const nowIso = now.toISOString();

  const reviews: { e: QueueEntry; due: string }[] = [];
  const checks: QueueEntry[] = [];
  const fresh: { it: Item; rank: number }[] = [];

  for (const it of pool) {
    const rec = cards.get(cardKey(it.id, skill));
    if (skill === 'read' && rec?.mastered) {
      if (rec.checkDue && rec.checkDue <= nowIso) checks.push({ itemId: it.id, skill, kind: 'check' });
      continue;
    }
    if (!isNew(rec)) {
      if (rec!.fsrs!.due <= nowIso) reviews.push({ e: { itemId: it.id, skill, kind: 'review' }, due: rec!.fsrs!.due });
      continue;
    }
    // Rank new cards: lower comes first.
    let rank = 0;
    if (skill === 'read') {
      if (rec?.triage === 'unsure') rank -= 1000;
    } else {
      // Listening: start with what she already knows on paper.
      const read = cards.get(cardKey(it.id, 'read'));
      if (read?.mastered || read?.fsrs?.state === State.Review) rank -= 2000;
      else if (read?.fsrs && read.fsrs.state !== State.New) rank -= 1000;
    }
    rank += (packOrder.get(it.pack) ?? 50) * 100 + (it.priority - 1) * 20 + Math.min(it.idx, 19);
    fresh.push({ it, rank });
  }

  reviews.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  fresh.sort((a, b) => a.rank - b.rank);

  const due = reviews.slice(0, size).map((r) => r.e);
  const room = Math.max(0, size - due.length);
  const allowedNew = Math.max(0, settings.newPerDay - newDoneToday) + extraNew;
  const news = fresh.slice(0, Math.min(room, allowedNew)).map(({ it }) => ({
    itemId: it.id,
    skill,
    kind: 'new' as const,
  }));
  const spot = checks.slice(0, Math.min(MAX_CHECKS, Math.max(0, size - due.length - news.length)));

  return interleave(interleave(due, news), spot);
}

/** What is still waiting, for the home screen. */
export function dueCounts(
  input: Omit<QueueInput, 'newDoneToday' | 'settings'> & { settings: Settings; newDoneToday: number },
) {
  const pool = eligible(input);
  const nowIso = input.now.toISOString();
  let review = 0;
  let fresh = 0;
  for (const it of pool) {
    const rec = input.cards.get(cardKey(it.id, input.skill));
    if (input.skill === 'read' && rec?.mastered) {
      if (rec.checkDue && rec.checkDue <= nowIso) review++;
      continue;
    }
    if (isNew(rec)) fresh++;
    else if (rec!.fsrs!.due <= nowIso) review++;
  }
  const newToday = Math.min(fresh, Math.max(0, input.settings.newPerDay - input.newDoneToday));
  return { review, newToday, newLeft: fresh };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Picks how a card is shown. Stable for a given card and review count. */
export function pickVariant(item: Item, skill: Skill, rec: CardRec | undefined, kind: EntryKind): Variant {
  if (skill === 'listen') return 'listen';
  if (item.ca) return 'ca';
  if (kind === 'check') return 'es-en';
  if (isNew(rec)) return 'intro';
  const f = rec!.fsrs!;
  if (f.stability < 2 || f.state !== State.Review) return 'es-en';
  const options: Variant[] = ['es-en', 'en-es'];
  if (item.cloze) options.push('cloze');
  return options[hash(item.id + f.reps) % options.length];
}

/** After a grade, should the card come back later in this session? */
export function requeueAt(dueIso: string, now: Date, remaining: number): number | null {
  const mins = (new Date(dueIso).getTime() - now.getTime()) / 60_000;
  if (mins > 20) return null;
  return Math.min(remaining, mins <= 2 ? 3 : 6);
}
