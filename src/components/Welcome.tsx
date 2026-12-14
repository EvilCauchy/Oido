import { useState } from 'preact/hooks';
import { Ask, Book, Headphones } from './icons';

const KEY = 'oido-welcome-seen';

/** Whether this phone has already shown the welcome screens. */
export const welcomeSeen = (): boolean => !!localStorage.getItem(KEY);

/** Shows the welcome screens again next time Today opens (from Settings). */
export const resetWelcome = (): void => localStorage.removeItem(KEY);

const STEPS = 3;

/** Three short screens the first time the app opens: the two kinds of practice, grading, Ask and word help. */
export function Welcome({ name, onDone }: { name: string; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const finish = () => {
    localStorage.setItem(KEY, '1');
    onDone();
  };
  const last = step === STEPS - 1;

  return (
    <div class="welcome" role="dialog" aria-modal="true" aria-label="Welcome to Oído">
      <div class="panot" aria-hidden="true" />
      <div class="welcome-inner">
        <div class="welcome-top">
          <span class="welcome-dots" aria-label={`Step ${step + 1} of ${STEPS}`}>
            {Array.from({ length: STEPS }, (_, i) => (
              <span class={i === step ? 'on' : undefined} />
            ))}
          </span>
          {!last && (
            <button class="link" onClick={finish}>
              Skip
            </button>
          )}
        </div>

        <div class="welcome-body" key={step}>
          {step === 0 && (
            <>
              <p class="today-date">{name ? `Hola, ${name}` : 'Hola'}</p>
              <h1>Welcome to Oído</h1>
              <p class="welcome-lead">
                Oído helps you understand and speak the Spanish you need at work in Barcelona. A few minutes every day
                is enough.
              </p>
              <div class="welcome-rows">
                <div class="welcome-row">
                  <span class="welcome-icon">
                    <Headphones />
                  </span>
                  <span>
                    <b>Listen</b>
                    <span class="sub">Hear a line, guess what it means, then check.</span>
                  </span>
                </div>
                <div class="welcome-row">
                  <span class="welcome-icon">
                    <Book />
                  </span>
                  <span>
                    <b>Read</b>
                    <span class="sub">Read a line, answer in your head, then check.</span>
                  </span>
                </div>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <h1>You check your own answers</h1>
              <p class="welcome-lead">
                There's no typing. Answer in your head, or say it out loud. Then tap <b>Show answer</b> and choose how
                well you knew it.
              </p>
              <div class="grades welcome-demo" aria-hidden="true">
                <span class="grade again">
                  Missed<small>soon</small>
                </span>
                <span class="grade hard">
                  Hard<small>tomorrow</small>
                </span>
                <span class="grade good">
                  Got it<small>in 3 days</small>
                </span>
                <span class="grade easy">
                  Easy<small>in a week</small>
                </span>
              </div>
              <p class="welcome-note">
                Be honest with yourself: cards you miss come back sooner, and cards you know well come back later.
              </p>
            </>
          )}

          {step === 2 && (
            <>
              <h1>Questions are welcome</h1>
              <div class="welcome-rows">
                <div class="welcome-row">
                  <span class="welcome-fab" aria-hidden="true">
                    <Ask />
                    Ask
                  </span>
                  <span class="sub">
                    Tap Ask on any card to send a question about it. The answer shows up in Notes.
                  </span>
                </div>
                <div class="welcome-row">
                  <span class="welcome-word" lang="es" aria-hidden="true">
                    una <span class="tapped">caña</span>
                  </span>
                  <span class="sub">On Read cards, tap any word to see what it means.</span>
                </div>
              </div>
              <p class="welcome-note">
                Heard something at work you didn't understand? Write it down on Today, and go over it in your next
                lesson.
              </p>
            </>
          )}
        </div>

        <div class="welcome-actions">
          {step > 0 && (
            <button class="btn quiet" onClick={() => setStep(step - 1)}>
              Back
            </button>
          )}
          <button class="btn" onClick={() => (last ? finish() : setStep(step + 1))}>
            {last ? 'Start' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}
