import { signal } from '@preact/signals';
import type { EventRec } from './types';

/**
 * "About me": what she tells the teacher about her work and life, so new packs fit her.
 * Saved as an 'about' event (the newest one counts), so it syncs like everything else
 * and needs no database change. A copy is kept in the local meta store under 'aboutMe'.
 */
export interface AboutMe {
  /** What she does at work. */
  role: string[];
  /** What's hard at work. */
  hard: string[];
  hardOther: string;
  /** Where else she needs Spanish. */
  outside: string[];
  outsideOther: string;
  /** Anything coming up soon (an interview, a doctor's visit…). */
  soon: string;
  /** What she'd like to learn next. */
  learn: string;
  /** When she practises. */
  when: string[];
}

export interface AboutSaved {
  answers: AboutMe;
  ts: string;
}

export const EMPTY_ABOUT: AboutMe = {
  role: [],
  hard: [],
  hardOther: '',
  outside: [],
  outsideOther: '',
  soon: '',
  learn: '',
  when: [],
};

/** The choices offered for each tap-to-choose question. */
export const ABOUT_CHOICES = {
  role: ['Serving tables', 'Behind the bar', 'Kitchen', 'Reception', 'Cleaning', 'Other'],
  hard: [
    'Taking orders',
    "Customers' questions",
    'Colleagues talking fast',
    "The manager's instructions",
    'Phone calls',
    'Payment and the till',
    'Problems and complaints',
  ],
  outside: [
    'Doctor or pharmacy',
    'Shops',
    'Bank',
    'Landlord or flat',
    'Transport',
    'Government offices (NIE, papers)',
    'Making friends',
  ],
  when: ['On the way to work', 'In breaks', 'At home', 'Before bed'],
} as const;

/** The newest answers in a list of events, if there are any. */
export function latestAbout(events: EventRec[]): AboutSaved | null {
  let best: EventRec | null = null;
  for (const e of events) if (e.kind === 'about' && (!best || e.ts > best.ts)) best = e;
  return best ? { answers: pickAnswers(best.data as Partial<AboutMe>), ts: best.ts } : null;
}

/** Only the questions the form asks now (older saves may hold questions that were dropped). */
export function pickAnswers(data: Partial<AboutMe>): AboutMe {
  const a = { ...EMPTY_ABOUT };
  for (const k of Object.keys(EMPTY_ABOUT) as (keyof AboutMe)[]) {
    const v = data[k];
    if (Array.isArray(EMPTY_ABOUT[k]) ? Array.isArray(v) : typeof v === 'string') (a as Record<string, unknown>)[k] = v;
  }
  return a;
}

/** Whether she has answered anything at all. */
export function hasAnswers(a: AboutMe): boolean {
  return Object.values(a).some((v) => (Array.isArray(v) ? v.length > 0 : v.trim() !== ''));
}

/** Her answers, signed in on this device. */
export const about = signal<AboutSaved | null>(null);
