import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type Grade } from 'ts-fsrs';
import type { CardRec, CardState, Skill, StoredFsrs } from './types';
import { addDays } from './time';

export { Rating, State };
export type { Grade };

const scheduler = fsrs(
  generatorParameters({
    request_retention: 0.9,
    maximum_interval: 365,
    enable_fuzz: true,
    learning_steps: ['1m', '10m'],
    relearning_steps: ['10m'],
  }),
);

/** First spot-check of a mastered item, in days; doubles after each pass. */
export const MASTERED_FIRST_CHECK = 60;
const MASTERED_MAX_GAP = 365;

export const cardKey = (itemId: string, skill: Skill) => `${itemId}|${skill}`;

export function toStored(c: Card): StoredFsrs {
  return {
    due: c.due.toISOString(),
    stability: c.stability,
    difficulty: c.difficulty,
    elapsed_days: c.elapsed_days,
    scheduled_days: c.scheduled_days,
    learning_steps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    ...(c.last_review ? { last_review: c.last_review.toISOString() } : {}),
  };
}

export function fromStored(s: StoredFsrs): Card {
  return {
    due: new Date(s.due),
    stability: s.stability,
    difficulty: s.difficulty,
    elapsed_days: s.elapsed_days,
    scheduled_days: s.scheduled_days,
    learning_steps: s.learning_steps ?? 0,
    reps: s.reps,
    lapses: s.lapses,
    state: s.state as State,
    ...(s.last_review ? { last_review: new Date(s.last_review) } : {}),
  };
}

function baseRec(rec: CardRec | undefined, itemId: string, skill: Skill, now: Date): CardRec {
  return rec
    ? { ...rec }
    : { key: cardKey(itemId, skill), itemId, skill, updatedAt: now.toISOString(), dirty: 1 };
}

function touch(rec: CardRec, now: Date): CardRec {
  rec.updatedAt = now.toISOString();
  rec.dirty = 1;
  return rec;
}

export function isNew(rec: CardRec | undefined): boolean {
  return !rec?.fsrs || rec.fsrs.state === State.New;
}

/** When each grade would bring the card back, for the hints under the buttons. */
export function previewDue(rec: CardRec | undefined, now: Date): Record<Grade, Date> {
  const card = rec?.fsrs ? fromStored(rec.fsrs) : createEmptyCard(now);
  const p = scheduler.repeat(card, now);
  return {
    [Rating.Again]: p[Rating.Again].card.due,
    [Rating.Hard]: p[Rating.Hard].card.due,
    [Rating.Good]: p[Rating.Good].card.due,
    [Rating.Easy]: p[Rating.Easy].card.due,
  } as Record<Grade, Date>;
}

/** Applies a review grade. Returns the updated record. */
export function applyGrade(
  rec: CardRec | undefined,
  itemId: string,
  skill: Skill,
  grade: Grade,
  now: Date,
): CardRec {
  const out = baseRec(rec, itemId, skill, now);
  const card = out.fsrs ? fromStored(out.fsrs) : createEmptyCard(now);
  out.fsrs = toStored(scheduler.next(card, now, grade).card);
  return touch(out, now);
}

export function markMastered(rec: CardRec | undefined, itemId: string, skill: Skill, now: Date): CardRec {
  const out = baseRec(rec, itemId, skill, now);
  out.mastered = true;
  out.masteredAt = now.toISOString();
  out.checkGapDays = MASTERED_FIRST_CHECK;
  out.checkDue = addDays(now, MASTERED_FIRST_CHECK).toISOString();
  return touch(out, now);
}

/** Puts a mastered item back into normal practice, due now. */
export function unmaster(rec: CardRec | undefined, itemId: string, skill: Skill, now: Date): CardRec {
  const out = baseRec(rec, itemId, skill, now);
  out.mastered = false;
  delete out.checkDue;
  delete out.checkGapDays;
  delete out.masteredAt;
  if (out.fsrs) out.fsrs = { ...out.fsrs, due: now.toISOString() };
  return touch(out, now);
}

/** Result of a spot-check on a mastered item. A miss puts it back into practice. */
export function applyCheck(rec: CardRec, grade: Grade, now: Date): CardRec {
  if (grade === Rating.Again) {
    const back = unmaster(rec, rec.itemId, rec.skill, now);
    return applyGrade(back, rec.itemId, rec.skill, Rating.Again, now);
  }
  const out = { ...rec };
  const gap = Math.min(MASTERED_MAX_GAP, (out.checkGapDays ?? MASTERED_FIRST_CHECK) * 2);
  out.checkGapDays = gap;
  out.checkDue = addDays(now, gap).toISOString();
  return touch(out, now);
}

export function setTriage(
  rec: CardRec | undefined,
  itemId: string,
  triage: NonNullable<CardState['triage']>,
  now: Date,
): CardRec {
  const out = baseRec(rec, itemId, 'read', now);
  out.triage = triage;
  return touch(out, now);
}

/** "Learned" for progress purposes: past the learning steps, or marked mastered. */
export function isLearned(rec: CardRec | undefined): boolean {
  if (!rec) return false;
  if (rec.mastered) return true;
  return rec.fsrs?.state === State.Review;
}
