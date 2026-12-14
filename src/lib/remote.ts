import { addDays } from './time';
import { fetchAll, supabase } from './supabase';
import type { CaptureKind, CaptureRec, CaptureStatus, CardRec, CardState, EventRec, Skill } from './types';
import { cardKey } from './srs';
import { HISTORY_DAYS } from '../config';
import { latestAbout, type AboutSaved } from './about';

export interface CardRow {
  user_id: string;
  item_id: string;
  skill: string;
  state: CardState;
  updated_at: string;
  synced_at?: string;
}

export interface EventRow {
  id: string;
  user_id: string;
  ts: string;
  kind: string;
  item_id: string | null;
  skill: string | null;
  data: Record<string, unknown>;
  received_at?: string;
}

export interface CaptureRow {
  id: string;
  user_id: string;
  kind: CaptureKind | null;
  created_at: string;
  updated_at: string;
  text: string;
  context: string | null;
  guess: string | null;
  status: CaptureStatus;
  admin_note: string | null;
}

export function cardToRow(c: CardRec, userId: string): CardRow {
  const { fsrs, mastered, masteredAt, checkDue, checkGapDays, triage } = c;
  const state: CardState = { fsrs, mastered, masteredAt, checkDue, checkGapDays, triage };
  for (const k of Object.keys(state) as (keyof CardState)[]) if (state[k] === undefined) delete state[k];
  return { user_id: userId, item_id: c.itemId, skill: c.skill, state, updated_at: c.updatedAt };
}

export function rowToCard(r: CardRow): CardRec {
  const skill = r.skill as Skill;
  return { ...r.state, key: cardKey(r.item_id, skill), itemId: r.item_id, skill, updatedAt: r.updated_at, dirty: 0 };
}

export function eventToRow(e: EventRec, userId: string): EventRow {
  return {
    id: e.id,
    user_id: userId,
    ts: e.ts,
    kind: e.kind,
    item_id: e.itemId ?? null,
    skill: e.skill ?? null,
    data: e.data,
  };
}

export function rowToEvent(r: EventRow): EventRec {
  return {
    id: r.id,
    ts: r.ts,
    kind: r.kind as EventRec['kind'],
    itemId: r.item_id ?? undefined,
    skill: r.skill ?? undefined,
    data: r.data ?? {},
    synced: 1,
  };
}

export function captureToRow(c: CaptureRec, userId: string): Omit<CaptureRow, 'status' | 'admin_note'> {
  return {
    id: c.id,
    user_id: userId,
    kind: c.kind ?? 'heard',
    created_at: c.createdAt,
    updated_at: c.updatedAt,
    text: c.text,
    context: c.context,
    guess: c.guess ?? null,
  };
}

export function rowToCapture(r: CaptureRow): CaptureRec {
  return {
    id: r.id,
    kind: r.kind === 'request' ? 'request' : 'heard',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    text: r.text,
    context: r.context ?? '',
    guess: r.guess ?? undefined,
    status: r.status,
    adminNote: r.admin_note ?? undefined,
    synced: 1,
  };
}

// ---- Teacher view -------------------------------------------------------

export interface LearnerRow {
  id: string;
  display_name: string | null;
  role: string;
}

export async function fetchLearners(): Promise<LearnerRow[]> {
  const { data, error } = await supabase.from('profiles').select('id, display_name, role').order('created_at');
  if (error) throw new Error(error.message);
  return (data ?? []) as LearnerRow[];
}

export interface Snapshot {
  cards: Map<string, CardRec>;
  events: EventRec[];
  captures: CaptureRec[];
  about: AboutSaved | null;
}

export async function fetchSnapshot(userId: string): Promise<Snapshot> {
  const since = addDays(new Date(), -HISTORY_DAYS).toISOString();
  const [cardRows, eventRows, captureRows, aboutRows] = await Promise.all([
    fetchAll<CardRow>((a, b) => supabase.from('card_states').select('*').eq('user_id', userId).range(a, b)),
    fetchAll<EventRow>((a, b) =>
      supabase.from('events').select('*').eq('user_id', userId).gte('ts', since).order('ts').range(a, b),
    ),
    fetchAll<CaptureRow>((a, b) =>
      supabase.from('captures').select('*').eq('user_id', userId).order('created_at', { ascending: false }).range(a, b),
    ),
    // "About me": only the newest answers count, however old.
    supabase
      .from('events')
      .select('*')
      .eq('user_id', userId)
      .eq('kind', 'about')
      .order('ts', { ascending: false })
      .limit(1)
      .then(({ data }) => (data ?? []) as EventRow[]),
  ]);
  return {
    cards: new Map(cardRows.map((r) => [cardKey(r.item_id, r.skill as Skill), rowToCard(r)])),
    events: eventRows.map(rowToEvent),
    captures: captureRows.map(rowToCapture),
    about: latestAbout(aboutRows.map(rowToEvent)),
  };
}

export async function updateCaptureStatus(id: string, status: CaptureStatus, adminNote?: string): Promise<void> {
  const { error } = await supabase
    .from('captures')
    .update({ status, admin_note: adminNote ?? null, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
}
