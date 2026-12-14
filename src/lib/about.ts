import { signal } from '@preact/signals';
import type { EventRec } from './types';

/**
 * "About me": what she tells the teacher about her work and life, so new packs fit her.
 * Saved as an 'about' event (the newest one counts), so it syncs like everything else
 * and needs no database change. A copy is kept in the local meta store under 'aboutMe'.
 */
export interface AboutMe {
  /** Where she works, or 'Looking for work'. */
  work: string[];
  /** What she does there. */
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
  /** Whether she can usually play sound. */
  sound: string;
}

export interface AboutSaved {
  answers: AboutMe;
  ts: string;
}

export const EMPTY_ABOUT: AboutMe = {
  work: [],
  role: [],
  hard: [],
  hardOther: '',
  outside: [],
  outsideOther: '',
  soon: '',
  learn: '',
  when: [],
  sound: '',
};

/** The choices offered for each tap-to-choose question. */
export const ABOUT_CHOICES = {
  work: ['Café or bar', 'Restaurant', 'Hotel', 'Shop', 'Other', 'Looking for work'],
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
  sound: ['Yes', 'Sometimes', 'Rarely'],
} as const;

/** The newest answers in a list of events, if there are any. */
export function latestAbout(events: EventRec[]): AboutSaved | null {
  let best: EventRec | null = null;
  for (const e of events) if (e.kind === 'about' && (!best || e.ts > best.ts)) best = e;
  return best ? { answers: { ...EMPTY_ABOUT, ...(best.data as Partial<AboutMe>) }, ts: best.ts } : null;
}

/** Whether she has answered anything at all. */
export function hasAnswers(a: AboutMe): boolean {
  return Object.values(a).some((v) => (Array.isArray(v) ? v.length > 0 : v.trim() !== ''));
}

/** Her answers, signed in on this device. */
export const about = signal<AboutSaved | null>(null);
