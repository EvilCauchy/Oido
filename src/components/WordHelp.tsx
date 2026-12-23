import { createPortal } from 'preact/compat';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { parts } from '../lib/content';
import { say } from '../lib/speech';
import { describe, headword, lookup, splitWords, wordIndex, type Person, type Tense } from '../lib/words';
import { Next, Speaker } from './icons';

export interface Tapped {
  itemId: string;
  word: string;
  nth: number;
  /** Where the word is on the page. */
  rect: { left: number; right: number; bottom: number; top: number };
}

/** The Spanish line with every word tappable. Keeps the key word underlined. */
export function TappableSpanish({
  itemId,
  es,
  tapped,
  onTap,
  style,
}: {
  itemId: string;
  es: string;
  tapped?: Tapped | null;
  onTap: (t: Tapped) => void;
  style?: Record<string, string>;
}) {
  const seen = new Map<string, number>();
  return (
    <p class="es" lang="es" style={style}>
      {parts(es).map((p) => {
        const pieces = splitWords(p.text).map((w) => {
          if (!w.word) return w.text;
          const k = w.text.toLowerCase();
          const nth = (seen.get(k) ?? 0) + 1;
          seen.set(k, nth);
          const on = tapped?.itemId === itemId && tapped.word === w.text && tapped.nth === nth;
          const open = (el: HTMLElement) => {
            const r = el.getBoundingClientRect();
            onTap({
              itemId,
              word: w.text,
              nth,
              rect: {
                left: r.left + scrollX,
                right: r.right + scrollX,
                top: r.top + scrollY,
                bottom: r.bottom + scrollY,
              },
            });
          };
          // A span, not a button, so the line wraps and the key word's underline stay as they were.
          return (
            <span
              role="button"
              tabIndex={0}
              class={`w${on ? ' tapped' : ''}`}
              onClick={(e) => open(e.currentTarget as HTMLElement)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                open(e.currentTarget as HTMLElement);
              }}
            >
              {w.text}
            </span>
          );
        });
        return p.key ? <span class="key">{pieces}</span> : pieces;
      })}
    </p>
  );
}

const WIDTH = 300;

/** The small box under a tapped word: meaning, gender or verb form, and a way to the verb table or the word's page. */
export function WordPopup({
  tapped,
  onClose,
  onVerb,
  onWord,
}: {
  tapped: Tapped;
  onClose: () => void;
  onVerb: (base: string, tense?: Tense, person?: Person) => void;
  /** Opens the word's page: what it means and every card that uses it. */
  onWord?: (base: string) => void;
}) {
  const found = lookup(tapped.itemId, tapped.word, tapped.nth);
  const view = found ? describe(found) : null;
  const entry = found ? wordIndex().get(found.base) : undefined;
  const [pageWidth, setPageWidth] = useState(document.documentElement.clientWidth);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const onResize = () => setPageWidth(document.documentElement.clientWidth);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [onClose]);

  const width = Math.min(WIDTH, pageWidth - 32);
  const mid = (tapped.rect.left + tapped.rect.right) / 2;
  const left = Math.max(16, Math.min(mid - width / 2, pageWidth - 16 - width));

  // Below the word, unless it would run off the bottom of the screen and there's room above.
  const box = useRef<HTMLDivElement>(null);
  const [above, setAbove] = useState(false);
  useLayoutEffect(() => {
    const h = box.current?.offsetHeight ?? 0;
    const roomBelow = scrollY + innerHeight - tapped.rect.bottom - 14;
    const roomAbove = tapped.rect.top - scrollY - 14;
    setAbove(h > roomBelow && h <= roomAbove);
  }, [tapped]);
  const top = above ? tapped.rect.top - 14 - (box.current?.offsetHeight ?? 0) : tapped.rect.bottom + 14;

  return createPortal(
    <>
      <div class="wpop-backdrop" onClick={onClose} />
      <div
        ref={box}
        class={`wpop${above ? ' above' : ''}`}
        role="dialog"
        aria-label={`About “${tapped.word}”`}
        style={{ left: `${left}px`, top: `${top}px`, width: `${width}px` }}
      >
        <span class="arrow" style={{ left: `${mid - left - 9}px` }} />
        <div class="head">
          <span class="word" lang="es">
            {tapped.word}
          </span>
          <button class="icon-btn speak-inline" aria-label="Say the word" onClick={() => void say(tapped.word)}>
            <Speaker />
          </button>
        </div>
        {view ? (
          <>
            {view.parts && (
              <p class="split" lang="es">
                {view.parts.split('+').map((p, i) => (
                  <>
                    {i > 0 && ' + '}
                    <b>{p.trim()}</b>
                  </>
                ))}
              </p>
            )}
            {view.chips.length > 0 && (
              <div class="tags">
                {view.chips.map((c) => (
                  <span class={`chip${c.cls ? ' ' + c.cls : ''}`}>{c.text}</span>
                ))}
              </div>
            )}
            <p class="mean">{view.meaning}</p>
            {view.lines.map((l) => (
              <p class="here">{l}</p>
            ))}
            {view.note && <p class="here">{view.note}</p>}
            {view.verb && (
              <button
                class="btn quiet small go"
                onClick={() => onVerb(view.verb!.base, view.verb!.tense, view.verb!.person)}
              >
                <span>
                  All forms of <b lang="es">{view.verb.base}</b>
                </span>
                <Next />
              </button>
            )}
            {!view.verb && entry && onWord && (
              <button class="btn quiet small go" onClick={() => onWord(entry.base)}>
                <span>
                  All cards with <b lang="es">{headword(entry).word}</b>
                </span>
                <Next />
              </button>
            )}
          </>
        ) : (
          <p class="here">No note for this word yet. Tap Ask to send a question about it.</p>
        )}
      </div>
    </>,
    document.body,
  );
}

const HINT_KEY = 'oido-word-help-used';

/** Shown under the Spanish until she has tapped a word once. */
export function TapHint() {
  if (localStorage.getItem(HINT_KEY)) return null;
  return <p class="tap-hint">Tap any word to see what it means.</p>;
}

export function rememberWordHelpUsed(): void {
  localStorage.setItem(HINT_KEY, '1');
}
