import raw from '../generated/content.json';
import audioFiles from '../generated/audio.json';
import type { Content, Item, Pack, Speaker } from './types';

export const content = raw as unknown as Content;

export const packs: Pack[] = content.packs;
export const items: Record<string, Item> = content.items;
export const allItems: Item[] = packs.flatMap((p) => p.items.map((id) => items[id]));
export const packOrder = new Map(packs.map((p, i) => [p.id, i]));

/** Audio files in public/audio, keyed by item or order id. */
export const audioById = new Map<string, string>(
  (audioFiles as string[]).map((f) => [f.replace(/\.[a-z0-9]+$/i, ''), f]),
);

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

export const speakerLabel: Record<Speaker, string> = {
  you: 'You say',
  customer: 'Customer',
  manager: 'Manager',
  kitchen: 'Kitchen',
  colleague: 'Colleague',
  interviewer: 'Interviewer',
  sign: 'Sign',
  menu: 'Menu',
};
