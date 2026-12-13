import { audioById } from './content';

export const AUDIO_CACHE = 'oido-audio';

export const audioUrl = (file: string) => new URL(`${import.meta.env.BASE_URL}audio/${file}`, location.href).href;

let running = false;

/**
 * Downloads every recorded line that isn't cached yet into the same cache the
 * service worker serves audio from, so all of it plays offline. Runs a few files
 * at a time in the background; anything missed is picked up on the next start.
 */
export async function cacheAudio(): Promise<void> {
  if (running || typeof caches === 'undefined' || !navigator.onLine) return;
  running = true;
  try {
    const cache = await caches.open(AUDIO_CACHE);
    const files = [...audioById.values()].flatMap((r) => [r.f, r.m, r.any]).filter((f): f is string => !!f);
    const missing: string[] = [];
    for (const f of files) if (!(await cache.match(audioUrl(f)))) missing.push(f);
    let i = 0;
    const worker = async () => {
      while (i < missing.length && navigator.onLine) {
        const url = audioUrl(missing[i++]);
        try {
          const res = await fetch(url, { cache: 'no-cache' });
          if (res.ok && res.status === 200) await cache.put(url, res);
        } catch {
          /* offline or a bad file: try again next time */
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  } finally {
    running = false;
  }
}
