import { signal } from '@preact/signals';
import { audioById } from './content';
import { settings } from './store';
import { audioUrl } from './offline';

/** Spanish voices this device offers. */
export const spanishVoices = signal<SpeechSynthesisVoice[]>([]);
export const hasCatalanVoice = signal(false);

const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
let allVoices: SpeechSynthesisVoice[] = [];
let current: HTMLAudioElement | null = null;
/** Bumped by every stop, so a sound that was stopped can't start the device voice later. */
let playToken = 0;
let pendingSynth: ReturnType<typeof setTimeout> | null = null;
let finishCurrent: (() => void) | null = null;

function refresh() {
  if (!synth) return;
  allVoices = synth.getVoices();
  const es = allVoices.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('es'));
  // Spain first, then better-quality voices.
  const score = (v: SpeechSynthesisVoice) =>
    (/es-es/i.test(v.lang.replace('_', '-')) ? 0 : 10) + (/premium|enhanced|mejorad|neural|natural/i.test(v.name) ? 0 : 1);
  spanishVoices.value = es.sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));
  hasCatalanVoice.value = allVoices.some((v) => v.lang.toLowerCase().replace('_', '-').startsWith('ca'));
}

export function initSpeech(): void {
  if (!synth) return;
  refresh();
  synth.addEventListener?.('voiceschanged', refresh);
  // iOS fills the list late and doesn't always fire the event.
  setTimeout(refresh, 400);
  setTimeout(refresh, 1500);
}

export const speechAvailable = () => !!synth || audioById.size > 0;

function voiceFor(lang: 'es' | 'ca'): SpeechSynthesisVoice | undefined {
  if (lang === 'ca') return allVoices.find((v) => v.lang.toLowerCase().replace('_', '-').startsWith('ca'));
  const chosen = settings.value.voiceURI;
  return (chosen && spanishVoices.value.find((v) => v.voiceURI === chosen)) || spanishVoices.value[0];
}

export function stopSpeech(): void {
  playToken++;
  if (pendingSynth) {
    clearTimeout(pendingSynth);
    pendingSynth = null;
  }
  if (current) {
    current.onended = null;
    current.onerror = null;
    current.pause();
    current = null;
  }
  synth?.cancel();
  // Let anyone waiting on the stopped sound carry on.
  const finish = finishCurrent;
  finishCurrent = null;
  finish?.();
}

/** iOS only allows speech after a tap. Call this inside the first tap of a session. */
export function unlockSpeech(): void {
  if (!synth) return;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  synth.speak(u);
}

export type Gender = 'f' | 'm';

export const otherGender = (g: Gender): Gender => (g === 'f' ? 'm' : 'f');

let mixTurn: Gender = 'm';

/** The voice for the next card or order: the chosen one, or the other one each time in Mix. */
export function nextGender(): Gender {
  const pref = settings.value.voicePref ?? 'mix';
  if (pref !== 'mix') return pref;
  mixTurn = otherGender(mixTurn);
  return mixTurn;
}

/** The recording to play for a line: the asked-for voice, else the other voice, else an unmarked file. */
export function recordingFor(id: string | undefined, gender: Gender): string | undefined {
  const r = id ? audioById.get(id) : undefined;
  if (!r) return undefined;
  return r[gender] ?? r[otherGender(gender)] ?? r.any;
}

/** Whether a line has recordings in both voices, so the voice can be switched. */
export const hasBothVoices = (id: string | undefined): boolean => {
  const r = id ? audioById.get(id) : undefined;
  return !!(r?.f && r?.m);
};

export interface SayOptions {
  /** Item or order id, to use a recorded file if there is one. */
  id?: string;
  lang?: 'es' | 'ca';
  slow?: boolean;
  /** Which recorded voice to use. Leave out to follow the setting. */
  gender?: Gender;
}

/** Speaks Spanish text. Resolves when finished (or after a safety timeout). */
export function say(text: string, opts: SayOptions = {}): Promise<void> {
  stopSpeech();
  const rate = settings.value.rate * (opts.slow ? 0.7 : 1);
  const file = opts.id ? recordingFor(opts.id, opts.gender ?? nextGender()) : undefined;
  const token = playToken;
  if (file) {
    const a = new Audio(audioUrl(file));
    a.playbackRate = rate;
    current = a;
    return new Promise((resolve) => {
      finishCurrent = resolve;
      // Only fall back to the device voice if this sound is still the one playing.
      // A stopped sound also rejects play() (AbortError); that must not start a second voice.
      const fallBack = (err?: unknown) => {
        if (token !== playToken || current !== a) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        current = null;
        finishCurrent = null;
        resolve(speakSynth(text, opts.lang ?? 'es', rate));
      };
      a.onended = () => {
        if (current === a) current = null;
        if (finishCurrent === resolve) finishCurrent = null;
        resolve();
      };
      a.onerror = () => fallBack();
      a.play().catch(fallBack);
    });
  }
  return speakSynth(text, opts.lang ?? 'es', rate);
}

function speakSynth(text: string, lang: 'es' | 'ca', rate: number): Promise<void> {
  if (!synth) return Promise.resolve();
  const token = playToken;
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    const v = voiceFor(lang);
    if (v) u.voice = v;
    u.lang = v?.lang ?? (lang === 'ca' ? 'ca-ES' : 'es-ES');
    u.rate = rate;
    const done = () => {
      clearTimeout(timer);
      if (finishCurrent === done) finishCurrent = null;
      resolve();
    };
    finishCurrent = done;
    // Some browsers occasionally never fire "end".
    const timer = setTimeout(done, 2000 + (text.length * 110) / rate);
    u.onend = done;
    u.onerror = done;
    // A short pause after cancel() avoids a Safari bug where the new utterance is dropped.
    // stopSpeech() clears this, so a stopped line is never spoken late.
    pendingSynth = setTimeout(() => {
      pendingSynth = null;
      if (token === playToken) synth.speak(u);
    }, 60);
  });
}
