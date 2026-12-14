import { useState } from 'preact/hooks';
import { isPackOn, plain } from '../lib/content';
import { say } from '../lib/speech';
import { settings } from '../lib/store';
import {
  endingOf,
  lookup,
  PERSON_LABEL,
  splitWords,
  tableFor,
  tensesFor,
  TENSE_NAME,
  verbUses,
  words,
  type Person,
  type TableTense,
  type VerbUse,
} from '../lib/words';
import { Speaker } from './icons';

/** The word she tapped on a card, so the table can show how it fits. */
export interface FromWord {
  word: string;
  parts?: string;
}

/** One verb: what it means, its forms in each tense, and the cards that use it. */
export function VerbView({
  base,
  tense,
  person,
  from,
}: {
  base: string;
  tense?: TableTense;
  person?: Person;
  from?: FromWord;
}) {
  const lemma = words.lemmas[base];
  const tenses = tensesFor(base);
  const [shown, setShown] = useState<TableTense>(
    tense && tenses.some((t) => t.id === tense) ? tense : (tenses[0]?.id ?? 'presente'),
  );
  const info = tenses.find((t) => t.id === shown);
  const rows = tableFor(base, shown);
  const mark = shown === tense ? person : undefined;

  return (
    <>
      <div class="verb-head">
        <h1 lang="es">{base}</h1>
        <button class="icon-btn speak-inline" aria-label="Say the verb" onClick={() => void say(base)}>
          <Speaker />
        </button>
      </div>
      {lemma && (
        <p class="muted" style={{ marginTop: '2px' }}>
          {lemma.en}
        </p>
      )}
      <div class="chips" style={{ marginTop: '10px' }}>
        {lemma?.irr && <span class="chip irr">irregular</span>}
        {!lemma?.irr && lemma?.stem && <span class="chip stem">stem change {lemma.stem}</span>}
        <span class="chip">-{endingOf(base)} verb</span>
      </div>
      {lemma?.note && <p class="tense-note">{lemma.note}</p>}

      {tenses.length > 1 && (
        <div class="segmented tenses" role="group" aria-label="Tense" style={{ marginTop: '18px' }}>
          {tenses.map((t) => (
            <button aria-pressed={t.id === shown} onClick={() => setShown(t.id)}>
              {t.name}
            </button>
          ))}
        </div>
      )}
      {info && (
        <p class="tense-note">
          <b>{info.name}:</b> {info.about}
        </p>
      )}

      <table class="conj">
        <tbody>
          {rows.map((r) => {
            const hl = r.person === mark;
            const why = hl && from && from.word.toLowerCase() !== r.form ? whyLine(from) : undefined;
            return (
              <tr class={hl ? 'hl' : undefined}>
                <th scope="row">{PERSON_LABEL[r.person]}</th>
                <td>
                  <button class="form-btn" lang="es" onClick={() => void say(r.form)}>
                    {r.endingAt !== undefined ? (
                      <>
                        {r.form.slice(0, r.endingAt)}
                        <span class="end">{r.form.slice(r.endingAt)}</span>
                      </>
                    ) : (
                      r.form
                    )}
                  </button>
                  {why && <span class="why">{why}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {shown !== 'ir-a' && rows.some((r) => r.endingAt !== undefined) && (
        <p class="small muted" style={{ marginTop: '8px' }}>
          The coloured part is the ending. Other regular -{endingOf(base)} verbs use the same endings.
        </p>
      )}
      <p class="small muted" style={{ marginTop: '8px' }}>
        Tap a form to hear it.
      </p>

      <InCards base={base} />
    </>
  );
}

function whyLine(from: FromWord): string {
  return from.parts ? `${from.word} = ${from.parts}` : `In the card: ${from.word}`;
}

/** Cards in the switched-on packs that use this verb, with the verb picked out. */
function InCards({ base }: { base: string }) {
  const all = verbUses().get(base) ?? [];
  const on = all.filter((u) => isPackOn(u.item.pack, settings.value));
  const list = on.length > 0 ? on : all;
  if (list.length === 0) return null;
  return (
    <section class="section in-cards">
      <h2>In your cards</h2>
      <ul class="list">
        {list.map((u) => (
          <UseRow use={u} base={base} />
        ))}
      </ul>
    </section>
  );
}

function UseRow({ use, base }: { use: VerbUse; base: string }) {
  const { item } = use;
  const seen = new Map<string, number>();
  let how = '';
  const pieces = splitWords(plain(item.es)).map((p) => {
    if (!p.word) return p.text;
    const k = p.text.toLowerCase();
    const nth = (seen.get(k) ?? 0) + 1;
    seen.set(k, nth);
    const l = lookup(item.id, p.text, nth);
    if (l?.base !== base || l.pos !== 'verb') return p.text;
    if (!how && l.form.tense) {
      how = TENSE_NAME[l.form.tense] + (l.form.person ? `, ${PERSON_LABEL[l.form.person]}` : '');
    }
    return <mark>{p.text}</mark>;
  });
  return (
    <li>
      <button class="list-row" onClick={() => void say(item.say ?? plain(item.es), { id: item.id })}>
        <span class="grow">
          <span class="es-line" lang="es">
            {pieces}
          </span>
          <span class="sub">
            {item.en}
            {how && ` · ${how}`}
          </span>
        </span>
      </button>
    </li>
  );
}
