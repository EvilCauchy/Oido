// Writes content/numbers.yaml: the sentences for the "Numbers by ear" drill.
// Edit the templates here, then run `node scripts/numbers/make_numbers.mjs` and commit both files.
// Ids are <template id>-<value> (nu-mesa-cuenta-13): never rename a template that is live,
// because her results and the audio files are saved against those ids.

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { numberWords, ordinal, priceWords, timeWords } from './spanish-numbers.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// ask: what she is asked to type (table, count, price, time, day).
// {w} = the number in words, {n} = the number in digits (for the English).
const templates = [
  // Level 1: 1 to 20, tables and people
  {
    id: 'mesa-cuenta',
    level: 1,
    ask: 'table',
    es: 'La mesa {w} pide la cuenta.',
    en: 'Table {n} wants the bill.',
    nums: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19],
  },
  {
    id: 'para-la',
    level: 1,
    ask: 'table',
    es: 'Esto es para la {w}.',
    en: 'This is for table {n}.',
    nums: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20],
  },
  {
    id: 'somos',
    level: 1,
    ask: 'count',
    es: 'Somos {w}.',
    en: 'There are {n} of us.',
    nums: [2, 3, 4, 5, 6, 7, 8, 9, 10, 12],
  },
  {
    id: 'mesa-para',
    level: 1,
    ask: 'count',
    es: 'Una mesa para {w}, por favor.',
    en: 'A table for {n}, please.',
    nums: [2, 3, 4, 5, 6, 8],
  },
  {
    id: 'platos',
    level: 1,
    ask: 'count',
    form: 'm',
    es: '¿Me traes {w} platos más?',
    en: 'Can you bring me {n} more plates?',
    nums: [2, 3, 4, 5, 6, 7, 8],
  },
  {
    id: 'cervezas',
    level: 1,
    ask: 'count',
    form: 'f',
    es: '{W} cervezas más, por favor.',
    en: '{n} more beers, please.',
    nums: [2, 3, 4, 5, 6],
  },

  // Level 2: up to 99, tables, whole prices, days of the month
  {
    id: 'mesa-agua',
    level: 2,
    ask: 'table',
    es: 'La mesa {w} quiere más agua.',
    en: 'Table {n} wants more water.',
    nums: [21, 24, 27, 32, 35, 38, 41, 46, 53, 57],
  },
  {
    id: 'va-a-la',
    level: 2,
    ask: 'table',
    es: 'Esto va a la {w}.',
    en: 'This goes to table {n}.',
    nums: [22, 28, 33, 44, 49, 55, 62, 68],
  },
  {
    id: 'son-euros',
    level: 2,
    ask: 'price',
    form: 'm',
    es: 'Son {w} euros.',
    en: "That's {n} euros.",
    nums: [21, 25, 30, 34, 39, 45, 48, 56, 61, 67, 73, 80, 85, 92, 99],
  },
  {
    id: 'buffet',
    level: 2,
    ask: 'price',
    form: 'm',
    es: 'El buffet cuesta {w} euros por persona.',
    en: 'The buffet is {n} euros per person.',
    nums: [16, 18, 19, 22, 24, 26, 29],
  },
  {
    id: 'librar-dia',
    level: 2,
    ask: 'day',
    es: '¿Puedo librar el día {w}?',
    en: 'Can I have the {nth} off?',
    nums: [3, 7, 12, 15, 18, 21, 23, 26, 28, 30, 31],
  },

  // Level 3: prices with cents, bills over 100, times, numbers that sound alike
  {
    id: 'precio-con',
    level: 3,
    ask: 'price',
    price: 'con',
    es: 'Son {w}.',
    en: "That's €{n}.",
    nums: [350, 420, 780, 1250, 1590, 1640, 2395, 2760, 3475, 4830, 5990, 6650],
  },
  {
    id: 'precio-corto',
    level: 3,
    ask: 'price',
    price: 'short',
    es: 'Son {w}.',
    en: "That's €{n}.",
    nums: [850, 1120, 1475, 2560, 3290],
  },
  {
    id: 'total',
    level: 3,
    ask: 'price',
    form: 'm',
    es: 'En total son {w} euros.',
    en: "That's {n} euros in total.",
    nums: [104, 116, 128, 135, 150, 172, 199, 215, 240],
  },
  {
    id: 'entras',
    level: 3,
    ask: 'time',
    es: 'Mañana entras {w}.',
    en: 'Tomorrow you start at {n}.',
    nums: ['12:00', '12:30', '1:00', '7:30', '7:45', '8:00', '8:15'],
  },
  {
    id: 'sales',
    level: 3,
    ask: 'time',
    es: 'Hoy sales {w}.',
    en: 'Today you finish at {n}.',
    nums: ['4:00', '4:30', '11:00', '11:30', '11:45', '12:15'],
  },
  {
    id: 'reserva',
    level: 3,
    ask: 'time',
    es: 'La reserva es {w}.',
    en: 'The booking is at {n}.',
    nums: ['1:15', '1:45', '2:00', '8:40', '9:10', '9:20', '9:50', '10:00'],
  },
  {
    id: 'libre',
    level: 3,
    ask: 'table',
    es: 'La mesa {w} está libre.',
    en: 'Table {n} is free.',
    nums: [13, 30, 14, 40, 15, 50, 16, 60, 17, 70, 66, 76],
  },
];

const euro = (cents) => `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const lines = [];
const seen = new Set();
for (const t of templates) {
  for (const v of t.nums) {
    let words;
    let answer;
    let shown;
    if (t.ask === 'time') {
      const [h, m] = v.split(':').map(Number);
      words = timeWords(h, m);
      answer = v;
      shown = v;
    } else if (t.price) {
      words = priceWords(v, t.price);
      answer = euro(v);
      shown = euro(v).replace(',', '.');
    } else {
      words = numberWords(v, t.form ?? 'noun');
      answer = String(v);
      shown = String(v);
    }
    const id = `nu-${t.id}-${String(v).replace(':', '')}`;
    if (seen.has(id)) throw new Error(`duplicate id ${id}`);
    seen.add(id);
    const es = t.es.replace('{W}', cap(words)).replace('{w}', words);
    const en = t.en.replace('{nth}', ordinal(Number(v))).replace('{n}', shown);
    lines.push({ id, level: t.level, ask: t.ask, answer, es, en, words: es.includes(words) ? words : cap(words) });
  }
}

const q = (s) => JSON.stringify(s);
const out = [
  '# Numbers by ear: she hears a sentence and types the number.',
  '# MADE BY scripts/numbers/make_numbers.mjs: edit the templates there, not this file.',
  '# answer: digits as she should type them (prices with a comma, times as h:mm)',
  '# words: the part of the sentence that says the number',
  '',
  'numbers:',
  '  lines:',
  ...lines.map(
    (l) =>
      `    - { id: ${l.id}, level: ${l.level}, ask: ${l.ask}, answer: ${q(l.answer)}, es: ${q(l.es)}, en: ${q(l.en)}, words: ${q(l.words)} }`,
  ),
  '',
];
writeFileSync(join(root, 'content', 'numbers.yaml'), out.join('\n'));
const by = (lv) => lines.filter((l) => l.level === lv).length;
console.log(`Wrote ${lines.length} number lines (level 1: ${by(1)}, 2: ${by(2)}, 3: ${by(3)})`);
