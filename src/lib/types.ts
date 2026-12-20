export type Speaker =
  | 'you'
  | 'customer'
  | 'manager'
  | 'kitchen'
  | 'colleague'
  | 'interviewer'
  | 'pharmacist'
  | 'doctor'
  | 'receptionist'
  | 'shop'
  | 'official'
  | 'friend'
  | 'bartender'
  | 'stranger'
  | 'sign'
  | 'menu';

export interface Item {
  id: string;
  pack: string;
  /** Spanish. Words in {braces} are the key words used for fill-the-gap cards. */
  es: string;
  en: string;
  /** Catalan, for reading-only items. */
  ca?: string;
  note?: string;
  speaker?: Speaker;
  /** Text for the voice, if it should differ from `es`. */
  say?: string;
  priority: 1 | 2 | 3;
  listen: boolean;
  cloze: boolean;
  idx: number;
  /** When the item was added, and when its words last changed (ISO), from content/history.json. */
  added?: string;
  changed?: string;
}

export interface Pack {
  id: string;
  title: string;
  description: string;
  order: number;
  /** Name of the pack's picture in PackIcon (src/components/PackIcon.tsx). */
  icon: string;
  /** Optional packs (life outside work) start switched off until she turns them on. */
  optional?: boolean;
  /** Fun packs (night out, Christmas): start off like optional ones, listed apart in their own colour. */
  fun?: boolean;
  items: string[];
}

export type MenuGroup = 'coffee' | 'drink' | 'food';

export interface MenuItem {
  id: string;
  label: string;
  en: string;
  group: MenuGroup;
}

export interface Modifier {
  id: string;
  label: string;
  en: string;
  groups: MenuGroup[];
}

export interface TicketLine {
  item: string;
  qty: number;
  mods: string[];
}

export interface Order {
  id: string;
  level: 1 | 2 | 3;
  es: string;
  en: string;
  ticket: TicketLine[];
}

export interface Content {
  version: string;
  packs: Pack[];
  items: Record<string, Item>;
  comanda: { menu: MenuItem[]; mods: Modifier[]; orders: Order[] };
  numbers: NumberLine[];
}

/** What she is asked to type in Numbers by ear. */
export type NumberAsk = 'table' | 'count' | 'price' | 'time' | 'day' | 'minutes';

/** Which side of the drill: numbers (the default) or times. */
export type NumberDrill = 'numbers' | 'times';

/** The part of the day said after a time: "de la mañana", "de la tarde", "de la noche". */
export type DayPart = 'mañana' | 'tarde' | 'noche';

/** One "Numbers by ear" sentence (content/numbers.yaml). */
export interface NumberLine {
  id: string;
  /** Left out for numbers; 'times' for the Times side. */
  drill?: 'times';
  level: number;
  ask: NumberAsk;
  /** Times said with "de la mañana/tarde/noche": she also picks the part of the day, and answer is the 24-hour time. */
  part?: DayPart;
  /** Digits as typed: "23", "12,50" (price), "8:30" (time). */
  answer: string;
  es: string;
  en: string;
  /** The part of `es` that says the number. */
  words: string;
}

export type Skill = 'read' | 'listen';

/** A ts-fsrs Card with dates stored as ISO strings. */
export interface StoredFsrs {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review?: string;
}

export interface CardState {
  fsrs?: StoredFsrs;
  /** Marked as already known: hidden from reading practice, checked again later. */
  mastered?: boolean;
  masteredAt?: string;
  checkDue?: string;
  checkGapDays?: number;
  triage?: 'know' | 'unsure' | 'new';
}

export interface CardRec extends CardState {
  key: string;
  itemId: string;
  skill: Skill;
  updatedAt: string;
  dirty: 0 | 1;
}

export type EventKind = 'review' | 'triage' | 'mastered' | 'unmastered' | 'comanda' | 'about' | 'numbers';

export interface EventRec {
  id: string;
  ts: string;
  kind: EventKind;
  itemId?: string;
  skill?: string;
  data: Record<string, unknown>;
  synced: 0 | 1;
}

export type CaptureStatus = 'new' | 'added' | 'dismissed';

/** heard = something she didn't understand; request = something she wants to learn. */
export type CaptureKind = 'heard' | 'request';

export interface CaptureRec {
  id: string;
  kind: CaptureKind;
  createdAt: string;
  updatedAt: string;
  text: string;
  context: string;
  guess?: string;
  status: CaptureStatus;
  adminNote?: string;
  synced: 0 | 1;
}

/** Which recorded voice to play: female, male, or alternating card by card. */
export type VoicePref = 'f' | 'm' | 'mix';

export interface Settings {
  voiceURI?: string;
  voicePref: VoicePref;
  rate: number;
  newPerDay: number;
  sessionSize: number;
  /** Packs she switched off. */
  inactivePacks: string[];
  /** Optional packs she switched on. */
  activePacks: string[];
  /** On Read cards, play the recording as soon as the whole Spanish line is on screen. */
  autoPlayRead: boolean;
  /** The Christmas look from 24 December to 1 January (on unless she turns it off). */
  christmasLook: boolean;
  /** Teacher only: show the Christmas look now, to check it before the 24th. */
  previewChristmas?: boolean;
}

export interface Profile {
  id: string;
  email: string;
  displayName: string;
  role: 'learner' | 'admin';
}
