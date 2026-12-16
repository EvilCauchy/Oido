// Writes content/numbers.yaml: the sentences for the "Numbers by ear" drill and its
// "Times" side (drill: times).
// Edit the templates here, then run `node scripts/numbers/make_numbers.mjs` and commit both files.
// Ids are nu-<template id>-<value> (nu-mesa-cuenta-13), or ti-… for times: never rename a template that is live,
// because her results and the audio files are saved against those ids.

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clockWords, numberWords, ordinal, priceWords, timeWords } from './spanish-numbers.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// ask: what she is asked to type (table, count, price, time, day, minutes).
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
  // Added 16 Dec, from her answers: forks, missing dishes, waiting, kitchen calls, leftovers.
  {
    id: 'tenedores',
    level: 1,
    ask: 'count',
    form: 'm',
    es: '¿Nos traes {w} tenedores?',
    en: 'Can you bring us {n} forks?',
    nums: [2, 3, 4, 5, 6],
  },
  {
    id: 'faltan-platos',
    level: 1,
    ask: 'count',
    form: 'm',
    es: 'Nos faltan {w} platos.',
    en: "We're missing {n} dishes.",
    nums: [2, 3, 4, 5],
  },
  {
    id: 'sale-la',
    level: 1,
    ask: 'table',
    es: '¡Sale la {w}!',
    en: "Table {n}'s food is ready!",
    nums: [1, 4, 6, 8, 11, 12, 14, 17, 19, 20],
  },
  {
    id: 'minutos',
    level: 1,
    ask: 'minutes',
    es: 'Llevamos {w} minutos esperando.',
    en: "We've been waiting for {n} minutes.",
    nums: [5, 10, 15, 20],
  },
  {
    id: 'hace-minutos',
    level: 2,
    ask: 'minutes',
    es: 'Hace {w} minutos que hemos pedido.',
    en: 'We ordered {n} minutes ago.',
    nums: [25, 30, 35, 40, 45],
  },
  {
    id: 'recoge-la',
    level: 2,
    ask: 'table',
    es: 'Recoge la {w}, por favor.',
    en: 'Clear table {n}, please.',
    nums: [23, 26, 31, 34, 42, 47, 51, 58, 63, 65],
  },
  {
    id: 'trabajas-dia',
    level: 2,
    ask: 'day',
    es: '¿Trabajas el día {w}?',
    en: 'Are you working on the {nth}?',
    nums: [2, 5, 8, 13, 19, 22, 24, 27, 29],
  },
  {
    id: 'fin-semana',
    level: 2,
    ask: 'price',
    form: 'm',
    es: 'El fin de semana son {w} euros.',
    en: 'At the weekend it is {n} euros.',
    nums: [22, 24, 26, 28, 32],
  },
  {
    id: 'cuenta-de-la',
    level: 3,
    ask: 'table',
    es: 'La cuenta de la {w}, por favor.',
    en: 'The bill for table {n}, please.',
    nums: [2, 12, 3, 13, 6, 16, 7, 17, 60, 70],
  },
  {
    id: 'taper',
    level: 3,
    ask: 'price',
    price: 'short',
    es: 'El táper son {w}.',
    en: 'The takeaway box is €{n}.',
    nums: [150, 250, 350],
  },
  {
    id: 'mesa-ocho',
    level: 3,
    ask: 'price',
    form: 'm',
    es: 'La mesa de ocho son {w} euros.',
    en: 'The table of eight comes to {n} euros.',
    nums: [176, 184, 208, 232, 256],
  },

  // ---------- Times (drill: times). Values are h:mm; style says how the time is read. ----------
  // {son} = "Son" ("Es" before la una). {W} = the time with a capital letter and no "las".
  // Level 1: o'clock, quarter past, half past, quarter to
  {
    drill: 'times',
    id: 'son',
    level: 1,
    style: 'trad',
    es: '{son} {w}.',
    en: "It's {n}.",
    nums: ['1:00', '2:30', '3:15', '4:45', '5:00', '6:30', '7:15', '8:45', '9:30', '10:00', '11:15', '12:30'],
  },
  {
    drill: 'times',
    id: 'solo',
    level: 1,
    style: 'trad',
    bare: true,
    es: '{W}.',
    en: '{n}.',
    nums: ['10:30', '9:15', '6:45', '11:30', '3:30', '8:15', '2:45', '7:30'],
  },
  {
    drill: 'times',
    id: 'descanso',
    level: 1,
    style: 'trad',
    es: 'El descanso es a {w}.',
    en: 'The break is at {n}.',
    nums: ['4:00', '4:30', '5:15', '5:45', '6:00', '6:30'],
  },
  {
    drill: 'times',
    id: 'cierra',
    level: 1,
    style: 'trad',
    es: 'La cocina cierra a {w}.',
    en: 'The kitchen closes at {n}.',
    nums: ['3:30', '4:00', '10:45', '11:00', '11:30'],
  },
  {
    drill: 'times',
    id: 'quedamos',
    level: 1,
    style: 'trad',
    es: '¿Quedamos a {w}?',
    en: 'Shall we meet at {n}?',
    nums: ['5:30', '6:00', '7:45', '8:15', '9:00'],
  },
  // Level 2: every five minutes (y veinte, menos diez), and a clock read in fives
  {
    drill: 'times',
    id: 'son-cinco',
    level: 2,
    style: 'trad',
    es: '{son} {w}.',
    en: "It's {n}.",
    nums: ['1:20', '2:10', '3:25', '4:35', '5:40', '6:50', '7:05', '8:55', '9:20', '10:10', '11:35', '12:25'],
  },
  {
    drill: 'times',
    id: 'solo-cinco',
    level: 2,
    style: 'trad',
    bare: true,
    es: '{W}.',
    en: '{n}.',
    nums: ['10:20', '9:40', '6:50', '11:25', '3:35', '8:05', '2:55', '7:10'],
  },
  {
    drill: 'times',
    id: 'cita',
    level: 2,
    style: 'trad',
    es: 'Tu cita es a {w}.',
    en: 'Your appointment is at {n}.',
    nums: ['9:10', '9:20', '10:40', '11:50', '12:10', '4:25'],
  },
  {
    drill: 'times',
    id: 'autobus',
    level: 2,
    style: 'digital',
    es: 'El autobús pasa a {w}.',
    en: 'The bus comes at {n}.',
    nums: ['7:40', '8:25', '9:50', '10:35', '11:20', '12:45'],
  },
  {
    drill: 'times',
    id: 'abrimos',
    level: 2,
    style: 'trad',
    part: 'tarde',
    es: 'Abrimos a {w} de la tarde.',
    en: 'We open at {n} in the evening.',
    nums: ['7:30', '8:00', '8:30'],
  },
  // Level 3: any minute, read off a clock, and the 24-hour clock of timetables
  {
    drill: 'times',
    id: 'solo-minuto',
    level: 3,
    style: 'digital',
    bare: true,
    es: '{W}.',
    en: '{n}.',
    nums: ['5:43', '10:17', '8:52', '6:38', '11:29', '7:14', '9:46', '4:24'],
  },
  {
    drill: 'times',
    id: 'son-minuto',
    level: 3,
    style: 'digital',
    es: '{son} {w}.',
    en: "It's {n}.",
    nums: ['1:37', '2:48', '3:13', '12:58', '6:16', '8:33'],
  },
  {
    drill: 'times',
    id: 'tren',
    level: 3,
    style: '24h',
    es: 'El tren sale a {w}.',
    en: 'The train leaves at {n}.',
    nums: ['17:43', '18:25', '19:52', '20:16', '22:35', '13:48', '14:12', '23:10'],
  },
  {
    drill: 'times',
    id: 'su-cita',
    level: 3,
    style: '24h',
    es: 'Su cita es a {w}.',
    en: 'Your appointment is at {n}.',
    nums: ['16:30', '17:15', '18:40', '15:20', '16:45'],
  },

  // ---------- Times with the part of the day (added 16 Dec): "de la mañana", "de la tarde", "de la noche". ----------
  // part: 'auto' = values are 24-hour times; the clock is said on 12 hours and "de la mañana" (6–11),
  // "de la tarde" (13–20) or "de la noche" (21–23) is added after it. She types the time and picks the part.
  {
    drill: 'times',
    id: 'son-parte',
    level: 1,
    style: 'trad',
    part: 'auto',
    es: '{son} {w}.',
    en: "It's {n}.",
    nums: ['8:00', '10:15', '13:00', '15:30', '18:45', '21:00', '23:15'],
  },
  {
    drill: 'times',
    id: 'entras',
    level: 1,
    style: 'trad',
    part: 'auto',
    es: 'Entras a {w}.',
    en: 'You start at {n}.',
    nums: ['9:30', '11:00', '17:00', '19:30'],
  },
  {
    drill: 'times',
    id: 'sales',
    level: 1,
    style: 'trad',
    part: 'auto',
    es: 'Hoy sales a {w}.',
    en: 'Today you finish at {n}.',
    nums: ['16:30', '22:45', '23:00', '23:30'],
  },
  {
    drill: 'times',
    id: 'reserva',
    level: 1,
    style: 'trad',
    part: 'auto',
    es: 'Hay una reserva a {w}.',
    en: "There's a booking at {n}.",
    nums: ['13:30', '14:00', '20:00', '21:30', '22:00'],
  },
  {
    drill: 'times',
    id: 'son-parte-cinco',
    level: 2,
    style: 'trad',
    part: 'auto',
    es: '{son} {w}.',
    en: "It's {n}.",
    nums: ['7:50', '8:20', '10:40', '13:25', '16:10', '17:35', '19:05', '21:20', '22:50'],
  },
  {
    drill: 'times',
    id: 'grupo',
    level: 2,
    style: 'trad',
    part: 'auto',
    es: 'El grupo llega a {w}.',
    en: 'The group arrives at {n}.',
    nums: ['13:40', '14:10', '20:25', '21:05', '21:50'],
  },
  {
    drill: 'times',
    id: 'son-parte-minuto',
    level: 3,
    style: 'digital',
    part: 'auto',
    es: '{son} {w}.',
    en: "It's {n}.",
    nums: ['7:43', '19:43', '22:17', '9:26', '15:38', '23:28', '10:54', '17:21'],
  },
  {
    drill: 'times',
    id: 'autobus-parte',
    level: 3,
    style: 'digital',
    part: 'auto',
    es: 'El autobús pasa a {w}.',
    en: 'The bus comes at {n}.',
    nums: ['6:52', '8:17', '14:36', '18:48', '21:34', '23:41'],
  },
];

/** The part of the day said after a 24-hour time: 6–11 mañana, 13–20 tarde, 21–23 noche (noon and the small hours are left out). */
function partOf(h) {
  if (h >= 6 && h <= 11) return 'mañana';
  if (h >= 13 && h <= 20) return 'tarde';
  if (h >= 21 && h <= 23) return 'noche';
  throw new Error(`partOf: ${h} h is left out (noon and the small hours are said in other ways)`);
}
const EN_PART = (part, h) =>
  part === 'mañana' ? 'in the morning' : part === 'noche' ? 'at night' : h < 18 ? 'in the afternoon' : 'in the evening';
const hm = (h, m) => `${h}:${String(m).padStart(2, '0')}`;

const euro = (cents) => `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const lines = [];
const seen = new Set();
for (const t of templates) {
  for (const v of t.nums) {
    let words;
    let answer;
    let shown;
    let part;
    let clock;
    if (t.drill === 'times' && t.part) {
      // answer is the 24-hour time; the part of the day goes into the bold words.
      const [h0, m] = v.split(':').map(Number);
      const h = t.part === 'auto' ? h0 : h0 + 12;
      if (t.part !== 'auto' && (h0 < 1 || h0 > 11)) throw new Error(`${t.id} ${v}: a fixed part needs a 12-hour value`);
      part = partOf(h);
      if (t.part !== 'auto' && part !== t.part) throw new Error(`${t.id} ${v}: ${h} h is not "de la ${t.part}"`);
      clock = clockWords(h % 12 || 12, m, t.style);
      words = `${clock} de la ${part}`;
      answer = hm(h, m);
      shown = t.part === 'auto' ? `${hm(h % 12 || 12, m)} ${EN_PART(part, h)}` : v;
    } else if (t.drill === 'times') {
      const [h, m] = v.split(':').map(Number);
      words = clockWords(h, m, t.style);
      if (t.bare) {
        if (words.startsWith('la una')) throw new Error(`${t.id} ${v}: "la una" needs its article`);
        words = words.replace(/^las /, '');
      }
      answer = v;
      shown = v;
    } else if (t.ask === 'time') {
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
    const id = `${t.drill === 'times' ? 'ti' : 'nu'}-${t.id}-${String(v).replace(':', '')}`;
    if (seen.has(id)) throw new Error(`duplicate id ${id}`);
    seen.add(id);
    // A fixed part is already written in the template ("Abrimos a {w} de la tarde.").
    const said = t.part && t.part !== 'auto' ? clock : words;
    const es = t.es
      .replace('{son}', words.startsWith('la una') ? 'Es' : 'Son')
      .replace('{W}', cap(said))
      .replace('{w}', said);
    if (part && !es.includes(`de la ${part}`)) throw new Error(`${t.id} ${v}: "${es}" doesn't say "de la ${part}"`);
    const en = t.en.replace('{nth}', ordinal(Number(v))).replace('{n}', shown);
    lines.push({
      id,
      drill: t.drill,
      level: t.level,
      ask: t.drill === 'times' ? 'time' : t.ask,
      part,
      answer,
      es,
      en,
      words: es.includes(words) ? words : cap(words),
    });
  }
}

const q = (s) => JSON.stringify(s);
const out = [
  '# Numbers by ear: she hears a sentence and types the number. drill: times = the Times side.',
  '# MADE BY scripts/numbers/make_numbers.mjs: edit the templates there, not this file.',
  '# answer: digits as she should type them (prices with a comma, times as h:mm)',
  '# part: mañana, tarde or noche when the time is said with "de la …"; answer is then the 24-hour time',
  '# words: the part of the sentence that says the number',
  '',
  'numbers:',
  '  lines:',
  ...lines.map(
    (l) =>
      `    - { id: ${l.id}, ${l.drill ? `drill: ${l.drill}, ` : ''}level: ${l.level}, ask: ${l.ask}, ${l.part ? `part: ${l.part}, ` : ''}answer: ${q(l.answer)}, es: ${q(l.es)}, en: ${q(l.en)}, words: ${q(l.words)} }`,
  ),
  '',
];
writeFileSync(join(root, 'content', 'numbers.yaml'), out.join('\n'));
const by = (drill, lv) => lines.filter((l) => (l.drill ?? 'numbers') === drill && l.level === lv).length;
for (const d of ['numbers', 'times']) console.log(`${d}: level 1: ${by(d, 1)}, 2: ${by(d, 2)}, 3: ${by(d, 3)}`);
console.log(`times with the part of the day: ${lines.filter((l) => l.part).length}`);
console.log(`Wrote ${lines.length} lines`);
