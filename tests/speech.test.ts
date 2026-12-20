import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Fake browser: a device voice that records what it was asked to say, and an
// <audio> whose play() rejects with AbortError when pause() interrupts it, as browsers do.
const spoken: string[] = [];
class FakeUtterance {
  voice: unknown;
  lang = '';
  rate = 1;
  volume = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) {}
}
const players: FakeAudio[] = [];
class FakeAudio {
  playbackRate = 1;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private reject: ((e: unknown) => void) | null = null;
  constructor(public src: string) {
    players.push(this);
  }
  play() {
    return new Promise<void>((_, reject) => (this.reject = reject));
  }
  pause() {
    this.reject?.(new DOMException('The play() request was interrupted by a call to pause().', 'AbortError'));
  }
  fail(name: string) {
    this.reject?.(new DOMException('fail', name));
  }
}

vi.stubGlobal('window', { speechSynthesis: { getVoices: () => [], speak: (u: FakeUtterance) => spoken.push(u.text), cancel: () => {} } });
vi.stubGlobal('speechSynthesis', (globalThis as any).window.speechSynthesis);
vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
vi.stubGlobal('Audio', FakeAudio);

vi.mock('../src/lib/content', () => ({ audioById: new Map([['a', { f: 'a.f.mp3', m: 'a.m.mp3' }]]) }));
vi.mock('../src/lib/store', async () => {
  const { signal } = await import('@preact/signals');
  return { settings: signal({ rate: 1, voicePref: 'f' }) };
});
vi.mock('../src/lib/offline', () => ({ audioUrl: (f: string) => `/audio/${f}` }));

const { say, stopSpeech } = await import('../src/lib/speech');

describe('say', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    spoken.length = 0;
    players.length = 0;
  });
  afterEach(() => {
    stopSpeech();
    vi.useRealTimers();
  });

  it('does not add the device voice when a recording is stopped by a second tap', async () => {
    void say('Hola', { id: 'a' });
    void say('Hola', { id: 'a' });
    await vi.advanceTimersByTimeAsync(500);
    expect(players).toHaveLength(2);
    expect(spoken).toEqual([]);
  });

  it('resolves a stopped recording so callers waiting on it carry on', async () => {
    const p = say('Hola', { id: 'a' });
    stopSpeech();
    await expect(p).resolves.toBeUndefined();
  });

  it('never speaks a device-voice line late after it was stopped', async () => {
    void say('sin grabación');
    stopSpeech();
    void say('Hola', { id: 'a' });
    await vi.advanceTimersByTimeAsync(500);
    expect(spoken).toEqual([]);
  });

  it('still falls back to the device voice when the recording really fails', async () => {
    void say('Hola', { id: 'a' });
    players[0].fail('NotSupportedError');
    await vi.advanceTimersByTimeAsync(100);
    expect(spoken).toEqual(['Hola']);
  });
});
