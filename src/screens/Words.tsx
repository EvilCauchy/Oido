import { useState } from 'preact/hooks';
import { isPackOn, packById, plain } from '../lib/content';
import { go } from '../lib/router';
import { say } from '../lib/speech';
import { settings } from '../lib/store';
import type { Item } from '../lib/types';
import {
  fold,
  headword,
  letterOf,
  lookup,
  search,
  splitWords,
  wordChips,
  wordIndex,
  wordStart,
  words,
  wordsInUse,
  type WordEntry,
} from '../lib/words';
import { Back, Next, Speaker } from '../components/icons';
import { backLabel, PacksSwitch } from './Verbs';

const cardCount = (n: number) => (n === 1 ? '1 card' : `${n} cards`);

/** A verb with a table opens its verb page; any other word opens its word page. */
function hrefFor(e: WordEntry, back: string): string {
  const q = new URLSearchParams({ back });
  const page = e.lemma.pos === 'verb' && words.verbs[e.base] ? 'verbs' : 'words';
  return `#/${page}/${encodeURIComponent(e.base)}?${q}`;
}

function WordRow({ e, back }: { e: WordEntry; back: string }) {
  const h = headword(e);
  return (
    <li>
      <a class="list-row vrow" href={hrefFor(e, back)}>
        <span class="grow">
          <span lang="es">
            {h.art && <span class="art">{h.art} </span>}
            <b>{h.word}</b>
          </span>
          <span class="sub">{e.lemma.en}</span>
        </span>
        <span class="count">{cardCount(e.items.length)}</span>
        <Next />
      </a>
    </li>
  );
}

/** The Words list: every word in the switched-on packs, A to Z, with a search box. */
export function WordList({ query }: { query?: URLSearchParams }) {
  const [q, setQ] = useState(query?.get('q') ?? '');
  const list = wordsInUse(settings.value);
  const onInput = (v: string) => {
    setQ(v);
    // Kept in the address so Back from a word comes back to the same search, without a history step per letter.
    history.replaceState(null, '', v ? `#/words?q=${encodeURIComponent(v)}` : '#/words');
  };
  const back = q ? `words?q=${q}` : 'words';
  return (
    <main class="page">
      <h1>Packs</h1>
      <PacksSwitch on="words" />
      <p class="muted" style={{ marginTop: '12px' }}>
        Every word in the packs that are switched on: <b>{list.length} words</b>. Words from packs that are off are not
        listed.
      </p>
      <input
        type="search"
        class="input word-search"
        placeholder="Search in Spanish or English"
        aria-label="Search words and cards"
        autocomplete="off"
        autocapitalize="off"
        spellcheck={false}
        value={q}
        onInput={(ev) => onInput((ev.currentTarget as HTMLInputElement).value)}
      />
      {q.trim() ? <Results q={q} back={back} /> : <AtoZ list={list} />}
    </main>
  );
}

function AtoZ({ list }: { list: WordEntry[] }) {
  const groups = new Map<string, WordEntry[]>();
  for (const e of list) {
    const l = letterOf(e.base);
    groups.set(l, [...(groups.get(l) ?? []), e]);
  }
  return (
    <>
      <nav class="letters" aria-label="Jump to a letter">
        {[...groups.keys()].map((l) => (
          <button onClick={() => document.getElementById(`letter-${l}`)?.scrollIntoView({ block: 'start' })}>
            {l}
          </button>
        ))}
      </nav>
      {[...groups].map(([l, es]) => (
        <section class="vgroup" id={`letter-${l}`}>
          <h2>{l}</h2>
          <ul class="list">
            {es.map((e) => (
              <WordRow e={e} back="words" />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Results({ q, back }: { q: string; back: string }) {
  const r = search(q, settings.value);
  const fq = fold(q.trim());
  const off = [
    r.offWords > 0 && (r.offWords === 1 ? '1 word' : `${r.offWords} words`),
    r.offItems > 0 && cardCount(r.offItems),
  ].filter(Boolean);
  return (
    <>
      {r.words.length === 0 && r.items.length === 0 && (
        <p style={{ marginTop: '18px' }}>Nothing found in the packs that are switched on.</p>
      )}
      {r.words.length > 0 && (
        <section class="vgroup">
          <h2>Words</h2>
          <ul class="list">
            {r.words.slice(0, 40).map((e) => (
              <WordRow e={e} back={back} />
            ))}
          </ul>
        </section>
      )}
      {r.items.length > 0 && (
        <section class="vgroup in-cards">
          <h2>Cards</h2>
          <ul class="list">
            {r.items.slice(0, 40).map((item) => (
              <MatchLine item={item} q={fq} />
            ))}
          </ul>
          {r.items.length > 40 && <p class="small muted">And {r.items.length - 40} more. Type more letters.</p>}
        </section>
      )}
      {off.length > 0 && (
        <p class="small muted" style={{ marginTop: '14px' }}>
          Also in packs that are switched off: {off.join(', ')}.
        </p>
      )}
    </>
  );
}

/** Marks where the search starts a word, in the Spanish or (if not there) the English. */
function markIn(text: string, q: string) {
  const i = wordStart(fold(text), q);
  if (i < 0) return null;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

function packLine(item: Item, text: string) {
  return `${text} · ${packById(item.pack)?.title ?? ''}`;
}

function MatchLine({ item, q }: { item: Item; q: string }) {
  const es = plain(item.es);
  const inEs = markIn(es, q);
  return (
    <li>
      <button class="list-row" onClick={() => void say(item.say ?? es, { id: item.id })}>
        <span class="grow">
          <span class="es-line" lang="es">
            {inEs ?? es}
          </span>
          <span class="sub">
            {inEs ? (
              packLine(item, item.en)
            ) : (
              <>
                {markIn(item.en, q)} · {packById(item.pack)?.title}
              </>
            )}
          </span>
        </span>
      </button>
    </li>
  );
}

/** A card with every form of the word picked out. Tap to hear it. */
function BaseLine({ item, base }: { item: Item; base: string }) {
  const seen = new Map<string, number>();
  const pieces = splitWords(plain(item.es)).map((p) => {
    if (!p.word) return p.text;
    const k = p.text.toLowerCase();
    const nth = (seen.get(k) ?? 0) + 1;
    seen.set(k, nth);
    return lookup(item.id, p.text, nth)?.base === base ? <mark>{p.text}</mark> : p.text;
  });
  return (
    <li>
      <button class="list-row" onClick={() => void say(item.say ?? plain(item.es), { id: item.id })}>
        <span class="grow">
          <span class="es-line" lang="es">
            {pieces}
          </span>
          <span class="sub">{packLine(item, item.en)}</span>
        </span>
      </button>
    </li>
  );
}

/** What the word means and every card that uses it. On the word page, and in a card (Back to the card). */
export function WordBody({ base, onVerb }: { base: string; onVerb: (base: string) => void }) {
  const e = wordIndex().get(base);
  if (!e) return <p style={{ marginTop: '16px' }}>There's no note for that word yet.</p>;
  const h = headword(e);
  const on = e.items.filter((it) => isPackOn(it.pack, settings.value));
  const list = on.length > 0 ? on : e.items;
  const others = [...e.forms].filter((f) => f !== base);
  return (
    <>
      <div class="verb-head">
        <h1 lang="es">
          {h.art && <span class="art">{h.art} </span>}
          {h.word}
        </h1>
        <button class="icon-btn speak-inline" aria-label="Say the word" onClick={() => void say(base)}>
          <Speaker />
        </button>
      </div>
      <div class="tags" style={{ marginTop: '6px' }}>
        {wordChips(e.lemma).map((c) => (
          <span class={`chip${c.cls ? ' ' + c.cls : ''}`}>{c.text}</span>
        ))}
      </div>
      <p class="word-mean">{e.lemma.en}</p>
      {e.lemma.note && <p class="muted">{e.lemma.note}</p>}
      {others.length > 0 && (
        <p class="small muted" style={{ marginTop: '8px' }}>
          Also in your cards as{' '}
          {others.map((f, i) => (
            <>
              {i > 0 && ', '}
              <b lang="es">{f}</b>
            </>
          ))}
          .
        </p>
      )}
      {e.lemma.pos === 'verb' && words.verbs[base] && (
        <button class="btn quiet small go" style={{ marginTop: '12px' }} onClick={() => onVerb(base)}>
          <span>
            All forms of <b lang="es">{base}</b>
          </span>
          <Next />
        </button>
      )}
      <section class="section in-cards">
        <h2>In your cards</h2>
        {on.length === 0 && <p class="small muted">These cards are in packs that are switched off.</p>}
        <ul class="list">
          {list.map((item) => (
            <BaseLine item={item} base={base} />
          ))}
        </ul>
        {on.length > 0 && on.length < e.items.length && (
          <p class="small muted" style={{ marginTop: '8px' }}>
            {cardCount(e.items.length - on.length)} more in packs that are switched off.
          </p>
        )}
        <p class="small muted" style={{ marginTop: '8px' }}>
          Tap a card to hear it.
        </p>
      </section>
    </>
  );
}

/** One word's page: #/words/<base>, from the Words list or from a word tapped in a pack (?back=packs/<id>). */
export function WordScreen({ base, query }: { base: string; query?: URLSearchParams }) {
  const backTo = query?.get('back') ?? 'words';
  return (
    <main class="page">
      <button
        class="link"
        onClick={() => go(backTo)}
        style={{ display: 'inline-flex', gap: '4px', alignItems: 'center' }}
      >
        <Back width={18} height={18} />
        {backLabel(backTo)}
      </button>
      <WordBody
        base={base}
        onVerb={(b) => go(`verbs/${encodeURIComponent(b)}?${new URLSearchParams({ back: `words/${base}` })}`)}
      />
    </main>
  );
}
