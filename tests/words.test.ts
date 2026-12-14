import { describe, expect, it } from 'vitest';
import { allItems } from '../src/lib/content';
import { DEFAULT_SETTINGS } from '../src/lib/store';
import {
  describe as describeWord,
  lookup,
  splitWords,
  tableFor,
  tableTarget,
  tensesFor,
  verbsInUse,
  verbUses,
  words,
} from '../src/lib/words';

describe('word help', () => {
  it('splits a line into words and the bits between them', () => {
    expect(splitWords('¿Me pones un café?')).toEqual([
      { text: '¿', word: false },
      { text: 'Me', word: true },
      { text: ' ', word: false },
      { text: 'pones', word: true },
      { text: ' ', word: false },
      { text: 'un', word: true },
      { text: ' ', word: false },
      { text: 'café', word: true },
      { text: '?', word: false },
    ]);
  });

  it('knows every word in every Spanish card', () => {
    const missing: string[] = [];
    for (const item of allItems) {
      if (item.ca) continue;
      const seen = new Map<string, number>();
      for (const p of splitWords(item.es.replace(/[{}]/g, ''))) {
        if (!p.word) continue;
        const nth = (seen.get(p.text.toLowerCase()) ?? 0) + 1;
        seen.set(p.text.toLowerCase(), nth);
        if (!lookup(item.id, p.text, nth)) missing.push(`${item.id}: ${p.text}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('describes a noun with its gender and article', () => {
    const v = describeWord(lookup('cb-ponme-cana', 'caña')!);
    expect(v.chips.map((c) => c.text)).toEqual(['noun', 'feminine']);
    expect(v.lines).toContain('With “the”: la caña');
  });

  it('splits a verb with a pronoun on the end and points at its table', () => {
    const v = describeWord(lookup('cb-ponme-cana', 'Ponme')!);
    expect(v.parts).toBe('pon + me');
    expect(v.chips[1]).toEqual({ text: 'irregular', cls: 'irr' });
    expect(v.lines).toContain('From poner: Imperativo, tú');
    expect(v.verb).toEqual({ base: 'poner', tense: 'imperativo', person: 'tú' });
  });

  it('reads the same word differently in one card', () => {
    expect(lookup('jb-vuelve', 'mañana', 1)!.lemma?.pos).toBe('adv');
    expect(lookup('jb-vuelve', 'mañana', 2)!.pos).toBe('noun');
  });

  it('builds verb tables', () => {
    expect(tableFor('poner', 'imperativo').map((r) => r.form)).toEqual(['pon', 'ponga', 'poned', 'pongan']);
    const hablar = tableFor('hablar', 'presente');
    expect(hablar.map((r) => r.form)).toEqual(['hablo', 'hablas', 'habla', 'hablamos', 'habláis', 'hablan']);
    expect(hablar[0].endingAt).toBe(4);
    expect(tableFor('poner', 'presente')[0].endingAt).toBeUndefined();
    expect(tableFor('tener', 'ir-a')[3].form).toBe('vamos a tener');
    expect(tensesFor('haber').map((t) => t.id)).toEqual(['presente']);
    expect(tableTarget('participio')).toEqual({ tense: 'perfecto', person: undefined });
  });

  it('lists verbs only from the packs that are switched on', () => {
    expect(
      verbUses()
        .get('poner')
        ?.some((u) => u.item.id === 'cb-ponme-cana'),
    ).toBe(true);
    const on = verbsInUse(DEFAULT_SETTINGS).map((v) => v.base);
    const withHealth = verbsInUse({ ...DEFAULT_SETTINGS, activePacks: ['health'] }).map((v) => v.base);
    expect(on).toContain('poner');
    expect(withHealth.length).toBeGreaterThan(on.length);
    for (const base of withHealth) expect(words.verbs[base]).toBeDefined();
  });
});
