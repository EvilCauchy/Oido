import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CaptureRec, CardRec, EventRec } from './types';

interface OidoSchema extends DBSchema {
  cards: { key: string; value: CardRec };
  events: { key: string; value: EventRec; indexes: { ts: string; synced: number } };
  captures: { key: string; value: CaptureRec };
  meta: { key: string; value: unknown };
}

export type OidoDB = IDBPDatabase<OidoSchema>;

/** One database per signed-in user, so two people can share a phone safely. */
export function openUserDB(userId: string): Promise<OidoDB> {
  return openDB<OidoSchema>(`oido-${userId}`, 1, {
    upgrade(db) {
      db.createObjectStore('cards', { keyPath: 'key' });
      const ev = db.createObjectStore('events', { keyPath: 'id' });
      ev.createIndex('ts', 'ts');
      ev.createIndex('synced', 'synced');
      db.createObjectStore('captures', { keyPath: 'id' });
      db.createObjectStore('meta');
    },
  });
}
