import { useState } from 'preact/hooks';
import { addCapture } from '../lib/store';
import { syncNow } from '../lib/sync';
import { Ask as AskIcon } from './icons';

const STARTERS = ['What does this word mean?', 'How do I say it?', 'When do I use it?'];

interface Props {
  /** What the question is about: "card:<item id>" or "order:<order id>". */
  about: string;
  /** The Spanish, shown so she can see what the question is attached to. */
  text: string;
  /** Hide the Spanish, e.g. on a listening card before the answer is shown. */
  hideText?: boolean;
  /** Distance from the bottom of the screen, to sit above the answer buttons. */
  bottom?: number;
}

/** A floating "Ask" button that opens a sheet for a free question about what's on screen. */
export function AskButton({ about, text, hideText = false, bottom = 150 }: Props) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [sent, setSent] = useState(false);

  const close = () => {
    setOpen(false);
    setSent(false);
  };

  const send = async (e: Event) => {
    e.preventDefault();
    if (!question.trim()) return;
    await addCapture({ kind: 'request', text: question, context: about });
    setQuestion('');
    setSent(true);
    void syncNow();
  };

  const isOrder = about.startsWith('order:');

  return (
    <>
      <button
        class="ask-fab"
        style={{ bottom: `calc(var(--safe-b) + ${bottom}px)` }}
        onClick={() => setOpen(true)}
        aria-label="Ask a question about this"
      >
        <AskIcon />
        Ask
      </button>
      {open && (
        <div class="sheet-backdrop" onClick={close}>
          <div class="sheet" role="dialog" aria-label="Ask a question" onClick={(e) => e.stopPropagation()}>
            <form class="stack" onSubmit={send}>
              <div class="row">
                <h2 style={{ flex: 1 }}>Ask a question</h2>
                <button type="button" class="btn quiet small" onClick={close}>
                  {sent ? 'Close' : 'Cancel'}
                </button>
              </div>
              <div class="ask-about">
                <span class="small muted">{isOrder ? 'About this order' : 'About this card'}</span>
                {hideText ? <b>The line you're listening to</b> : <b lang="es">{text}</b>}
              </div>
              {sent ? (
                <p class="notice">Sent! The answer will show up in Notes.</p>
              ) : (
                <>
                  <div class="row" style={{ flexWrap: 'wrap', gap: '8px' }}>
                    {STARTERS.map((s) => (
                      <button
                        type="button"
                        class="btn quiet small"
                        onClick={() => setQuestion(question.trim() ? `${question.trim()} ${s}` : s)}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  <label class="field">
                    <span>Your question (English, Japanese or Spanish)</span>
                    <textarea class="input" value={question} onInput={(e) => setQuestion(e.currentTarget.value)} />
                  </label>
                  <button class="btn block" type="submit" disabled={!question.trim()}>
                    Send
                  </button>
                  <p class="small muted">The answer shows up in Notes.</p>
                </>
              )}
            </form>
          </div>
        </div>
      )}
    </>
  );
}
