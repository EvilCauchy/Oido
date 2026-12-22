import { describe, expect, it } from 'vitest';
import { christmasDay, christmasGreeting, isChristmas } from '../src/lib/season';
import { DEFAULT_SETTINGS, profile, settings } from '../src/lib/store';

const at = (m: number, d: number) => new Date(2026, m, d, 12);

describe('Christmas look', () => {
  it('runs from 23 December to 1 January', () => {
    expect(isChristmas(at(11, 22))).toBe(false);
    expect(isChristmas(new Date(2026, 11, 23, 0, 0))).toBe(true);
    expect(isChristmas(at(11, 24))).toBe(true);
    expect(isChristmas(at(11, 31))).toBe(true);
    expect(isChristmas(at(0, 1))).toBe(true);
    expect(isChristmas(at(0, 2))).toBe(false);
  });

  it('greets her for the day', () => {
    expect(christmasGreeting(at(11, 25))).toBe('¡Feliz Navidad');
    expect(christmasGreeting(at(11, 28))).toBe('¡Felices fiestas');
    expect(christmasGreeting(at(11, 31))).toBe('¡Feliz Nochevieja');
    expect(christmasGreeting(at(0, 1))).toBe('¡Feliz Año Nuevo');
    expect(christmasGreeting(at(6, 1))).toBeNull();
  });

  it('turns off in Settings, and only the teacher can preview it early', () => {
    settings.value = { ...DEFAULT_SETTINGS };
    expect(christmasDay(at(11, 25))).not.toBeNull();
    expect(christmasDay(at(11, 20))).toBeNull();

    settings.value = { ...DEFAULT_SETTINGS, christmasLook: false };
    expect(christmasDay(at(11, 25))).toBeNull();

    settings.value = { ...DEFAULT_SETTINGS, previewChristmas: true };
    profile.value = { id: 'l', email: '', displayName: '', role: 'learner' };
    expect(christmasDay(at(11, 20))).toBeNull();
    profile.value = { id: 'a', email: '', displayName: '', role: 'admin' };
    expect(christmasDay(at(11, 20))?.getDate()).toBe(24);
    profile.value = null;
    settings.value = DEFAULT_SETTINGS;
  });
});
