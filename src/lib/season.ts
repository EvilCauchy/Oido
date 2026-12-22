import { settings } from './store';
import { isAdmin } from './teacher';

/**
 * The Christmas look: from 23 December to 1 January, by the phone's own date.
 * Today greets her for the day and the colours turn red, green and gold.
 */
export function isChristmas(now = new Date()): boolean {
  const m = now.getMonth();
  const d = now.getDate();
  return (m === 11 && d >= 23) || (m === 0 && d === 1);
}

/** The greeting on Today for the day, or null outside Christmas. */
export function christmasGreeting(now = new Date()): string | null {
  if (!isChristmas(now)) return null;
  const d = now.getDate();
  if (now.getMonth() === 0) return '¡Feliz Año Nuevo';
  if (d <= 26) return '¡Feliz Navidad';
  if (d === 31) return '¡Feliz Nochevieja';
  return '¡Felices fiestas';
}

/** New Year's Eve: the day of the twelve grapes. */
export const isNochevieja = (now = new Date()) => now.getMonth() === 11 && now.getDate() === 31;

/**
 * The day the Christmas look goes by, or null when it's off: the real date from 23 Dec to 1 Jan,
 * or 24 December while the teacher previews it. The Settings switch turns it all off.
 */
export function christmasDay(now = new Date()): Date | null {
  const s = settings.value;
  if (s.christmasLook === false) return null;
  if (isChristmas(now)) return now;
  if (isAdmin.value && s.previewChristmas) return new Date(now.getFullYear(), 11, 24, 12);
  return null;
}
