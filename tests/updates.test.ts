import { describe, expect, it } from 'vitest';
import { answeredSince, changesText, itemMark, packChanges } from '../src/lib/updates';
import type { CaptureRec, Item, Pack } from '../src/lib/types';

const item = (id: string, added?: string, changed?: string): Item => ({
  id,
  pack: 'p',
  es: `{${id}}`,
  en: id,
  priority: 2,
  listen: true,
  cloze: true,
  idx: 0,
  added,
  changed,
});

describe('update markers', () => {
  const since = '2026-12-15T00:00:00Z';

  it('marks lines added or changed after the last visit', () => {
    expect(itemMark(item('a', '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z'), since)).toBe(null);
    expect(itemMark(item('b', '2026-12-15T08:00:00Z', '2026-12-15T08:00:00Z'), since)).toBe('new');
    expect(itemMark(item('c', '2026-12-13T00:00:00Z', '2026-12-16T09:00:00Z'), since)).toBe('updated');
    expect(itemMark(item('d'), since)).toBe(null);
  });

  it('counts the changes in a pack and says them in words', async () => {
    const { items } = await import('../src/lib/content');
    const pack = { id: 'instructions', items: Object.keys(items).filter((id) => items[id].pack === 'instructions') };
    const c = packChanges(pack as Pack, '2026-12-14T00:00:00Z');
    expect(c.added).toBeGreaterThanOrEqual(32);
    expect(packChanges(pack as Pack, '2099-01-01T00:00:00Z')).toEqual({ added: 0, changed: 0 });
    expect(changesText({ added: 1, changed: 0 })).toBe('1 line added');
    expect(changesText({ added: 3, changed: 2 })).toBe('3 lines added, 2 changed');
  });

  it('treats a note as newly answered when its answer is newer than the last visit', () => {
    const note = (over: Partial<CaptureRec>): CaptureRec => ({
      id: 'n',
      kind: 'heard',
      createdAt: '2026-12-14T10:00:00Z',
      updatedAt: '2026-12-14T10:00:00Z',
      text: 'x',
      context: 'At work',
      status: 'new',
      synced: 1,
      ...over,
    });
    expect(answeredSince(note({ updatedAt: '2026-12-15T09:00:00Z' }), since)).toBe(false);
    expect(answeredSince(note({ adminNote: 'Hola', updatedAt: '2026-12-15T09:00:00Z' }), since)).toBe(true);
    expect(answeredSince(note({ status: 'added', updatedAt: '2026-12-15T09:00:00Z' }), since)).toBe(true);
    expect(answeredSince(note({ adminNote: 'Hola', updatedAt: '2026-12-14T09:00:00Z' }), since)).toBe(false);
  });
});
