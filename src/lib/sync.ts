import { HISTORY_DAYS } from '../config';
import { fetchAll, supabase } from './supabase';
import { captures, cards, events, getDB, profile, refreshPending, rememberAbout, syncState } from './store';
import { about, latestAbout } from './about';
import {
  captureToRow,
  cardToRow,
  eventToRow,
  rowToCapture,
  rowToCard,
  rowToEvent,
  type CaptureRow,
  type CardRow,
  type EventRow,
} from './remote';
import { addDays } from './time';
import { pullStartupMessages } from './messages';
import type { CaptureRec, CardRec } from './types';

const CHUNK = 500;
let running: Promise<void> | null = null;

function chunks<T>(list: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += CHUNK) out.push(list.slice(i, i + CHUNK));
  return out;
}

/** Sends local changes up and pulls changes made on other devices or by the teacher. */
export function syncNow(): Promise<void> {
  if (!running) running = doSync().finally(() => (running = null));
  return running;
}

async function doSync(): Promise<void> {
  const p = profile.value;
  if (!p) return;
  if (p.id === 'demo') {
    syncState.value = { ...syncState.value, status: 'local' };
    return;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    syncState.value = { ...syncState.value, status: 'offline' };
    return;
  }
  syncState.value = { ...syncState.value, status: 'syncing', error: undefined };
  const db = getDB();
  try {
    // 1. Card states (last write wins, by updatedAt).
    const dirty = [...cards.value.values()].filter((c) => c.dirty);
    for (const part of chunks(dirty)) {
      const { error } = await supabase
        .from('card_states')
        .upsert(part.map((c) => cardToRow(c, p.id)), { onConflict: 'user_id,item_id,skill' });
      if (error) throw new Error(error.message);
    }
    if (dirty.length) {
      const tx = db.transaction('cards', 'readwrite');
      const cleaned: CardRec[] = [];
      for (const c of dirty) {
        const current = await tx.store.get(c.key);
        if (current && current.updatedAt === c.updatedAt) {
          const clean = { ...current, dirty: 0 as const };
          await tx.store.put(clean);
          cleaned.push(clean);
        }
      }
      await tx.done;
      const next = new Map(cards.value);
      for (const c of cleaned) if (next.get(c.key)?.updatedAt === c.updatedAt) next.set(c.key, c);
      cards.value = next;
    }

    // 2. Events (never change once written).
    const unsent = await db.getAllFromIndex('events', 'synced', 0);
    for (const part of chunks(unsent)) {
      const { error } = await supabase
        .from('events')
        .upsert(part.map((e) => eventToRow(e, p.id)), { onConflict: 'id', ignoreDuplicates: true });
      if (error) throw new Error(error.message);
      const tx = db.transaction('events', 'readwrite');
      await Promise.all([...part.map((e) => tx.store.put({ ...e, synced: 1 })), tx.done]);
    }
    if (unsent.length) {
      const sent = new Set(unsent.map((e) => e.id));
      events.value = events.value.map((e) => (sent.has(e.id) ? { ...e, synced: 1 } : e));
    }

    // 3. "Heard it" notes.
    const allCaptures = await db.getAll('captures');
    const newCaptures = allCaptures.filter((c) => !c.synced);
    if (newCaptures.length) {
      const { error } = await supabase
        .from('captures')
        .upsert(newCaptures.map((c) => captureToRow(c, p.id)), { onConflict: 'id', ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }

    // 4. Pull: card states changed elsewhere.
    // Uses the server's own clock (synced_at), so a phone with a wrong clock can't hide changes.
    const lastCardPull = ((await db.get('meta', 'lastCardPull')) as string | undefined) ?? '1970-01-01T00:00:00Z';
    const remoteCards = await fetchAll<CardRow>((a, b) =>
      supabase
        .from('card_states')
        .select('*')
        .eq('user_id', p.id)
        .gt('synced_at', lastCardPull)
        .order('synced_at')
        .range(a, b),
    );
    if (remoteCards.length) {
      const tx = db.transaction('cards', 'readwrite');
      const changed: CardRec[] = [];
      for (const row of remoteCards) {
        const incoming = rowToCard(row);
        const local = await tx.store.get(incoming.key);
        if (!local || new Date(incoming.updatedAt) > new Date(local.updatedAt)) {
          await tx.store.put(incoming);
          changed.push(incoming);
        }
      }
      await tx.done;
      if (changed.length) {
        const next = new Map(cards.value);
        for (const c of changed) next.set(c.key, c);
        cards.value = next;
      }
      const newest = remoteCards[remoteCards.length - 1].synced_at;
      if (newest) await db.put('meta', newest, 'lastCardPull');
    }

    // 5. Pull: events recorded on other devices (needed for streaks and daily limits).
    const lastEventPull =
      ((await db.get('meta', 'lastEventPull')) as string | undefined) ??
      addDays(new Date(), -HISTORY_DAYS).toISOString();
    const remoteEvents = await fetchAll<EventRow>((a, b) =>
      supabase.from('events').select('*').eq('user_id', p.id).gt('received_at', lastEventPull).order('received_at').range(a, b),
    );
    if (remoteEvents.length) {
      const known = new Set(events.value.map((e) => e.id));
      const fresh = remoteEvents.filter((r) => !known.has(r.id)).map(rowToEvent);
      if (fresh.length) {
        const tx = db.transaction('events', 'readwrite');
        await Promise.all([...fresh.map((e) => tx.store.put(e)), tx.done]);
        events.value = [...events.value, ...fresh].sort((a, b) => (a.ts < b.ts ? -1 : 1));
        const a = latestAbout(fresh);
        if (a) await rememberAbout(a);
      }
      const newest = remoteEvents[remoteEvents.length - 1].received_at;
      if (newest) await db.put('meta', newest, 'lastEventPull');
    }

    // On a new device, "About me" answers saved before the history window are fetched once.
    if (!about.value && !(await db.get('meta', 'aboutChecked'))) {
      const { data } = await supabase
        .from('events')
        .select('*')
        .eq('user_id', p.id)
        .eq('kind', 'about')
        .order('ts', { ascending: false })
        .limit(1);
      const a = latestAbout(((data ?? []) as EventRow[]).map(rowToEvent));
      if (a) await rememberAbout(a);
      await db.put('meta', true, 'aboutChecked');
    }

    // 6. Pull: notes, with the teacher's replies.
    const captureRows = await fetchAll<CaptureRow>((a, b) =>
      supabase.from('captures').select('*').eq('user_id', p.id).order('created_at', { ascending: false }).range(a, b),
    );
    if (captureRows.length || newCaptures.length) {
      const tx = db.transaction('captures', 'readwrite');
      const merged = new Map<string, CaptureRec>(allCaptures.map((c) => [c.id, { ...c, synced: 1 as const }]));
      for (const r of captureRows) merged.set(r.id, rowToCapture(r));
      await Promise.all([...[...merged.values()].map((c) => tx.store.put(c)), tx.done]);
      captures.value = [...merged.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    }

    // 7. A startup message from the teacher, shown on Today (quiet if the table isn't set up yet).
    if (p.role !== 'admin') await pullStartupMessages(p.id).catch(() => undefined);

    const last = new Date().toISOString();
    await db.put('meta', last, 'lastSync');
    syncState.value = { ...syncState.value, status: 'idle', last, error: undefined };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const offline = /fetch|network|load failed/i.test(msg);
    syncState.value = { ...syncState.value, status: offline ? 'offline' : 'error', error: offline ? undefined : msg };
  } finally {
    await refreshPending();
  }
}

/** Sync on start, when the connection comes back, when the app returns to the screen, and every few minutes. */
export function startAutoSync(): () => void {
  const onOnline = () => void syncNow();
  const onVisible = () => {
    if (document.visibilityState === 'visible') void syncNow();
  };
  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onVisible);
  const timer = window.setInterval(() => void syncNow(), 5 * 60_000);
  void syncNow();
  return () => {
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisible);
    window.clearInterval(timer);
  };
}
