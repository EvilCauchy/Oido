import { useState } from 'preact/hooks';
import { TEACHER_NAME } from '../config';
import { Ask, Book, Chart, Gear, Headphones, Home, Layers, Note } from './icons';

const KEY = 'oido-welcome-seen';

/** Whether this phone has already shown the welcome screens. */
export const welcomeSeen = (): boolean => !!localStorage.getItem(KEY);

/** Shows the welcome screens again next time Today opens (from Settings). */
export const resetWelcome = (): void => localStorage.removeItem(KEY);

const STEPS = 5;

/** The buttons along the bottom of the screen, as the last welcome screen explains them. */
const TABS = [
  { Icon: Home, name: 'Today', what: 'Your practice for the day.' },
  { Icon: Layers, name: 'Packs', what: 'All the phrases by topic, and every verb with its forms.' },
  { Icon: Note, name: 'Notes', what: 'What you wrote down or asked, the answers, and About me.' },
  { Icon: Chart, name: 'Progress', what: `How you're doing. ${TEACHER_NAME} sees it too.` },
  { Icon: Gear, name: 'Settings', what: 'Voice, speed, how many cards, and these screens again.' },
];

/** Short screens the first time the app opens: practice, grading, Ask and word help, and the bottom menu. */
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
                <span class="grade again">Missed</span>
                <span class="grade hard">Hard</span>
                <span class="grade good">Got it</span>
                <span class="grade easy">Easy</span>
              </div>
              <p class="welcome-note">
                Be honest with yourself: there's no score, and your answer only decides when you see the card again.
              </p>
            </>
          )}

          {step === 2 && (
            <>
              <h1>When cards come back</h1>
              <p class="welcome-lead">The small time under each button is when you'll see that card again.</p>
              <div class="grades welcome-demo" aria-hidden="true">
                <span class="grade again">
                  Missed<small>1 min</small>
                </span>
                <span class="grade hard">
                  Hard<small>6 min</small>
                </span>
                <span class="grade good">
                  Got it<small>2 d</small>
                </span>
                <span class="grade easy">
                  Easy<small>4 d</small>
                </span>
              </div>
              <p class="welcome-key">min = minutes · h = hours · d = days · mo = months</p>
              <p class="welcome-note">
                A card you miss comes back in a minute or two, later in the same session. Each time you know a card, the
                wait gets longer:
              </p>
              <ol class="welcome-gaps" aria-label="Example: today, then 2 days, 1 week, 3 weeks, 2 months">
                {['today', '2 days', '1 week', '3 weeks', '2 months'].map((t) => (
                  <li>
                    <span class="dot" />
                    {t}
                  </li>
                ))}
              </ol>
              <p class="welcome-note">
                So the cards you find hard come back often, and the ones you know stay out of the way.
              </p>
            </>
          )}

          {step === 3 && (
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

          {step === 4 && (
            <>
              <h1>Finding your way</h1>
              <p class="welcome-lead">The menu at the bottom of the screen takes you everywhere:</p>
              <ul class="welcome-tabs">
                {TABS.map(({ Icon, name, what }) => (
                  <li>
                    <Icon />
                    <span>
                      <b>{name}</b>
                      <span class="sub">{what}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p class="welcome-note">You can see these screens again any time in Settings, under Help.</p>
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
