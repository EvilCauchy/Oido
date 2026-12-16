import { signal } from '@preact/signals';
import { supabase } from './supabase';

/**
 * Startup messages: the teacher writes a short message on her page; the learner sees it at the top of
 * Today the first time she opens the app after it was sent, and then never again (seen_at is set).
 * With no new message, Today looks as it always does.
 * Table public.messages (supabase/setup.sql): the admin writes and deletes, she reads hers and sets seen_at.
 */
export interface MessageRow {
  id: string;
  user_id: string;
  created_at: string;
  text: string;
  seen_at: string | null;
}

export const MESSAGE_MAX = 2000;

// ---- Learner side -------------------------------------------------------

/** Messages waiting to show on Today, oldest first. They stay until she closes them or the app restarts. */
export const startupMessages = signal<MessageRow[]>([]);

const shownKey = (userId: string) => `oido-messages-shown-${userId}`;

function shownIds(userId: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(shownKey(userId)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Kept on the device too, so a message shown while the "seen" mark couldn't be sent doesn't show twice here. */
function rememberShown(userId: string, ids: string[]): void {
  const all = [...new Set([...shownIds(userId), ...ids])].slice(-50);
  localStorage.setItem(shownKey(userId), JSON.stringify(all));
}

/** Looks for messages she hasn't seen. Quiet when offline, or before the messages table is set up. */
export async function pullStartupMessages(userId: string): Promise<void> {
  const { data, error } = await supabase
    .from('messages')
    .select('id, user_id, created_at, text, seen_at')
    .eq('user_id', userId)
    .is('seen_at', null)
    .order('created_at')
    .limit(5);
  if (error || !data) return;
  const rows = data as MessageRow[];
  const shown = new Set(shownIds(userId));
  // Shown on this device, but the "seen" mark didn't reach the server: send it again.
  const again = rows.filter((m) => shown.has(m.id)).map((m) => m.id);
  if (again.length) void markSeen(userId, again);
  const onScreen = new Set(startupMessages.value.map((m) => m.id));
  const fresh = rows.filter((m) => !shown.has(m.id) && !onScreen.has(m.id));
  if (fresh.length) startupMessages.value = [...startupMessages.value, ...fresh];
}

/** Called when Today shows the messages: from now on they don't show again, on any device. */
export async function markSeen(userId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  rememberShown(userId, ids);
  try {
    await supabase.from('messages').update({ seen_at: new Date().toISOString() }).in('id', ids).is('seen_at', null);
  } catch {
    /* offline: sent again at the next check */
  }
}

export function closeStartupMessages(): void {
  startupMessages.value = [];
}

// ---- Teacher side -------------------------------------------------------

/** "Not set up" when the table doesn't exist yet (setup.sql not run again since 16 Dec). */
export function messagesError(e: { message: string; code?: string }): string {
  if (e.code === 'PGRST205' || e.code === '42P01' || /schema cache|does not exist/i.test(e.message))
    return 'not set up';
  return e.message;
}

/** Her last messages, newest first, or an error. */
export async function fetchMessages(userId: string): Promise<{ rows: MessageRow[]; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from('messages')
      .select('id, user_id, created_at, text, seen_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(10);
    if (error) return { rows: [], error: messagesError(error) };
    return { rows: (data ?? []) as MessageRow[], error: null };
  } catch (e) {
    return { rows: [], error: (e as Error).message };
  }
}

export async function sendMessage(userId: string, text: string): Promise<MessageRow> {
  const row = { id: crypto.randomUUID(), user_id: userId, text: text.trim() };
  const { data, error } = await supabase
    .from('messages')
    .insert(row)
    .select('id, user_id, created_at, text, seen_at')
    .single();
  if (error) throw new Error(messagesError(error));
  return data as MessageRow;
}

export async function deleteMessage(id: string): Promise<void> {
  const { error } = await supabase.from('messages').delete().eq('id', id);
  if (error) throw new Error(messagesError(error));
}
