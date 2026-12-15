import { computed, signal } from '@preact/signals';
import { fetchLearners, fetchSnapshot, type LearnerRow, type Snapshot } from './remote';
import { profile } from './store';
import { LEARNER_NAME } from '../config';

/**
 * Teacher mode: on the admin account the tabs show the learner's data (her Today, Packs,
 * Notes and Progress). "Practise as a learner" swaps back to the learner app with the
 * admin's own test progress. The choice is kept per account on this device.
 */
const practiseKey = (userId: string) => `oido-practise-${userId}`;
const learnerKey = (userId: string) => `oido-learner-${userId}`;

export const practisingAsLearner = signal(false);

export const isAdmin = computed(() => profile.value?.role === 'admin');
export const teacherMode = computed(() => isAdmin.value && !practisingAsLearner.value);

/** Reads the saved choice once the account is known. */
export function initTeacherMode(): void {
  const p = profile.value;
  practisingAsLearner.value = !!p && localStorage.getItem(practiseKey(p.id)) === '1';
}

export function setPractising(on: boolean): void {
  const p = profile.value;
  if (p) {
    if (on) localStorage.setItem(practiseKey(p.id), '1');
    else localStorage.removeItem(practiseKey(p.id));
  }
  practisingAsLearner.value = on;
}

// ---- The learner's data, as of her last sync ------------------------------

export const learners = signal<LearnerRow[] | null>(null);
export const learnerId = signal<string | null>(null);
export const snapshot = signal<Snapshot | null>(null);
export const teacherState = signal<{ loading: boolean; error: string | null; loadedAt?: string }>({
  loading: false,
  error: null,
});

/** A learner's name as the teacher sees it: the account's display name, or LEARNER_NAME. */
export const nameOf = (l: LearnerRow | undefined) => l?.display_name?.trim() || LEARNER_NAME;

export const learnerName = computed(() => nameOf(learners.value?.find((x) => x.id === learnerId.value)));

let pending: Promise<void> | null = null;

async function load(): Promise<void> {
  const me = profile.value;
  teacherState.value = { ...teacherState.value, loading: true, error: null };
  try {
    if (!learners.value) {
      const list = (await fetchLearners()).filter((l) => l.id !== me?.id && l.role !== 'admin');
      learners.value = list;
      const saved = me ? localStorage.getItem(learnerKey(me.id)) : null;
      // The newest learner account is most likely the real one, not a test account.
      learnerId.value = list.find((l) => l.id === saved)?.id ?? list[list.length - 1]?.id ?? null;
    }
    snapshot.value = learnerId.value ? await fetchSnapshot(learnerId.value) : null;
    teacherState.value = { loading: false, error: null, loadedAt: new Date().toISOString() };
  } catch (e) {
    teacherState.value = { ...teacherState.value, loading: false, error: (e as Error).message };
  }
}

/** Loads the learner list and her data, once; later calls reuse what is loaded. */
export function ensureTeacherData(): Promise<void> {
  if (snapshot.value || teacherState.value.error) return Promise.resolve();
  pending ??= load().finally(() => (pending = null));
  return pending;
}

export function refreshTeacherData(): Promise<void> {
  pending ??= load().finally(() => (pending = null));
  return pending;
}

export function pickLearner(id: string): void {
  const me = profile.value;
  if (me) localStorage.setItem(learnerKey(me.id), id);
  learnerId.value = id;
  snapshot.value = null;
  void refreshTeacherData();
}

export function resetTeacherData(): void {
  learners.value = null;
  learnerId.value = null;
  snapshot.value = null;
  teacherState.value = { loading: false, error: null };
}
