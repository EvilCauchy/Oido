import { computed, signal } from '@preact/signals';
import { items, packs } from './content';
import { captures, profile } from './store';
import type { CaptureRec, Item, Pack } from './types';

/**
 * In-app update markers: a "!" on the Packs tab and on a pack when lines were added or
 * changed since she last opened that pack, and on the Notes tab when an answer arrived
 * since she last opened Notes. Kept per account on this device.
 */
interface Seen {
  packs: Record<string, string>;
  notes?: string;
}

/** Markers start from here, so the first update with this feature still shows. */
export const MARKERS_FROM = '2026-12-15T00:00:00Z';

const key = (userId: string) => `oido-seen-${userId}`;
export const seen = signal<Seen>({ packs: {} });

export function loadSeen(): void {
  const p = profile.value;
  try {
    const raw = p ? localStorage.getItem(key(p.id)) : null;
    seen.value = raw ? { packs: {}, ...JSON.parse(raw) } : { packs: {} };
  } catch {
    seen.value = { packs: {} };
  }
}

function save(next: Seen): void {
  seen.value = next;
  const p = profile.value;
  if (p) localStorage.setItem(key(p.id), JSON.stringify(next));
}

export const packSeenAt = (packId: string, s: Seen = seen.value) => s.packs[packId] ?? MARKERS_FROM;

export type ItemMark = 'new' | 'updated' | null;

/** "new" if added after `since`, "updated" if only its words changed after `since`. */
export function itemMark(item: Item, since: string): ItemMark {
  if (item.added && item.added > since) return 'new';
  if (item.changed && item.changed > since) return 'updated';
  return null;
}

export function packChanges(pack: Pack, since: string): { added: number; changed: number } {
  let added = 0;
  let changed = 0;
  for (const id of pack.items) {
    const m = itemMark(items[id], since);
    if (m === 'new') added++;
    else if (m === 'updated') changed++;
  }
  return { added, changed };
}

export const updatedPacks = computed(() => {
  const s = seen.value;
  return new Set(
    packs
      .filter((pk) => {
        const c = packChanges(pk, packSeenAt(pk.id, s));
        return c.added + c.changed > 0;
      })
      .map((pk) => pk.id),
  );
});

export function markPackSeen(packId: string): void {
  save({ ...seen.value, packs: { ...seen.value.packs, [packId]: new Date().toISOString() } });
}

export const notesSeenAt = () => seen.value.notes ?? MARKERS_FROM;

/** A note that was answered (or added to the app) after `since`. */
export const answeredSince = (c: CaptureRec, since: string) =>
  (!!c.adminNote || c.status !== 'new') && c.updatedAt > since;

/** Answers that arrived since she last opened Notes. */
export const newAnswers = computed(() => {
  const since = notesSeenAt();
  return captures.value.filter((c) => answeredSince(c, since)).length;
});

export function markNotesSeen(): void {
  save({ ...seen.value, notes: new Date().toISOString() });
}

/** What a pack's changes look like in words, e.g. "3 lines added, 1 changed". */
export function changesText(c: { added: number; changed: number }): string {
  const parts: string[] = [];
  if (c.added) parts.push(`${c.added} ${c.added === 1 ? 'line' : 'lines'} added`);
  if (c.changed) parts.push(`${c.changed} changed`);
  return parts.join(', ');
}
