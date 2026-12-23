import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { allItems, isHeard, items, optionalPacks, packById, packOrder, parts, plain } from '../lib/content';
import { go } from '../lib/router';
import { buildQueue, newCountToday, pickVariant, requeueAt, type QueueEntry, type Variant } from '../lib/session';
import { applyCheck, applyGrade, cardKey, isNew, markMastered, previewDue, Rating, type Grade } from '../lib/srs';
import { hasBothVoices, nextGender, otherGender, say, stopSpeech, unlockSpeech, type Gender } from '../lib/speech';
import { addEvent, cards, events, profile, putCards, settings } from '../lib/store';
import { syncNow } from '../lib/sync';
import { shortInterval, uuid } from '../lib/time';
import type { Item, Skill } from '../lib/types';
import { Back, Speaker } from '../components/icons';
import { BackButton } from '../components/BackButton';
import { AskButton } from '../components/Ask';
import { WhoChip } from '../components/Who';
import { rememberWordHelpUsed, TapHint, TappableSpanish, WordPopup, type Tapped } from '../components/WordHelp';
import { VerbView, type FromWord } from '../components/VerbTable';
import { WordBody } from './Words';
import { lookup, tableTarget, type Person, type Tense } from '../lib/words';

const GRADES: { g: Grade; label: string; cls: string }[] = [
  { g: Rating.Again, label: 'Missed', cls: 'again' },
  { g: Rating.Hard, label: 'Hard', cls: 'hard' },
  { g: Rating.Good, label: 'Got it', cls: 'good' },
  { g: Rating.Easy, label: 'Easy', cls: 'easy' },
];

function Spanish({ es, gap = false }: { es: string; gap?: boolean }) {
  return (
    <p class="es" lang="es">
      {parts(es).map((p) =>
        p.key ? gap ? <span class="gap" aria-label="blank" /> : <span class="key">{p.text}</span> : p.text,
      )}
    </p>
  );
}

function SpeakInline({ item, gender, onSwitch }: { item: Item; gender: Gender; onSwitch: () => void }) {
  return (
    <>
      <button
        class="icon-btn speak-inline"
        aria-label="Play the Spanish"
        onClick={() => void say(item.say ?? plain(item.es), { id: item.id, gender })}
      >
        <Speaker />
      </button>
      <VoiceSwitch id={item.id} gender={gender} onSwitch={onSwitch} />
    </>
  );
}

/** Replays the line in the other recorded voice. Shown only when both voices exist. */
function VoiceSwitch({ id, gender, onSwitch }: { id: string; gender: Gender; onSwitch: () => void }) {
  if (!hasBothVoices(id)) return null;
  return (
    <button class="btn quiet small voice-switch" onClick={onSwitch}>
      {gender === 'f' ? 'Male voice' : 'Female voice'}
    </button>
  );
}

interface Props {
  skill: Skill;
  packId?: string;
}

export function Study({ skill, packId }: Props) {
  const session = useRef(uuid());
  const appearances = useRef(new Map<string, number>());
  const [extraNew, setExtraNew] = useState(0);
  const makeQueue = (extra: number) =>
    buildQueue({
      skill,
      items: allItems,
      cards: cards.value,
      settings: settings.value,
      now: new Date(),
      newDoneToday: newCountToday(events.value, skill),
      extraNew: extra,
      packId,
      packOrder,
      optionalPacks,
    });
  const [queue, setQueue] = useState<QueueEntry[]>(() => makeQueue(0));
  const [pos, setPos] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const shownAt = useRef(Date.now());
  const revealMs = useRef(0);
  const [tally, setTally] = useState({ done: 0, pass: 0, fresh: 0, mastered: 0 });
  // Word help (Read cards): the word she tapped, and the verb table she opened from it.
  const [tapped, setTapped] = useState<Tapped | null>(null);
  const [verb, setVerb] = useState<{ base: string; tense?: Tense; person?: Person; from: FromWord } | null>(null);
  const [wordPage, setWordPage] = useState<string | null>(null);

  const entry = queue[pos] as QueueEntry | undefined;
  const item = entry ? items[entry.itemId] : undefined;
  const rec = entry ? cards.value.get(cardKey(entry.itemId, skill)) : undefined;
  // Fix the presentation when the card appears, so grading can't change it mid-card.
  const variant: Variant | undefined = useMemo(
    () => (item && entry ? pickVariant(item, skill, rec, entry.kind) : undefined),
    [pos, queue],
  );

  // Each card gets a voice (following the setting); "Male/Female voice" switches it for this card.
  const cardGender = useMemo(() => nextGender(), [pos, queue]);
  const [switched, setSwitched] = useState(false);
  const gender = switched ? otherGender(cardGender) : cardGender;

  const play = async (slow = false, g = gender) => {
    if (!item) return;
    setSpeaking(true);
    await say(item.say ?? plain(item.es), { id: item.id, slow, gender: g });
    setSpeaking(false);
  };

  const switchVoice = () => {
    setSwitched(!switched);
    void play(false, otherGender(gender));
  };

  // Read cards whose Spanish is on screen from the start: play it now if the setting is on.
  const autoRead = skill === 'read' && settings.value.autoPlayRead && !item?.ca;

  useEffect(() => {
    shownAt.current = Date.now();
    if (skill === 'listen' && item && !revealed) void play();
    if (autoRead && item && (variant === 'intro' || variant === 'es-en')) void play();
    return () => stopSpeech();
  }, [pos, queue.length === 0]);

  useEffect(() => {
    if (entry) return;
    void syncNow();
  }, [entry]);

  const reveal = () => {
    revealMs.current = Date.now() - shownAt.current;
    setRevealed(true);
    // The other Read cards show the Spanish with the answer.
    if (autoRead && (variant === 'en-es' || variant === 'cloze')) void play();
  };

  const advance = (q: QueueEntry[]) => {
    stopSpeech();
    setQueue(q);
    setPos((p) => p + 1);
    setRevealed(false);
    setSwitched(false);
    setTapped(null);
    setVerb(null);
    setWordPage(null);
  };

  const grade = async (g: Grade) => {
    if (!entry || !item) return;
    const now = new Date();
    const prev = cards.value.get(cardKey(item.id, skill));
    const wasNew = isNew(prev);
    const next = entry.kind === 'check' && prev ? applyCheck(prev, g, now) : applyGrade(prev, item.id, skill, g, now);
    const ms = revealed ? revealMs.current : Date.now() - shownAt.current;
    await putCards([next]);
    await addEvent('review', {
      itemId: item.id,
      skill,
      data: { rating: g, wasNew, variant, kind: entry.kind, ms, session: session.current },
    });
    setTally((t) => ({
      ...t,
      done: t.done + 1,
      pass: t.pass + (g > Rating.Again && !wasNew ? 1 : 0),
      fresh: t.fresh + (wasNew ? 1 : 0),
    }));

    let q = queue;
    const seen = (appearances.current.get(item.id) ?? 0) + 1;
    appearances.current.set(item.id, seen);
    if (next.fsrs && !next.mastered && seen < 4) {
      const at = requeueAt(next.fsrs.due, now, queue.length - pos - 1);
      if (at !== null) {
        q = [...queue];
        q.splice(pos + 1 + at, 0, { itemId: item.id, skill, kind: 'review' });
      }
    }
    advance(q);
  };

  const markKnown = async () => {
    if (!item) return;
    const now = new Date();
    const prev = cards.value.get(cardKey(item.id, 'read'));
    await putCards([markMastered(prev, item.id, 'read', now)]);
    await addEvent('mastered', { itemId: item.id, skill: 'read', data: { variant, session: session.current } });
    setTally((t) => ({ ...t, mastered: t.mastered + 1 }));
    advance(queue);
  };

  // Keyboard: space shows the answer, 1–4 grade. Handy on a laptop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!entry || tapped || verb) return;
      // Typing a question in the Ask sheet must not grade the card.
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return;
      if ((e.key === ' ' || e.key === 'Enter') && !revealed && variant !== 'intro') {
        e.preventDefault();
        reveal();
      } else if ((revealed || variant === 'intro') && ['1', '2', '3', '4'].includes(e.key)) {
        const g = Number(e.key) as Grade;
        if (variant === 'intro' && g !== Rating.Good) return;
        void grade(g);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const total = queue.length;
  // The self-check explanation shows until she has graded this many cards.
  const showHowTo = useMemo(() => events.value.filter((e) => e.kind === 'review').length < 40, [pos]);
  const title = packId ? packById(packId)?.title : undefined;

  if (!entry || !item || !variant) {
    const name = profile.value?.displayName;
    const empty = tally.done === 0 && tally.mastered === 0;
    const reviewed = tally.done - tally.fresh;
    return (
      <main class="page focus">
        <div class="done-panel">
          <h1>{empty ? "You're all caught up" : `¡Muy bien${name ? `, ${name}` : ''}!`}</h1>
          {empty ? (
            <p class="muted" style={{ marginTop: '12px' }}>
              {title ? `Nothing to review in ${title} right now.` : 'Nothing to review right now.'} Want to learn a few
              new ones?
            </p>
          ) : (
            <div class="done-stats">
              <div class="tile">
                <b>{tally.done}</b>
                <span>cards</span>
              </div>
              <div class="tile">
                <b>{reviewed ? `${Math.round((tally.pass / reviewed) * 100)}%` : 'n/a'}</b>
                <span>remembered</span>
              </div>
              <div class="tile">
                <b>{tally.fresh}</b>
                <span>new</span>
              </div>
            </div>
          )}
          <div class="stack" style={{ marginTop: '24px' }}>
            <button
              class="btn block"
              onClick={() => {
                if (skill === 'listen') unlockSpeech();
                const extra = extraNew + 5;
                setExtraNew(extra);
                setQueue(makeQueue(extra));
                setPos(0);
                setRevealed(false);
              }}
            >
              Learn 5 more new
            </button>
            <button class="btn quiet block" onClick={() => go(packId ? `packs/${packId}` : '')}>
              {packId ? 'Back to the pack' : 'Back to today'}
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (wordPage) {
    return (
      <main class="page focus">
        <div class="study-top">
          <button class="back-btn" onClick={() => setWordPage(null)}>
            <Back />
            Back to the card
          </button>
        </div>
        <WordBody
          base={wordPage}
          onVerb={(base) => {
            setWordPage(null);
            setVerb({ base, from: { word: base } });
            scrollTo(0, 0);
          }}
        />
      </main>
    );
  }

  if (verb) {
    const target = tableTarget(verb.tense, verb.person);
    return (
      <main class="page focus">
        <div class="study-top">
          <button class="back-btn" onClick={() => setVerb(null)}>
            <Back />
            Back to the card
          </button>
        </div>
        <VerbView base={verb.base} tense={target.tense} person={target.person} from={verb.from} />
      </main>
    );
  }

  const isCheck = entry.kind === 'check';
  const isFresh = isNew(rec) && entry.kind !== 'check';
  const previews = previewDue(rec, new Date());
  const showAnswer = revealed || variant === 'intro';

  // On Read cards every word can be tapped whenever the whole Spanish line is on screen.
  const canTap = skill === 'read' && variant !== 'ca' && (showAnswer || variant === 'es-en');
  const spanishLine = () =>
    canTap ? (
      <>
        <TappableSpanish
          itemId={item.id}
          es={item.es}
          tapped={tapped}
          onTap={(t) => {
            rememberWordHelpUsed();
            setTapped(t);
          }}
        />
      </>
    ) : (
      <Spanish es={item.es} />
    );

  return (
    <main class="page focus">
      <div class="study-top">
        <BackButton to={packId ? `packs/${packId}` : ''} />
        <div class="bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={pos}>
          <span style={{ width: `${(pos / total) * 100}%` }} />
        </div>
        <span class="study-count">
          {pos + 1} / {total}
        </span>
      </div>

      <AskButton
        key={item.id}
        about={`card:${item.id}`}
        text={item.ca ?? plain(item.es)}
        hideText={variant === 'listen' && !revealed}
        // Above the grade buttons, their caption and (on Read cards) the "I know this well" link.
        bottom={revealed && !isCheck ? (skill === 'read' ? 200 : 160) : 150}
      />

      <div class={`card${isHeard(item.speaker) ? ' heard' : ''}`} key={pos}>
        <div class="chips">
          <WhoChip speaker={item.speaker} />
          {isFresh && <span class="chip new">New</span>}
          {isCheck && <span class="chip check">Spot check</span>}
        </div>

        {/* Prompt */}
        {variant === 'listen' && (
          <div class="listen-stage">
            <button class={`play${speaking ? ' speaking' : ''}`} aria-label="Play again" onClick={() => void play()}>
              <Speaker />
            </button>
            <div class="listen-tools">
              <button class="btn quiet small" onClick={() => void play(true)}>
                Slower
              </button>
              <VoiceSwitch id={item.id} gender={gender} onSwitch={switchVoice} />
            </div>
            {!revealed && <p class="ask">What did you hear? Make a guess, then check.</p>}
          </div>
        )}

        {variant === 'intro' && (
          <div class="prompt">
            {spanishLine()}
            <SpeakInline item={item} gender={gender} onSwitch={switchVoice} />
            {canTap && <TapHint />}
          </div>
        )}

        {variant === 'es-en' && (
          <div class="prompt">
            {spanishLine()}
            <SpeakInline item={item} gender={gender} onSwitch={switchVoice} />
            {canTap && <TapHint />}
            {!revealed && <p class="ask">What does it mean?</p>}
          </div>
        )}

        {variant === 'en-es' && (
          <div class="prompt">
            <p class="prompt-en">{item.en}</p>
            {!revealed && <p class="ask">How do you say it in Spanish?</p>}
          </div>
        )}

        {variant === 'cloze' && (
          <div class="prompt">
            <Spanish es={item.es} gap />
            <p class="ask">{item.en}</p>
            {!revealed && <p class="ask">Which word goes in the gap?</p>}
          </div>
        )}

        {variant === 'ca' && (
          <div class="prompt">
            <p class="ca-word" lang="ca">
              {item.ca}
            </p>
            {!revealed && <p class="ask">This one's Catalan. What does it mean?</p>}
          </div>
        )}

        {/* How self-checking works, for her first few dozen cards */}
        {!revealed && variant !== 'intro' && showHowTo && (
          <p class="how-to">
            No typing needed: answer in your head (or out loud), then tap <b>Show answer</b> and choose how well you
            knew it.
          </p>
        )}

        {/* Answer */}
        {showAnswer && (
          <div class="answer">
            {(variant === 'listen' || variant === 'en-es' || variant === 'cloze') && (
              <div>
                {spanishLine()}
                {variant !== 'listen' && <SpeakInline item={item} gender={gender} onSwitch={switchVoice} />}
                {canTap && <TapHint />}
              </div>
            )}
            {variant === 'ca' && (
              <p class="es" lang="es" style={{ fontSize: '24px' }}>
                {item.es}
              </p>
            )}
            {variant !== 'en-es' && variant !== 'cloze' && <p class="en">{item.en}</p>}
            {item.note && <p class="note">{item.note}</p>}
          </div>
        )}

        {/* Actions */}
        <div class="actions">
          {variant === 'intro' ? (
            <div class="stack">
              <button class="btn block" onClick={() => void grade(Rating.Good)}>
                Got it, practise it
              </button>
              <button class="btn quiet block" onClick={() => void markKnown()}>
                I already know this
              </button>
            </div>
          ) : !revealed ? (
            <button class="btn block" style={{ minHeight: '56px' }} onClick={reveal}>
              Show answer
            </button>
          ) : isCheck ? (
            <div class="grades" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <button class="grade again" onClick={() => void grade(Rating.Again)}>
                Forgot
                <small>back to practice</small>
              </button>
              <button class="grade good" onClick={() => void grade(Rating.Good)}>
                Still know it
                <small>check again later</small>
              </button>
            </div>
          ) : (
            <>
              <div class="grades">
                {GRADES.map(({ g, label, cls }) => (
                  <button class={`grade ${cls}`} onClick={() => void grade(g)}>
                    {label}
                    <small>{shortInterval(new Date(), previews[g])}</small>
                  </button>
                ))}
              </div>
              <p class="grade-help">The time under each button is when this card comes back.</p>
              {skill === 'read' && (
                <button class="link know-link" onClick={() => void markKnown()}>
                  I know this well, stop showing it
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {tapped && (
        <WordPopup
          tapped={tapped}
          onClose={() => setTapped(null)}
          onVerb={(base, tense, person) => {
            const l = lookup(tapped.itemId, tapped.word, tapped.nth);
            setVerb({ base, tense, person, from: { word: tapped.word, parts: l?.form.parts } });
            setTapped(null);
            scrollTo(0, 0);
          }}
          onWord={(base) => {
            setWordPage(base);
            setTapped(null);
            scrollTo(0, 0);
          }}
        />
      )}
    </main>
  );
}
