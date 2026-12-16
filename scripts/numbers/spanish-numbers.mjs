// Spanish number words, as said in Spain, for the "Numbers by ear" sentences.

const UNITS = [
  'cero',
  'uno',
  'dos',
  'tres',
  'cuatro',
  'cinco',
  'seis',
  'siete',
  'ocho',
  'nueve',
  'diez',
  'once',
  'doce',
  'trece',
  'catorce',
  'quince',
  'dieciséis',
  'diecisiete',
  'dieciocho',
  'diecinueve',
  'veinte',
  'veintiuno',
  'veintidós',
  'veintitrés',
  'veinticuatro',
  'veinticinco',
  'veintiséis',
  'veintisiete',
  'veintiocho',
  'veintinueve',
];
const TENS = { 3: 'treinta', 4: 'cuarenta', 5: 'cincuenta', 6: 'sesenta', 7: 'setenta', 8: 'ochenta', 9: 'noventa' };
const HUNDREDS = {
  1: 'ciento',
  2: 'doscientos',
  3: 'trescientos',
  4: 'cuatrocientos',
  5: 'quinientos',
  6: 'seiscientos',
  7: 'setecientos',
  8: 'ochocientos',
  9: 'novecientos',
};

function below100(n) {
  if (n < 30) return UNITS[n];
  const t = Math.floor(n / 10);
  const u = n % 10;
  return u ? `${TENS[t]} y ${UNITS[u]}` : TENS[t];
}

/**
 * 0–999 in words. form: 'noun' (la mesa veintiuno), 'm' before a masculine noun (veintiún euros),
 * 'f' before a feminine noun (veintiuna cervezas).
 */
export function numberWords(n, form = 'noun') {
  if (!Number.isInteger(n) || n < 0 || n > 999) throw new Error(`numberWords: ${n} is out of range`);
  let w;
  if (n < 100) w = below100(n);
  else if (n === 100) w = 'cien';
  else w = HUNDREDS[Math.floor(n / 100)] + (n % 100 ? ` ${below100(n % 100)}` : '');
  if (form !== 'noun') w = w.replace(/(^|\s|veinti)uno$/, (_, p) => p + (form === 'm' ? 'un' : 'una'));
  return w.replace(/veintiun$/, 'veintiún');
}

/** A price in cents, the way a waiter says it: "doce con cincuenta", or "doce cincuenta" when short. */
export function priceWords(cents, style = 'con') {
  const e = Math.floor(cents / 100);
  const c = cents % 100;
  if (!c) return `${numberWords(e, 'm')} euros`;
  if (c < 10) throw new Error(`priceWords: ${cents} cents would be unclear when said`);
  return style === 'short' ? `${numberWords(e)} ${numberWords(c)}` : `${numberWords(e)} con ${numberWords(c)}`;
}

/** The hour as said before the minutes: "la una", "las cinco", "las diecisiete". */
function hourWords(h) {
  return h === 1 ? 'la una' : `las ${numberWords(h, 'f')}`;
}

/**
 * A clock time, without "a":
 * - 'trad': the usual way, by quarters and five minutes ("las ocho y media", "las nueve menos veinte");
 *   hour 1–12, minutes in 5s.
 * - 'digital': hour then minutes, as read off a clock ("las cinco cuarenta y tres"); hour 1–12, minutes 10–59.
 * - '24h': the same with a 24-hour clock, as in timetables ("las diecisiete cuarenta y tres"); minutes 10–59.
 */
export function clockWords(h, m, style = 'trad') {
  if (style !== 'trad') {
    if (m < 10) throw new Error(`clockWords: ${h}:${m} would be unclear read as digits`);
    if (style === 'digital' && (h < 1 || h > 12)) throw new Error(`clockWords: ${h} is not a 12-hour hour`);
    return `${hourWords(h)} ${numberWords(m)}`;
  }
  if (m % 5) throw new Error(`clockWords: ${h}:${m} is not said this way; use 'digital'`);
  let hour = h;
  let rest = '';
  if (m === 15) rest = ' y cuarto';
  else if (m === 30) rest = ' y media';
  else if (m === 45) {
    hour = (h % 12) + 1;
    rest = ' menos cuarto';
  } else if (m > 30) {
    hour = (h % 12) + 1;
    rest = ` menos ${numberWords(60 - m)}`;
  } else if (m > 0) rest = ` y ${numberWords(m)}`;
  return `${hourWords(hour)}${rest}`;
}

/** "a las ocho y media", "a la una", "a las nueve menos cuarto" (hour 1–12, minutes in 5s). */
export function timeWords(h, m) {
  return `a ${clockWords(h, m, 'trad')}`;
}

/** 1st, 2nd, 3rd, 4th… */
export function ordinal(n) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th');
  return `${n}${s}`;
}
