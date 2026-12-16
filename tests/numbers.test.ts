import { describe, expect, it } from 'vitest';
import { clockWords, numberWords, priceWords, timeWords, ordinal } from '../scripts/numbers/spanish-numbers.mjs';
import {
  isRight,
  linesOf,
  numberMixUps,
  numberStats,
  numbersByLevel,
  pickRound,
  shownAnswer,
  shownTyped,
} from '../src/lib/numbers';
import content from '../src/generated/content.json';
import type { Content, EventRec, NumberLine } from '../src/lib/types';

const C = content as unknown as Content;

describe('Spanish number words', () => {
  it('says numbers the way they are said in Spain', () => {
    expect(numberWords(16)).toBe('dieciséis');
    expect(numberWords(21)).toBe('veintiuno');
    expect(numberWords(21, 'm')).toBe('veintiún');
    expect(numberWords(21, 'f')).toBe('veintiuna');
    expect(numberWords(61, 'm')).toBe('sesenta y un');
    expect(numberWords(100)).toBe('cien');
    expect(numberWords(104)).toBe('ciento cuatro');
    expect(numberWords(215)).toBe('doscientos quince');
    expect(priceWords(1250)).toBe('doce con cincuenta');
    expect(priceWords(850, 'short')).toBe('ocho cincuenta');
    expect(priceWords(2100)).toBe('veintiún euros');
    expect(timeWords(1, 0)).toBe('a la una');
    expect(timeWords(8, 30)).toBe('a las ocho y media');
    expect(timeWords(8, 45)).toBe('a las nueve menos cuarto');
    expect(timeWords(8, 40)).toBe('a las nueve menos veinte');
    expect(timeWords(12, 45)).toBe('a la una menos cuarto');
    expect(clockWords(10, 30)).toBe('las diez y media');
    expect(clockWords(5, 43, 'digital')).toBe('las cinco cuarenta y tres');
    expect(clockWords(17, 43, '24h')).toBe('las diecisiete cuarenta y tres');
    expect(clockWords(12, 35)).toBe('la una menos veinticinco');
    expect(() => clockWords(5, 43)).toThrow();
    expect(() => clockWords(5, 5, 'digital')).toThrow();
    expect(ordinal(21)).toBe('21st');
    expect(ordinal(12)).toBe('12th');
  });
});

describe('numbers by ear', () => {
  const line = (ask: NumberLine['ask'], answer: string) => ({ ask, answer });

  it('accepts the usual ways of typing a number, price or time', () => {
    expect(isRight(line('table', '23'), '23')).toBe(true);
    expect(isRight(line('table', '23'), ' 23 ')).toBe(true);
    expect(isRight(line('table', '23'), '33')).toBe(false);
    expect(isRight(line('table', '23'), '')).toBe(false);
    for (const t of ['12,50', '12.50', '12,5', '12.5', '12,50 €'])
      expect(isRight(line('price', '12,50'), t)).toBe(true);
    expect(isRight(line('price', '12,50'), '12,05')).toBe(false);
    expect(isRight(line('price', '21'), '21')).toBe(true);
    expect(isRight(line('price', '21'), '21,00')).toBe(true);
    for (const t of ['8:30', '8.30', '8,30', '8 30', '830', '20:30', '20.30'])
      expect(isRight(line('time', '8:30'), t)).toBe(true);
    expect(isRight(line('time', '8:30'), '9:30')).toBe(false);
    expect(isRight(line('time', '1:00'), '13')).toBe(true);
    expect(isRight(line('time', '12:15'), '0:15')).toBe(true);
    expect(isRight(line('time', '12:00'), '1200')).toBe(true);
  });

  it('has sentences at every level, each saying its number', () => {
    expect(C.numbers.length).toBeGreaterThan(100);
    for (const lv of [1, 2, 3]) expect(C.numbers.filter((l) => l.level === lv).length).toBeGreaterThan(30);
    for (const l of C.numbers) expect(l.es).toContain(l.words);
  });

  it('brings back what she got wrong, and reports what she mixed up', () => {
    const lines = linesOf(C.numbers, 'numbers').filter((l) => l.level === 3);
    const wrong = lines.find((l) => l.answer === '70')!;
    const ev = (id: string, ok: boolean, typed: string, ts: string): EventRec => ({
      id: Math.random().toString(36),
      ts,
      kind: 'numbers',
      itemId: id,
      data: { ok, typed, level: 3 },
      synced: 1,
    });
    const events = [
      ev(wrong.id, false, '60', '2026-12-14T10:00:00'),
      ev(lines[1].id, true, lines[1].answer, '2026-12-14T10:01:00'),
    ];
    const stats = numberStats(events);
    expect(stats.get(wrong.id)).toMatchObject({ tries: 1, misses: 1, lastOk: false });
    for (let i = 0; i < 5; i++) {
      const round = pickRound(linesOf(C.numbers, 'numbers'), 3, stats);
      expect(round).toHaveLength(10);
      expect(round.map((l) => l.id)).toContain(wrong.id);
      expect(new Set(round.map((l) => l.id)).size).toBe(10);
      expect(round.every((l) => l.level === 3)).toBe(true);
    }
    const now = new Date('2026-12-15T10:00:00');
    expect(numbersByLevel(events, 7, now)).toEqual([{ level: 3, n: 2, rate: 0.5 }]);
    expect(numberMixUps(events, C.numbers, 7, now)[0]).toMatchObject({ answer: '70', typed: '60', count: 1 });
  });

  it('has a Times side whose lines all ask for a time, and counts it apart', () => {
    const times = linesOf(C.numbers, 'times');
    expect(times.length).toBeGreaterThan(80);
    for (const l of times) {
      expect(l.ask).toBe('time');
      expect(l.id.startsWith('ti-')).toBe(true);
    }
    expect(times.some((l) => l.es === 'Cinco cuarenta y tres.')).toBe(true);
    expect(times.some((l) => l.es === 'Diez y media.')).toBe(true);
    expect(isRight({ ask: 'time', answer: '17:43' }, '5.43')).toBe(true);
    expect(shownAnswer({ ask: 'time', answer: '17:43' })).toBe('17:43 (5:43 pm)');
    const ev = (ok: boolean, drill?: string): EventRec => ({
      id: Math.random().toString(36),
      ts: '2026-12-14T10:00:00',
      kind: 'numbers',
      itemId: times[0].id,
      data: { ok, level: 1, ...(drill ? { drill } : {}) },
      synced: 1,
    });
    const now = new Date('2026-12-15T10:00:00');
    const events = [ev(true, 'times'), ev(false, 'times'), ev(true)];
    expect(numbersByLevel(events, 7, now, 'times')).toEqual([{ level: 1, n: 2, rate: 0.5 }]);
    expect(numbersByLevel(events, 7, now)).toEqual([{ level: 1, n: 1, rate: 1 }]);
  });

  it('has times with "de la mañana/tarde/noche" that need the part of the day', () => {
    const parted = linesOf(C.numbers, 'times').filter((l) => l.part);
    expect(parted.length).toBeGreaterThan(40);
    for (const p of ['mañana', 'tarde', 'noche'] as const) {
      for (const lv of [1, 2, 3]) expect(parted.some((l) => l.part === p && l.level === lv)).toBe(true);
    }
    for (const l of parted) {
      expect(l.es).toContain(`de la ${l.part}`);
      expect(l.words).toContain(`de la ${l.part}`);
      const h = Number(l.answer.split(':')[0]);
      expect(l.part === 'mañana' ? h < 12 : h > 12).toBe(true);
    }
    const line = parted.find((l) => l.es === 'Son las siete menos cuarto de la tarde.');
    expect(line?.answer).toBe('18:45');
    if (!line) return;
    expect(isRight(line, '6.45', 'tarde')).toBe(true);
    expect(isRight(line, '18:45', 'tarde')).toBe(true);
    expect(isRight(line, '6.45', 'mañana')).toBe(false);
    expect(isRight(line, '6.45')).toBe(false);
    expect(isRight(line, '7.45', 'tarde')).toBe(false);
    expect(shownAnswer(line)).toBe('6:45 de la tarde (18:45)');
    expect(shownAnswer({ ask: 'time', answer: '9:30', part: 'mañana' })).toBe('9:30 de la mañana');
    expect(shownTyped('6.45', 'mañana')).toBe('6.45 de la mañana');
    // The old lines without a part are unchanged: the time alone is enough.
    expect(isRight({ ask: 'time', answer: '8:30' }, '20:30')).toBe(true);
  });
});
