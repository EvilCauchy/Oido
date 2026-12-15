import raw from '../generated/words.json';
import { allItems, isPackOn } from './content';
import type { Item, Settings } from './types';

/** Word help: what a word in a card means, and verb tables. Data: content/words/. */

export type Pos = 'noun' | 'verb' | 'adj' | 'adv' | 'pron' | 'art' | 'prep' | 'conj' | 'num' | 'interj' | 'name';
export type Tense =
  | 'presente'
  | 'imperativo'
  | 'perfecto'
  | 'indefinido'
  | 'imperfecto'
  | 'futuro'
  | 'condicional'
  | 'subjuntivo'
  | 'infinitivo'
  | 'gerundio'
  | 'participio';
export type Person = 'yo' | 'tú' | 'él' | 'nosotros' | 'vosotros' | 'ellos' | 'usted' | 'ustedes';

export interface Lemma {
  pos: Pos;
  g?: 'm' | 'f';
  en: string;
  irr?: boolean;
  stem?: string;
  note?: string;
  art?: string;
}

export interface Form {
  of?: string;
  pos?: Pos;
  tense?: Tense;
  person?: Person;
  parts?: string;
  g?: 'm' | 'f';
  n?: 'pl';
  en?: string;
  note?: string;
}

export interface VerbTable {
  presente: string[];
  imperativo: string[];
  perfecto: string[];
  indefinido: string[];
  imperfecto: string[];
  gerundio: string;
  participio: string;
}

interface Words {
  lemmas: Record<string, Lemma>;
  forms: Record<string, Form>;
  cards: Record<string, Record<string, Form>>;
  verbs: Record<string, VerbTable>;
}

export const words = raw as unknown as Words;

const WORD_RE = /([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)/;

/** Splits text into words and the bits between them (spaces, punctuation). */
export function splitWords(text: string): { text: string; word: boolean }[] {
  return text
    .split(WORD_RE)
    .filter((t) => t !== '')
    .map((t) => ({ text: t, word: WORD_RE.test(t) }));
}

export interface Lookup {
  /** As written in the card. */
  word: string;
  /** The base word (dictionary form). */
  base: string;
  lemma?: Lemma;
  form: Form;
  pos?: Pos;
}

/** What a word means in one card. `nth` counts from 1 when the word appears twice. */
export function lookup(itemId: string, word: string, nth = 1): Lookup | null {
  const key = word.toLowerCase();
  const card = words.cards[itemId] ?? {};
  const form: Form = { ...(words.forms[key] ?? {}), ...(card[key] ?? {}), ...(card[`${key}#${nth}`] ?? {}) };
  const base = form.of ?? key;
  const lemma = words.lemmas[base];
  if (!lemma && !form.en) return null;
  return { word, base, lemma, form, pos: form.pos ?? lemma?.pos };
}

const POS_LABEL: Record<Pos, string> = {
  noun: 'noun',
  verb: 'verb',
  adj: 'adjective',
  adv: 'adverb',
  pron: 'pronoun',
  art: 'article',
  prep: 'preposition',
  conj: 'joining word',
  num: 'number',
  interj: 'expression',
  name: 'name',
};

/** Tense names in English grammar terms (Jorge's choice, 14 Dec). */
export const TENSE_NAME: Record<Tense, string> = {
  presente: 'Present',
  imperativo: 'Imperative',
  perfecto: 'Present perfect',
  indefinido: 'Preterite (simple past)',
  imperfecto: 'Imperfect',
  futuro: 'Future',
  condicional: 'Conditional (would…)',
  subjuntivo: 'Present subjunctive',
  infinitivo: 'Infinitive',
  gerundio: 'Gerund (-ing form)',
  participio: 'Past participle',
};

export const PERSON_LABEL: Record<Person, string> = {
  yo: 'yo',
  tú: 'tú',
  él: 'él / ella / usted',
  nosotros: 'nosotros / nosotras',
  vosotros: 'vosotros / vosotras',
  ellos: 'ellos / ellas / ustedes',
  usted: 'usted',
  ustedes: 'ustedes',
};

export interface Chip {
  text: string;
  cls?: string;
}

export interface WordView {
  word: string;
  parts?: string;
  chips: Chip[];
  meaning: string;
  lines: string[];
  note?: string;
  /** For verbs with a table: which verb, and the form to point at. */
  verb?: { base: string; tense?: Tense; person?: Person };
}

const article = (g: 'm' | 'f' | undefined, plural: boolean) =>
  plural ? (g === 'f' ? 'las' : 'los') : g === 'f' ? 'la' : 'el';

/** Turns a lookup into what the popup shows. */
export function describe(l: Lookup): WordView {
  const { word, base, lemma, form, pos } = l;
  const chips: Chip[] = [];
  const lines: string[] = [];
  if (pos) chips.push({ text: POS_LABEL[pos] });
  const plural = form.n === 'pl';
  if (pos === 'noun') {
    const g = form.g ?? lemma?.g;
    if (g) chips.push({ text: g === 'f' ? 'feminine' : 'masculine' });
    if (plural) chips.push({ text: 'plural' });
    if (g && plural && base !== word.toLowerCase()) lines.push(`One: ${lemma?.art ?? article(g, false)} ${base}`);
    else if (g && !plural) lines.push(`With “the”: ${lemma?.art ?? article(g, false)} ${base}`);
  } else if (pos === 'adj' || pos === 'pron') {
    if (form.g === 'f') chips.push({ text: plural ? 'feminine plural' : 'feminine' });
    else if (plural) chips.push({ text: 'plural' });
    if (base !== word.toLowerCase()) lines.push(`Base form: ${base}`);
  } else if (pos === 'verb') {
    if (lemma?.irr) chips.push({ text: 'irregular', cls: 'irr' });
    else if (lemma?.stem) chips.push({ text: `stem change ${lemma.stem}`, cls: 'stem' });
    const t = form.tense;
    if (t === 'infinitivo') lines.push('Infinitive: the base form of the verb');
    else if (t) {
      const who = form.person ? `, ${PERSON_LABEL[form.person]}` : '';
      lines.push(`From ${base}: ${TENSE_NAME[t]}${who}`);
    } else if (base !== word.toLowerCase()) lines.push(`From ${base}`);
  } else if (base !== word.toLowerCase() && lemma) {
    lines.push(`Base form: ${base}`);
  }
  const verb = pos === 'verb' && words.verbs[base] ? { base, tense: form.tense, person: form.person } : undefined;
  return {
    word,
    parts: form.parts,
    chips,
    meaning: form.en ?? lemma?.en ?? '',
    lines,
    note: form.note ?? lemma?.note,
    verb,
  };
}

/* ---------- Verb tables ---------- */

export type TableTense = 'presente' | 'imperativo' | 'perfecto' | 'ir-a';

/** Tenses on the verb screen, in order. The two other past tenses are in the data for later. */
export const TABLE_TENSES: { id: TableTense; name: string; about: string }[] = [
  { id: 'presente', name: 'Present', about: 'What happens now or usually.' },
  { id: 'imperativo', name: 'Imperative', about: 'Telling someone to do something.' },
  {
    id: 'perfecto',
    name: 'Present perfect',
    about: 'What has happened (today, this week, ever). haber + past participle.',
  },
  { id: 'ir-a', name: 'Going to', about: 'What is going to happen. ir a + infinitive.' },
];

const SIX: Person[] = ['yo', 'tú', 'él', 'nosotros', 'vosotros', 'ellos'];
const FOUR: Person[] = ['tú', 'usted', 'vosotros', 'ustedes'];
const IR_A = ['voy a', 'vas a', 'va a', 'vamos a', 'vais a', 'van a'];

export interface TableRow {
  person: Person;
  form: string;
  /** For regular verbs: where the ending starts, so it can be coloured. */
  endingAt?: number;
}

export function tableFor(base: string, tense: TableTense): TableRow[] {
  const t = words.verbs[base];
  if (!t) return [];
  const regular = !words.lemmas[base]?.irr && !words.lemmas[base]?.stem;
  const stem = base.slice(0, -2);
  if (tense === 'ir-a') return SIX.map((person, i) => ({ person, form: `${IR_A[i]} ${base}` }));
  const forms = t[tense] ?? [];
  const persons = tense === 'imperativo' ? FOUR : SIX;
  return forms.map((form, i) => ({
    person: persons[i],
    form,
    endingAt: regular && tense !== 'perfecto' && form.startsWith(stem) ? stem.length : undefined,
  }));
}

/** The tenses this verb has a table for. haber is only a helper verb here: no commands, no "going to". */
export function tensesFor(base: string): typeof TABLE_TENSES {
  const t = words.verbs[base];
  if (!t) return [];
  return TABLE_TENSES.filter((x) => (x.id === 'ir-a' ? t.perfecto.length > 0 : t[x.id].length > 0));
}

/** Which table and row to open for a form she tapped. */
export function tableTarget(tense?: Tense, person?: Person): { tense: TableTense; person?: Person } {
  if (tense === 'presente' || tense === 'imperativo') return { tense, person };
  if (tense === 'perfecto' || tense === 'participio') return { tense: 'perfecto', person };
  return { tense: 'presente' };
}

/* ---------- Verbs in the cards ---------- */

export interface VerbUse {
  item: Item;
  word: string;
}

let index: Map<string, VerbUse[]> | null = null;

/** Every card that uses each verb (all Spanish cards, in pack order). */
export function verbUses(): Map<string, VerbUse[]> {
  if (index) return index;
  index = new Map();
  for (const item of allItems) {
    if (item.ca) continue;
    const seen = new Map<string, number>();
    for (const piece of splitWords(item.es.replace(/[{}]/g, ''))) {
      if (!piece.word) continue;
      const k = piece.text.toLowerCase();
      const nth = (seen.get(k) ?? 0) + 1;
      seen.set(k, nth);
      const l = lookup(item.id, piece.text, nth);
      if (l?.pos !== 'verb' || !words.verbs[l.base]) continue;
      const list = index.get(l.base) ?? [];
      if (!list.some((u) => u.item.id === item.id)) list.push({ item, word: piece.text });
      index.set(l.base, list);
    }
  }
  return index;
}

export type Ending = 'ar' | 'er' | 'ir';

export function endingOf(base: string): Ending {
  const e = base.slice(-2).replace('í', 'i');
  return e === 'ar' || e === 'er' ? e : 'ir';
}

/** Verbs used in the packs that are switched on, with how many cards use each. */
export function verbsInUse(s: Settings): { base: string; lemma: Lemma; cards: number }[] {
  const out: { base: string; lemma: Lemma; cards: number }[] = [];
  for (const [base, uses] of verbUses()) {
    const n = uses.filter((u) => isPackOn(u.item.pack, s)).length;
    if (n > 0) out.push({ base, lemma: words.lemmas[base], cards: n });
  }
  return out.sort((a, b) => a.base.localeCompare(b.base, 'es'));
}
