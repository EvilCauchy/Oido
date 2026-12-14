import { describe, expect, it } from 'vitest';
import { gradeTicket, pickOrder } from '../src/lib/comanda';
import { buildQueue, packIsOn, pickVariant, requeueAt } from '../src/lib/session';
import { applyCheck, applyGrade, cardKey, isLearned, markMastered, Rating, State } from '../src/lib/srs';
import { streak, dailyCounts, passRate } from '../src/lib/stats';
import { dayKey } from '../src/lib/time';
import { DEFAULT_SETTINGS } from '../src/lib/store';
import content from '../src/generated/content.json';
import type { CardRec, Content, EventRec, Item } from '../src/lib/types';

const C = content as unknown as Content;
const now = new Date('2026-12-13T10:00:00');

function item(id: string, pack = 'p', extra: Partial<Item> = {}): Item {
  return { id, pack, es: `{${id}}`, en: id, priority: 2, listen: true, cloze: true, idx: 0, ...extra };
}

const packOrder = new Map([
  ['p', 0],
  ['q', 1],
]);

function ev(
  kind: EventRec['kind'],
  ts: string,
  data: Record<string, unknown> = {},
  extra: Partial<EventRec> = {},
): EventRec {
  return { id: Math.random().toString(36), ts, kind, data, synced: 0, ...extra };
}

describe('order pad grading', () => {
  it('scores a perfect ticket regardless of line order and splitting', () => {
    const r = gradeTicket(
      [
        { item: 'cana', qty: 2, mods: [] },
        { item: 'clara', qty: 1, mods: [] },
      ],
      [
        { item: 'clara', qty: 1, mods: [] },
        { item: 'cana', qty: 1, mods: [] },
        { item: 'cana', qty: 1, mods: [] },
      ],
    );
    expect(r.perfect).toBe(true);
    expect(r.score).toBe(1);
  });

  it('counts a wrong extra as one miss and one extra', () => {
    const r = gradeTicket(
      [{ item: 'cortado', qty: 1, mods: ['descafeinado'] }],
      [{ item: 'cortado', qty: 1, mods: [] }],
    );
    expect(r.perfect).toBe(false);
    expect(r.score).toBe(0);
    expect(r.lines).toHaveLength(2);
  });

  it('gives partial credit for quantities', () => {
    const r = gradeTicket([{ item: 'cana', qty: 3, mods: [] }], [{ item: 'cana', qty: 2, mods: [] }]);
    expect(r.score).toBeCloseTo(2 / 3);
  });

  it('modifier order does not matter', () => {
    const r = gradeTicket(
      [{ item: 'coca-cola', qty: 1, mods: ['zero', 'sin-hielo'] }],
      [{ item: 'coca-cola', qty: 1, mods: ['sin-hielo', 'zero'] }],
    );
    expect(r.perfect).toBe(true);
  });

  it('picks untried orders first and avoids repeating the last one', () => {
    const orders = C.comanda.orders;
    const first = pickOrder(orders, 1, new Map());
    expect(first.level).toBe(1);
    const second = pickOrder(
      orders,
      1,
      new Map([[first.id, { attempts: 1, best: 1, last: 1, lastTs: now.toISOString() }]]),
      first.id,
    );
    expect(second.id).not.toBe(first.id);
  });

  it('every content order is gradable as perfect against itself', () => {
    for (const o of C.comanda.orders) expect(gradeTicket(o.ticket, o.ticket).perfect).toBe(true);
  });
});

describe('scheduling', () => {
  it('new card graded Good comes back within the session', () => {
    const rec = applyGrade(undefined, 'a', 'read', Rating.Good, now);
    expect(rec.fsrs?.state).not.toBe(State.New);
    expect(requeueAt(rec.fsrs!.due, now, 10)).not.toBeNull();
  });

  it('mastered items leave reading practice and pass/fail spot checks', () => {
    const m = markMastered(undefined, 'a', 'read', now);
    expect(m.mastered).toBe(true);
    expect(isLearned(m)).toBe(true);
    const later = new Date(m.checkDue!);
    const passed = applyCheck(m, Rating.Good, later);
    expect(passed.mastered).toBe(true);
    expect(passed.checkGapDays).toBe(120);
    const failed = applyCheck(m, Rating.Again, later);
    expect(failed.mastered).toBe(false);
    expect(failed.fsrs).toBeDefined();
  });
});

describe('session queue', () => {
  const items = [
    item('a'),
    item('b'),
    item('c'),
    item('d', 'q'),
    item('cat', 'q', { listen: false, ca: 'x', cloze: false }),
  ];

  it('respects the daily new-card limit', () => {
    const q = buildQueue({
      skill: 'read',
      items,
      cards: new Map(),
      settings: { ...DEFAULT_SETTINGS, newPerDay: 2 },
      now,
      newDoneToday: 0,
      packOrder,
    });
    expect(q.map((e) => e.itemId)).toEqual(['a', 'b']);
  });

  it('puts due reviews first and leaves mastered items out of reading', () => {
    const cards = new Map<string, CardRec>();
    const past = new Date(now.getTime() - 3 * 86_400_000);
    let r = applyGrade(undefined, 'c', 'read', Rating.Good, past);
    r = applyGrade(r, 'c', 'read', Rating.Good, new Date(past.getTime() + 600_000));
    r = { ...r, fsrs: { ...r.fsrs!, due: past.toISOString() } };
    cards.set(r.key, r);
    const m = markMastered(undefined, 'a', 'read', now);
    cards.set(m.key, m);
    const q = buildQueue({ skill: 'read', items, cards, settings: DEFAULT_SETTINGS, now, newDoneToday: 0, packOrder });
    expect(q.find((e) => e.itemId === 'a')).toBeUndefined();
    expect(q.find((e) => e.itemId === 'c')?.kind).toBe('review');
  });

  it('listening skips Catalan and starts with what is known on paper', () => {
    const cards = new Map<string, CardRec>();
    const m = markMastered(undefined, 'd', 'read', now);
    cards.set(cardKey('d', 'read'), m);
    const q = buildQueue({
      skill: 'listen',
      items,
      cards,
      settings: DEFAULT_SETTINGS,
      now,
      newDoneToday: 0,
      packOrder,
    });
    expect(q[0].itemId).toBe('d');
    expect(q.find((e) => e.itemId === 'cat')).toBeUndefined();
  });

  it('can be limited to one pack', () => {
    const q = buildQueue({
      skill: 'read',
      items,
      cards: new Map(),
      settings: DEFAULT_SETTINGS,
      now,
      newDoneToday: 0,
      packId: 'q',
      packOrder,
    });
    expect(q.map((e) => e.itemId).sort()).toEqual(['cat', 'd']);
  });

  it('shows Catalan as Catalan and new items as introductions', () => {
    expect(pickVariant(items[4], 'read', undefined, 'new')).toBe('ca');
    expect(pickVariant(items[0], 'read', undefined, 'new')).toBe('intro');
    expect(pickVariant(items[0], 'listen', undefined, 'new')).toBe('listen');
  });
});

describe('stats', () => {
  it('a study day starts at 4am', () => {
    expect(dayKey(new Date('2026-12-13T03:30:00'))).toBe('2026-12-12');
    expect(dayKey(new Date('2026-12-13T04:30:00'))).toBe('2026-12-13');
  });

  it('counts a streak that ended yesterday', () => {
    const events = [
      ev('review', '2026-12-10T12:00:00'),
      ev('review', '2026-12-11T12:00:00'),
      ev('comanda', '2026-12-12T12:00:00'),
    ];
    expect(streak(events, now)).toBe(3);
    expect(streak([...events, ev('review', '2026-12-13T09:00:00')], now)).toBe(4);
    expect(streak([ev('review', '2026-12-09T12:00:00')], now)).toBe(0);
  });

  it('pass rate ignores first sightings', () => {
    const events = [
      ev('review', '2026-12-13T09:00:00', { rating: 1, wasNew: true }, { skill: 'read' }),
      ev('review', '2026-12-13T09:01:00', { rating: 3 }, { skill: 'read' }),
      ev('review', '2026-12-13T09:02:00', { rating: 1 }, { skill: 'read' }),
    ];
    expect(passRate(events, 'read', 7, now)?.rate).toBe(0.5);
    expect(dailyCounts(events, 3, now).at(-1)?.read).toBe(3);
  });
});

describe('notes', () => {
  it('keeps the kind of a note through sync', async () => {
    const { captureToRow, rowToCapture } = await import('../src/lib/remote');
    const rec = {
      id: 'n1',
      kind: 'request' as const,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      text: 'card machine not working',
      context: 'At work',
      status: 'new' as const,
      synced: 0 as const,
    };
    const row = captureToRow(rec, 'u1');
    expect(row.kind).toBe('request');
    const back = rowToCapture({ ...row, status: 'dismissed', admin_note: 'El datáfono no funciona.' });
    expect(back.kind).toBe('request');
    expect(back.adminNote).toBe('El datáfono no funciona.');
    expect(rowToCapture({ ...row, kind: null, status: 'new', admin_note: null }).kind).toBe('heard');
  });
});

describe('recorded voices', () => {
  it('groups female, male and unmarked files by id', async () => {
    const { groupAudio } = await import('../src/lib/content');
    const g = groupAudio(['cb-cortado.f.mp3', 'cb-cortado.m.mp3', 'o2-vermuts.mp3', 'b-hola.m.mp3']);
    expect(g.get('cb-cortado')).toEqual({ f: 'cb-cortado.f.mp3', m: 'cb-cortado.m.mp3' });
    expect(g.get('o2-vermuts')).toEqual({ any: 'o2-vermuts.mp3' });
    expect(g.get('b-hola')).toEqual({ m: 'b-hola.m.mp3' });
  });

  it('falls back to the other voice, then to an unmarked file', async () => {
    const { audioById } = await import('../src/lib/content');
    const { recordingFor, hasBothVoices } = await import('../src/lib/speech');
    audioById.set('t-both', { f: 't-both.f.mp3', m: 't-both.m.mp3' });
    audioById.set('t-male', { m: 't-male.m.mp3' });
    audioById.set('t-old', { any: 't-old.mp3' });
    expect(recordingFor('t-both', 'm')).toBe('t-both.m.mp3');
    expect(recordingFor('t-male', 'f')).toBe('t-male.m.mp3');
    expect(recordingFor('t-old', 'f')).toBe('t-old.mp3');
    expect(recordingFor('t-none', 'f')).toBeUndefined();
    expect(hasBothVoices('t-both')).toBe(true);
    expect(hasBothVoices('t-male')).toBe(false);
  });

  it('alternates voices in Mix and keeps a chosen voice', async () => {
    const { nextGender } = await import('../src/lib/speech');
    const { settings } = await import('../src/lib/store');
    settings.value = { ...DEFAULT_SETTINGS, voicePref: 'mix' };
    const a = nextGender();
    expect(nextGender()).not.toBe(a);
    settings.value = { ...DEFAULT_SETTINGS, voicePref: 'f' };
    expect([nextGender(), nextGender()]).toEqual(['f', 'f']);
    settings.value = DEFAULT_SETTINGS;
  });
});

describe('questions from practice screens', () => {
  it('finds the Spanish a question is about', async () => {
    const { aboutText } = await import('../src/lib/content');
    const card = Object.values(C.items).find((i) => !i.ca)!;
    const order = C.comanda.orders[0];
    expect(aboutText(`card:${card.id}`)).toBe(card.es.replace(/[{}]/g, ''));
    expect(aboutText(`order:${order.id}`)).toBe(order.es);
    expect(aboutText('At work')).toBeUndefined();
    expect(aboutText('card:no-such-item')).toBeUndefined();
  });
});

describe('optional packs', () => {
  const optional = new Set(['health']);
  it('start switched off and turn on only when listed in activePacks', () => {
    expect(packIsOn('health', DEFAULT_SETTINGS, optional)).toBe(false);
    expect(packIsOn('health', { ...DEFAULT_SETTINGS, activePacks: ['health'] }, optional)).toBe(true);
    expect(packIsOn('cafe-bar', DEFAULT_SETTINGS, optional)).toBe(true);
    expect(packIsOn('cafe-bar', { ...DEFAULT_SETTINGS, inactivePacks: ['cafe-bar'] }, optional)).toBe(false);
  });
  it('keep their cards out of daily practice until switched on', () => {
    const c = content as unknown as Content;
    const all = c.packs.flatMap((p) => p.items.map((id) => c.items[id]));
    const opt = new Set(c.packs.filter((p) => p.optional).map((p) => p.id));
    expect(opt.size).toBeGreaterThan(0);
    const base = {
      skill: 'read' as const,
      items: all,
      cards: new Map(),
      now: new Date(),
      newDoneToday: 0,
      extraNew: 999,
    };
    const packOrder = new Map(c.packs.map((p, i) => [p.id, i]));
    const off = buildQueue({
      ...base,
      settings: { ...DEFAULT_SETTINGS, sessionSize: 999 },
      packOrder,
      optionalPacks: opt,
    });
    expect(off.some((e) => opt.has(c.items[e.itemId]?.pack ?? ''))).toBe(false);
    const on = buildQueue({
      ...base,
      settings: { ...DEFAULT_SETTINGS, sessionSize: 999, activePacks: [...opt] },
      packOrder,
      optionalPacks: opt,
    });
    expect(on.some((e) => opt.has(c.items[e.itemId]?.pack ?? ''))).toBe(true);
  });
});
