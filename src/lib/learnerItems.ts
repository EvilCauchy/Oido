import { cardKey, isLearned, State } from './srs';
import type { CardRec, EventRec, Item, Pack, Skill } from './types';

/** Where an item stands for one skill. */
export type SkillStage = 'new' | 'learning' | 'learned' | 'mastered';

export interface SkillInfo {
  stage: SkillStage;
  /** Reviews so far. */
  reps: number;
  /** Times forgotten after being learned. */
  lapses: number;
  /** "Missed" in the last 30 days, not counting the first time she saw it. */
  misses30: number;
  last?: string;
  due?: string;
}

export interface Review {
  ts: string;
  skill: Skill;
  rating: number;
  /** The first time she saw the card: a miss then says nothing about memory. */
  wasNew?: boolean;
}

export interface ItemInfo {
  item: Item;
  read: SkillInfo;
  listen: SkillInfo;
  /** Her choice when sorting the pack: know it, not sure, new. */
  triage?: 'know' | 'unsure' | 'new';
  struggling: boolean;
  /** Newest first. */
  history: Review[];
}

export const GRADE_NAME: Record<number, string> = { 1: 'Missed', 2: 'Hard', 3: 'Good', 4: 'Easy' };
export const STAGE_NAME: Record<SkillStage, string> = {
  new: 'Not started',
  learning: 'Learning',
  learned: 'Learned',
  mastered: 'Mastered',
};

/** Two misses in 30 days, or three lapses ever, marks an item as one she struggles with. */
const STRUGGLE_MISSES = 2;
const STRUGGLE_LAPSES = 3;

export function stageOf(rec: CardRec | undefined): SkillStage {
  if (rec?.mastered) return 'mastered';
  if (isLearned(rec)) return 'learned';
  if (rec?.fsrs && rec.fsrs.state !== State.New) return 'learning';
  return 'new';
}

function skillInfo(rec: CardRec | undefined, reviews: Review[], skill: Skill, since: string): SkillInfo {
  const mine = reviews.filter((r) => r.skill === skill);
  return {
    stage: stageOf(rec),
    reps: rec?.fsrs?.reps ?? 0,
    lapses: rec?.fsrs?.lapses ?? 0,
    misses30: mine.filter((r) => r.rating === 1 && r.ts >= since && !r.wasNew).length,
    last: rec?.fsrs?.last_review ?? mine[0]?.ts,
    due: rec?.mastered ? rec.checkDue : rec?.fsrs?.due,
  };
}

/** Reviews per item, newest first. */
export function reviewsByItem(events: EventRec[]): Map<string, Review[]> {
  const out = new Map<string, Review[]>();
  for (const e of events) {
    if (e.kind !== 'review' || !e.itemId) continue;
    const list = out.get(e.itemId) ?? [];
    list.push({
      ts: e.ts,
      skill: e.skill === 'listen' ? 'listen' : 'read',
      rating: Number(e.data.rating),
      wasNew: !!e.data.wasNew,
    });
    out.set(e.itemId, list);
  }
  for (const list of out.values()) list.sort((a, b) => (a.ts < b.ts ? 1 : -1));
  return out;
}

export function itemInfo(
  item: Item,
  cards: Map<string, CardRec>,
  reviews: Map<string, Review[]>,
  now = new Date(),
): ItemInfo {
  const since = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  const history = reviews.get(item.id) ?? [];
  const readRec = cards.get(cardKey(item.id, 'read'));
  const read = skillInfo(readRec, history, 'read', since);
  const listen = skillInfo(cards.get(cardKey(item.id, 'listen')), history, 'listen', since);
  const struggling =
    read.misses30 + listen.misses30 >= STRUGGLE_MISSES || Math.max(read.lapses, listen.lapses) >= STRUGGLE_LAPSES;
  return { item, read, listen, triage: readRec?.triage, struggling, history };
}

/** Every item of a pack, as the learner stands with it. */
export function packInfo(
  pack: Pack,
  items: Record<string, Item>,
  cards: Map<string, CardRec>,
  reviews: Map<string, Review[]>,
  now = new Date(),
): ItemInfo[] {
  return pack.items.filter((id) => items[id]).map((id) => itemInfo(items[id], cards, reviews, now));
}

export type ItemFilter = 'all' | 'struggling' | 'unsure' | 'mastered' | 'unstarted';

export const FILTERS: { id: ItemFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'struggling', label: 'Struggling' },
  { id: 'unsure', label: 'Not sure' },
  { id: 'mastered', label: 'Mastered' },
  { id: 'unstarted', label: 'Not started' },
];

export function matches(info: ItemInfo, f: ItemFilter): boolean {
  switch (f) {
    case 'all':
      return true;
    case 'struggling':
      return info.struggling;
    case 'unsure':
      return info.triage === 'unsure';
    case 'mastered':
      return info.read.stage === 'mastered' || info.listen.stage === 'mastered';
    case 'unstarted':
      return info.read.stage === 'new' && info.listen.stage === 'new';
  }
}

/** Struggling items first (most misses first), the rest in pack order. */
export function byNeed(list: ItemInfo[]): ItemInfo[] {
  const misses = (i: ItemInfo) => i.read.misses30 + i.listen.misses30;
  return list
    .map((info, i) => ({ info, i }))
    .sort((a, b) => {
      if (a.info.struggling !== b.info.struggling) return a.info.struggling ? -1 : 1;
      if (a.info.struggling) return misses(b.info) - misses(a.info) || a.i - b.i;
      return a.i - b.i;
    })
    .map((x) => x.info);
}
