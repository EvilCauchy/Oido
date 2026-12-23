import raw from '../generated/content.json';
import audioFiles from '../generated/audio.json';
import type { Content, Item, Pack, Settings, Speaker } from './types';
import { packIsOn } from './session';

export const content = raw as unknown as Content;

export const packs: Pack[] = content.packs;
export const items: Record<string, Item> = content.items;
export const allItems: Item[] = packs.flatMap((p) => p.items.map((id) => items[id]));
export const packOrder = new Map(packs.map((p, i) => [p.id, i]));
/** Packs that start switched off (see `optional:` in the pack's YAML). */
export const optionalPacks: ReadonlySet<string> = new Set(packs.filter((p) => p.optional).map((p) => p.id));

/** Recordings of one line: a female voice, a male voice, and/or one with no voice marked. */
export interface Recordings {
  f?: string;
  m?: string;
  any?: string;
}

/** Groups audio file names by item or order id: "<id>.f.mp3", "<id>.m.mp3" or "<id>.mp3". */
export function groupAudio(files: string[]): Map<string, Recordings> {
  const out = new Map<string, Recordings>();
  for (const f of files) {
    const name = f.replace(/\.[a-z0-9]+$/i, '');
    const m = /^(.+)\.([fm])$/.exec(name);
    const id = m ? m[1] : name;
    const rec = out.get(id) ?? {};
    rec[m ? (m[2] as 'f' | 'm') : 'any'] = f;
    out.set(id, rec);
  }
  return out;
}

/** Audio files in public/audio, keyed by item or order id. */
export const audioById = groupAudio(audioFiles as string[]);

/**
 * A question asked from a practice screen is saved as a note whose context names
 * what it is about: "card:<item id>" or "order:<order id>". This gives the Spanish
 * it refers to, or undefined for an ordinary note.
 */
export function aboutText(context: string): string | undefined {
  const m = /^(card|order|number):(.+)$/.exec(context);
  if (!m) return undefined;
  if (m[1] === 'card') {
    const it = items[m[2]];
    return it ? (it.ca ?? plain(it.es)) : undefined;
  }
  if (m[1] === 'number') return content.numbers.find((l) => l.id === m[2])?.es;
  return content.comanda.orders.find((o) => o.id === m[2])?.es;
}

export function packById(id: string): Pack | undefined {
  return packs.find((p) => p.id === id);
}

/** Spanish text with the {key word} markers removed. */
export function plain(es: string): string {
  return es.replace(/[{}]/g, '');
}

/** Splits "¿Me pones un {cortado}?" into parts, marking the key word. */
export function parts(es: string): { text: string; key: boolean }[] {
  const out: { text: string; key: boolean }[] = [];
  const re = /\{([^}]+)\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(es))) {
    if (m.index > last) out.push({ text: es.slice(last, m.index), key: false });
    out.push({ text: m[1], key: true });
    last = m.index + m[0].length;
  }
  if (last < es.length) out.push({ text: es.slice(last), key: false });
  return out;
}

/** Who says a line, in plain English. */
export const speakerLabel: Record<Speaker, string> = {
  you: 'You say',
  customer: 'A customer says',
  manager: 'The manager says',
  kitchen: 'A cook says',
  colleague: 'A colleague says',
  interviewer: 'The interviewer says',
  pharmacist: 'The pharmacist says',
  doctor: 'The doctor says',
  receptionist: 'The receptionist says',
  shop: 'The shop assistant says',
  official: 'The person at the desk says',
  friend: 'A friend says',
  someone: 'Someone you meet says',
  instructor: 'The dance teacher says',
  sign: 'On a sign',
  menu: 'On the menu',
};

/** A line someone else says to her: she needs to understand it, but rarely says it herself. */
export const isHeard = (s?: Speaker) => !!s && s !== 'you' && s !== 'sign' && s !== 'menu';

/** Whether a pack is part of daily practice with these settings. */
export const isPackOn = (packId: string, s: Settings) => packIsOn(packId, s, optionalPacks);
