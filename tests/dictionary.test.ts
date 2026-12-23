import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/lib/store';
import { fold, headword, letterOf, search, wordIndex, wordsInUse, wordStart } from '../src/lib/words';

describe('Words list', () => {
  it('folds accents letter for letter and keeps ñ', () => {
    expect(fold('Japón')).toBe('japon');
    expect(fold('¿Qué TAMAÑO?')).toBe('¿que tamaño?');
    expect(fold('Él está aquí').length).toBe('Él está aquí'.length);
    expect(letterOf('árbol')).toBe('A');
    expect(letterOf('ñoqui')).toBe('Ñ');
  });

  it('finds where a search starts a word', () => {
    expect(wordStart('la cuenta, por favor', 'cue')).toBe(3);
    expect(wordStart('descuento', 'cue')).toBe(3); // no word starts with it: the first place it appears
    expect(wordStart('la mesa', 'xyz')).toBe(-1);
  });

  it('indexes every card word under its dictionary form', () => {
    const querer = wordIndex().get('querer');
    expect(querer?.forms.has('quieres')).toBe(true);
    expect(querer?.items.length).toBeGreaterThan(1);
    expect(headword(wordIndex().get('mesa')!)).toEqual({ art: 'la', word: 'mesa' });
    expect(headword(wordIndex().get('japón')!).word).toBe('Japón');
  });

  it('lists only words from switched-on packs, A to Z', () => {
    const on = wordsInUse(DEFAULT_SETTINGS);
    const all = wordsInUse({ ...DEFAULT_SETTINGS, activePacks: ['health', 'shops', 'christmas'] });
    expect(all.length).toBeGreaterThan(on.length);
    const bases = on.map((e) => e.base);
    expect([...bases].sort((a, b) => a.localeCompare(b, 'es'))).toEqual(bases);
  });

  it('searches in Spanish without accents, by a form, and in English', () => {
    expect(search('cafe', DEFAULT_SETTINGS).words[0].base).toBe('café');
    expect(search('quieres', DEFAULT_SETTINGS).words.map((e) => e.base)).toContain('querer');
    expect(search('fork', DEFAULT_SETTINGS).words.map((e) => e.base)).toContain('tenedor');
    const r = search('cuenta', DEFAULT_SETTINGS);
    expect(r.words[0].base).toBe('cuenta');
    expect(r.items.length).toBeGreaterThan(0);
  });

  it('counts what it finds in packs that are switched off', () => {
    const r = search('turrón', DEFAULT_SETTINGS);
    expect(r.words).toEqual([]);
    expect(r.offWords + r.offItems).toBeGreaterThan(0);
  });
});
