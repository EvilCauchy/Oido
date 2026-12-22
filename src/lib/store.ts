import { signal } from '@preact/signals';
import { HISTORY_DAYS } from '../config';
import { about, latestAbout, pickAnswers, type AboutMe, type AboutSaved } from './about';
import { openUserDB, type OidoDB } from './db';
import { addDays, uuid } from './time';
import type { CaptureKind, CaptureRec, CardRec, EventKind, EventRec, Profile, Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  rate: 1,
  voicePref: 'mix',
  newPerDay: 10,
  sessionSize: 20,
  inactivePacks: [],
  activePacks: [],
  autoPlayRead: false,
  christmasLook: true,
};

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error' | 'local';

export const profile = signal<Profile | null>(null);
export const cards = signal<Map<string, CardRec>>(new Map());
export const events = signal<EventRec[]>([]);
export const captures = signal<CaptureRec[]>([]);
export const settings = signal<Settings>(DEFAULT_SETTINGS);
export const syncState = signal<{ status: SyncStatus; last?: string; pending: number; error?: string }>({
  status: 'idle',
  pending: 0,
});

let db: OidoDB | null = null;

export function getDB(): OidoDB {
  if (!db) throw new Error('Data not loaded yet');
  return db;
}

const settingsKey = (userId: string) => `oido-settings-${userId}`;

export async function openUserData(p: Profile): Promise<void> {
  db = await openUserDB(p.id);
  const since = addDays(new Date(), -HISTORY_DAYS).toISOString();
  const [cardList, recent, captureList, last, aboutMe] = await Promise.all([
    db.getAll('cards'),
    db.getAllFromIndex('events', 'ts', IDBKeyRange.lowerBound(since)),
    db.getAll('captures'),
    db.get('meta', 'lastSync') as Promise<string | undefined>,
    db.get('meta', 'aboutMe') as Promise<AboutSaved | undefined>,
  ]);
  about.value = aboutMe ? { ts: aboutMe.ts, answers: pickAnswers(aboutMe.answers) } : latestAbout(recent);
  cards.value = new Map(cardList.map((c) => [c.key, c]));
  events.value = recent.sort((a, b) => (a.ts < b.ts ? -1 : 1));
  captures.value = captureList.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  try {
    const s = JSON.parse(localStorage.getItem(settingsKey(p.id)) ?? '{}');
    settings.value = { ...DEFAULT_SETTINGS, ...s };
  } catch {
    settings.value = DEFAULT_SETTINGS;
  }
  syncState.value = { ...syncState.value, last: last ?? undefined };
  profile.value = p;
  await refreshPending();
}

export function closeUserData(): void {
  db?.close();
  db = null;
  profile.value = null;
  cards.value = new Map();
  events.value = [];
  captures.value = [];
  about.value = null;
}

/** Saves her "About me" answers; they reach the teacher with the next sync. */
export async function saveAbout(answers: AboutMe): Promise<void> {
  const ev = await addEvent('about', { data: { ...answers } });
  await rememberAbout({ answers, ts: ev.ts });
}

/** Keeps the newest answers on this device (also used when they arrive from another device). */
export async function rememberAbout(saved: AboutSaved): Promise<void> {
  if (about.value && about.value.ts >= saved.ts) return;
  await getDB().put('meta', saved, 'aboutMe');
  about.value = saved;
}

export function saveSettings(patch: Partial<Settings>): void {
  settings.value = { ...settings.value, ...patch };
  const p = profile.value;
  if (p) localStorage.setItem(settingsKey(p.id), JSON.stringify(settings.value));
}

export async function putCards(recs: CardRec[]): Promise<void> {
  if (!recs.length) return;
  const tx = getDB().transaction('cards', 'readwrite');
  await Promise.all([...recs.map((r) => tx.store.put(r)), tx.done]);
  const next = new Map(cards.value);
  for (const r of recs) next.set(r.key, r);
  cards.value = next;
  await refreshPending();
}

export async function addEvent(
  kind: EventKind,
  fields: { itemId?: string; skill?: string; data?: Record<string, unknown> } = {},
): Promise<EventRec> {
  const ev: EventRec = {
    id: uuid(),
    ts: new Date().toISOString(),
    kind,
    itemId: fields.itemId,
    skill: fields.skill,
    data: fields.data ?? {},
    synced: 0,
  };
  await getDB().put('events', ev);
  events.value = [...events.value, ev];
  await refreshPending();
  return ev;
}

export async function addCapture(fields: {
  kind: CaptureKind;
  text: string;
  context: string;
  guess?: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const rec: CaptureRec = {
    id: uuid(),
    kind: fields.kind,
    createdAt: now,
    updatedAt: now,
    text: fields.text.trim(),
    context: fields.context,
    guess: fields.guess?.trim() || undefined,
    status: 'new',
    synced: 0,
  };
  await getDB().put('captures', rec);
  captures.value = [rec, ...captures.value];
  await refreshPending();
}

export async function refreshPending(): Promise<void> {
  if (!db) return;
  const [ev, cap] = await Promise.all([
    db.countFromIndex('events', 'synced', 0),
    db.getAll('captures').then((l) => l.filter((c) => !c.synced).length),
  ]);
  let dirty = 0;
  for (const c of cards.value.values()) if (c.dirty) dirty++;
  syncState.value = { ...syncState.value, pending: ev + cap + dirty };
}
