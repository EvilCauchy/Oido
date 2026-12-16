import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { content } from '../lib/content';
import {
  ASK_TEXT,
  DAY_PARTS,
  DRILL_NAME,
  LEVELS,
  isRight,
  linesOf,
  numberStats,
  pickRound,
  ROUND_SIZE,
  shownAnswer,
  shownTyped,
  type NumberStat,
} from '../lib/numbers';
import { hasBothVoices, nextGender, otherGender, say, stopSpeech, type Gender } from '../lib/speech';
import { addEvent, events } from '../lib/store';
import { syncNow } from '../lib/sync';
import { go, route } from '../lib/router';
import { BackButton } from '../components/BackButton';
import { AskButton } from '../components/Ask';
import { Speaker } from '../components/icons';
import type { DayPart, NumberAsk, NumberDrill, NumberLine } from '../lib/types';

const LEVEL_KEY: Record<NumberDrill, string> = { numbers: 'oido-numbers-level', times: 'oido-times-level' };

const PLACEHOLDER: Record<NumberAsk, string> = {
  table: 'Type the number',
  count: 'Type the number',
  price: 'Type the price',
  time: 'Type the time',
  day: 'Type the number',
  minutes: 'Type the number',
};

interface Answer {
  line: NumberLine;
  typed: string;
  part?: DayPart;
  ok: boolean;
}

/** The sentence with the number part in bold. */
function Sentence({ line }: { line: NumberLine }) {
  const i = line.es.indexOf(line.words);
  if (i < 0) return <>{line.es}</>;
  return (
    <>
      {line.es.slice(0, i)}
      <b class="said-number">{line.words}</b>
      {line.es.slice(i + line.words.length)}
    </>
  );
}

/** Numbers or Times, the two sides of the drill. */
function DrillSwitch({ drill }: { drill: NumberDrill }) {
  return (
    <div class="segmented" role="group" aria-label="Practise" style={{ marginBottom: '12px' }}>
      <button aria-pressed={drill === 'numbers'} onClick={() => go('numbers')}>
        Numbers
      </button>
      <button aria-pressed={drill === 'times'} onClick={() => go('numbers?drill=times')}>
        Times
      </button>
    </div>
  );
}

export function Numbers() {
  const drill: NumberDrill = route.value.query.get('drill') === 'times' ? 'times' : 'numbers';
  const pool = useMemo(() => linesOf(content.numbers, drill), [drill]);
  const [level, setLevel] = useState<number>(() => Number(localStorage.getItem(LEVEL_KEY[drill])) || 1);
  const stats = useMemo<Map<string, NumberStat>>(() => numberStats(events.value), []);
  const [round, setRound] = useState<NumberLine[]>(() => pickRound(pool, level, stats));
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState('');
  const [part, setPart] = useState<DayPart | undefined>(undefined);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [switched, setSwitched] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const plays = useRef({ normal: 0, slow: 0 });
  const startedAt = useRef(Date.now());

  const line = round[index] as NumberLine | undefined;
  const answer = answers.length > index ? answers[index] : null;
  const finished = index >= round.length;

  // Each line gets a voice (following the setting); the switch button swaps it.
  const lineGender = useMemo(() => nextGender(), [line?.id, round]);
  const gender: Gender = switched ? otherGender(lineGender) : lineGender;

  const play = async (slow = false, g = gender) => {
    if (!line) return;
    plays.current[slow ? 'slow' : 'normal']++;
    setSpeaking(true);
    await say(line.es, { id: line.id, slow, gender: g });
    setSpeaking(false);
  };

  useEffect(() => {
    if (!line) return;
    plays.current = { normal: 0, slow: 0 };
    startedAt.current = Date.now();
    setSwitched(false);
    void play();
    input.current?.focus();
    return () => stopSpeech();
  }, [line?.id, round]);

  const newRound = (lv = level, only?: NumberLine[]) => {
    const fresh = numberStats(events.value);
    setRound(only ?? pickRound(pool, lv, fresh));
    setIndex(0);
    setAnswers([]);
    setTyped('');
    setPart(undefined);
  };

  const chooseLevel = (n: number) => {
    localStorage.setItem(LEVEL_KEY[drill], String(n));
    setLevel(n);
    newRound(n);
  };

  const check = async (e?: Event, gaveUp = false) => {
    e?.preventDefault();
    if (!line || answer) return;
    const given = gaveUp ? '' : typed.trim();
    if (!gaveUp && (!given || (line.part && !part))) return;
    const picked = gaveUp || !line.part ? undefined : part;
    const ok = isRight(line, given, picked);
    setAnswers([...answers, { line, typed: given, part: picked, ok }]);
    await addEvent('numbers', {
      itemId: line.id,
      data: {
        ok,
        typed: given,
        ...(picked ? { part: picked } : {}),
        drill,
        level: line.level,
        plays: plays.current.normal,
        slow: plays.current.slow,
        ms: Date.now() - startedAt.current,
      },
    });
  };

  const next = () => {
    setTyped('');
    setPart(undefined);
    setIndex(index + 1);
    if (index + 1 >= round.length) {
      stopSpeech();
      void syncNow();
    }
  };

  const levelPicker = (
    <div class="levels" role="group" aria-label="Difficulty">
      {LEVELS[drill].map((l) => (
        <button aria-pressed={level === l.n} onClick={() => chooseLevel(l.n)}>
          {l.label}
        </button>
      ))}
    </div>
  );

  if (finished || !line) {
    const right = answers.filter((a) => a.ok).length;
    const missed = answers.filter((a) => !a.ok);
    return (
      <main class="page focus">
        <div class="study-top">
          <BackButton to="" />
          <h2 style={{ flex: 1 }}>{DRILL_NAME[drill]}</h2>
        </div>
        <DrillSwitch drill={drill} />
        <p class="score-line" style={{ marginTop: '12px' }}>
          {right === answers.length ? `¡Perfecto! All ${right} right.` : `${right} of ${answers.length} right.`}
        </p>
        {missed.length > 0 && (
          <section class="section">
            <h2>To listen to again</h2>
            <ul class="list">
              {missed.map((a) => (
                <li class="list-row">
                  <button class="icon-btn" aria-label="Hear it" onClick={() => void say(a.line.es, { id: a.line.id })}>
                    <Speaker width={20} height={20} />
                  </button>
                  <span class="grow">
                    <span lang="es">
                      <Sentence line={a.line} />
                    </span>
                    <span class="sub">
                      {shownAnswer(a.line)}
                      {a.typed ? `, you ${a.part ? 'answered' : 'typed'} ${shownTyped(a.typed, a.part)}` : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div class="stack" style={{ marginTop: '20px' }}>
          <button class="btn block" onClick={() => newRound()}>
            Another {ROUND_SIZE}
          </button>
          {missed.length > 0 && (
            <button
              class="btn quiet block"
              onClick={() =>
                newRound(
                  level,
                  missed.map((a) => a.line),
                )
              }
            >
              Only the ones I missed ({missed.length})
            </button>
          )}
          <button class="btn quiet block" onClick={() => go('')}>
            Back to Today
          </button>
        </div>
        <section class="section">
          <h2>Level</h2>
          {levelPicker}
        </section>
      </main>
    );
  }

  return (
    <main class="page focus" style={{ paddingBottom: '96px' }}>
      <AskButton key={line.id} about={`number:${line.id}`} text={line.es} hideText={!answer} bottom={20} />
      <div class="study-top">
        <BackButton to="" />
        <h2 style={{ flex: 1 }}>{DRILL_NAME[drill]}</h2>
        <span class="small muted">
          {index + 1} of {round.length}
        </span>
      </div>

      <DrillSwitch drill={drill} />
      {levelPicker}

      <div class="order-audio">
        <button class={`play${speaking ? ' speaking' : ''}`} aria-label="Hear it again" onClick={() => void play()}>
          <Speaker />
        </button>
        <button class="btn quiet small" onClick={() => void play(true)}>
          Slower
        </button>
        {hasBothVoices(line.id) && (
          <button
            class="btn quiet small"
            onClick={() => {
              setSwitched(!switched);
              void play(false, otherGender(gender));
            }}
          >
            {gender === 'f' ? 'Male voice' : 'Female voice'}
          </button>
        )}
      </div>

      <form class="number-form" onSubmit={(e) => void check(e)}>
        <label class="field">
          <span class="number-ask">{ASK_TEXT[line.ask]}</span>
          <input
            ref={input}
            class={`input number-input${answer ? (answer.ok ? ' ok' : ' bad') : ''}`}
            inputMode="decimal"
            autocomplete="off"
            enterKeyHint="done"
            placeholder={PLACEHOLDER[line.ask]}
            value={typed}
            readOnly={!!answer}
            onInput={(e) => setTyped(e.currentTarget.value)}
          />
        </label>
        {line.ask === 'time' && !answer && !line.part && (
          <p class="small muted">Type the time like 8.30. Morning or evening doesn't matter.</p>
        )}
        {line.part && (
          <>
            <p class="small muted" style={{ marginTop: '6px' }}>
              {answer ? 'Part of the day' : 'Type the time like 8.30, then choose the part of the day.'}
            </p>
            <div class="day-parts" role="group" aria-label="Part of the day">
              {DAY_PARTS.map((p) => (
                <button
                  type="button"
                  aria-pressed={part === p.part}
                  class={answer ? (p.part === line.part ? 'right' : part === p.part ? 'wrong' : '') : ''}
                  disabled={!!answer}
                  onClick={() => setPart(p.part)}
                >
                  <span lang="es">de la {p.part}</span>
                  <span class="sub">{p.en}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {line.ask === 'price' && !answer && <p class="small muted">Euros, with a comma for cents: 12,50.</p>}
        {!answer && (
          <div class="row" style={{ marginTop: '12px' }}>
            <button class="btn" style={{ flex: 1 }} type="submit" disabled={!typed.trim() || (!!line.part && !part)}>
              Check
            </button>
            <button class="btn quiet" type="button" onClick={() => void check(undefined, true)}>
              I don't know
            </button>
          </div>
        )}
      </form>

      {answer && (
        <div class={`number-result ${answer.ok ? 'ok' : 'bad'}`} aria-live="polite">
          <p class="number-verdict">
            {answer.ok
              ? '✓ Right'
              : answer.typed
                ? `✗ You ${answer.part ? 'answered' : 'typed'} ${shownTyped(answer.typed, answer.part)}. It was ${shownAnswer(line)}.`
                : `It was ${shownAnswer(line)}.`}
          </p>
          <p class="es" lang="es" style={{ fontSize: '21px' }}>
            <Sentence line={line} />
          </p>
          <p class="muted">{line.en}</p>
          <div class="row" style={{ marginTop: '16px' }}>
            <button class="btn" style={{ flex: 1 }} onClick={next} autoFocus>
              {index + 1 < round.length ? 'Next' : 'See how it went'}
            </button>
            <button class="btn quiet" onClick={() => void play()}>
              Hear it again
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
