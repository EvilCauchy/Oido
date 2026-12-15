import { describe, expect, it } from 'vitest';
import { byNeed, itemInfo, matches, reviewsByItem } from '../src/lib/learnerItems';
import { buildReport, reportFileName } from '../src/lib/report';
import { comandaByLevel } from '../src/lib/stats';
import { applyGrade, cardKey, markMastered, Rating, setTriage } from '../src/lib/srs';
import content from '../src/generated/content.json';
import type { CardRec, Content, EventRec, Item } from '../src/lib/types';
import type { Snapshot } from '../src/lib/remote';

const C = content as unknown as Content;
const now = new Date('2026-12-15T10:00:00');

function item(id: string): Item {
  return { id, pack: 'p', es: `{${id}}`, en: id, priority: 2, listen: true, cloze: true, idx: 0 };
}

function review(itemId: string, ts: string, rating: number, skill = 'read', wasNew = false): EventRec {
  return { id: Math.random().toString(36), ts, kind: 'review', itemId, skill, data: { rating, wasNew }, synced: 1 };
}

describe("teacher view of the learner's items", () => {
  it('marks an item as struggling after two misses in 30 days, not counting the first sighting', () => {
    const events = [
      review('a', '2026-12-01T10:00:00', 1, 'read', true),
      review('a', '2026-12-10T10:00:00', 1, 'read'),
      review('b', '2026-12-10T10:00:00', 1, 'read'),
      review('b', '2026-12-12T10:00:00', 1, 'listen'),
    ];
    const reviews = reviewsByItem(events);
    const a = itemInfo(item('a'), new Map(), reviews, now);
    const b = itemInfo(item('b'), new Map(), reviews, now);
    expect(a.read.misses30).toBe(1);
    expect(a.struggling).toBe(false);
    expect(b.struggling).toBe(true);
    expect(b.history[0].skill).toBe('listen');
    expect(byNeed([a, b]).map((i) => i.item.id)).toEqual(['b', 'a']);
  });

  it('reads stages, the sort choice and mastered from card state', () => {
    const cards = new Map<string, CardRec>();
    const m = markMastered(undefined, 'm', 'read', now);
    cards.set(m.key, m);
    const u = setTriage(undefined, 'u', 'unsure', now);
    cards.set(u.key, u);
    const l = applyGrade(undefined, 'l', 'listen', Rating.Good, now);
    cards.set(cardKey('l', 'listen'), l);
    const reviews = new Map();
    const mi = itemInfo(item('m'), cards, reviews, now);
    const ui = itemInfo(item('u'), cards, reviews, now);
    const li = itemInfo(item('l'), cards, reviews, now);
    expect(mi.read.stage).toBe('mastered');
    expect(matches(mi, 'mastered')).toBe(true);
    expect(ui.triage).toBe('unsure');
    expect(matches(ui, 'unsure')).toBe(true);
    expect(matches(ui, 'unstarted')).toBe(true);
    expect(li.listen.stage).toBe('learning');
    expect(matches(li, 'unstarted')).toBe(false);
  });
});

describe('report file', () => {
  it('averages the order pad by level', () => {
    const ev = (level: number, score: number): EventRec => ({
      id: Math.random().toString(36),
      ts: '2026-12-14T10:00:00',
      kind: 'comanda',
      itemId: 'o',
      data: { level, score },
      synced: 1,
    });
    expect(comandaByLevel([ev(1, 1), ev(1, 0.5), ev(3, 0.25)], 30, now)).toEqual([
      { level: 1, n: 2, avg: 0.75 },
      { level: 3, n: 1, avg: 0.25 },
    ]);
  });

  it('has every section, and lists what she struggles with and wrote', () => {
    const first = C.packs[0].items[0];
    const snap: Snapshot = {
      cards: new Map(),
      events: [review(first, '2026-12-13T09:00:00', 1), review(first, '2026-12-14T21:30:00', 1, 'listen')],
      captures: [
        {
          id: 'c1',
          createdAt: '2026-12-14T12:00:00',
          updatedAt: '2026-12-14T12:00:00',
          text: '¿Qué es "trona"?',
          context: 'At work',
          kind: 'request',
          status: 'new',
          synced: 1,
        },
      ],
      about: {
        ts: '2026-12-14T08:00:00',
        answers: {
          role: ['Serving tables'],
          hard: ['Taking orders'],
          hardOther: '',
          outside: [],
          outsideOther: '',
          soon: '',
          learn: '',
          when: ['In breaks'],
        },
      },
    };
    const md = buildReport({ name: 'Karen', snap, content: C, days: 30, now });
    for (const h of [
      '# Oído report: Karen',
      '## About me',
      '## Summary',
      '## Packs',
      '## Items she struggles with',
      '## Notes and questions',
      '## Order pad',
      '## Day by day',
    ])
      expect(md).toContain(h);
    expect(md).toContain('**Does at work:** Serving tables');
    expect(md).toContain('| Days practised | 2 of 30 |');
    expect(md).toContain(C.items[first].en);
    expect(md).toContain('¿Qué es "trona"?');
    expect(md).toContain('Not answered yet.');
    expect(reportFileName('Karen Ñ', now)).toBe('oido-report-karen-n-2026-12-15.md');
  });
});
