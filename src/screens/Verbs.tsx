import { go } from '../lib/router';
import { settings } from '../lib/store';
import { endingOf, tableTarget, verbsInUse, words, type Ending, type Person, type Tense } from '../lib/words';
import { Back, Next } from '../components/icons';
import { VerbView } from '../components/VerbTable';

/** Switches the Packs tab between the pack list, the verb list and the word list. */
export function PacksSwitch({ on }: { on: 'packs' | 'verbs' | 'words' }) {
  return (
    <div class="segmented" role="group" aria-label="Show" style={{ marginTop: '14px' }}>
      <button aria-pressed={on === 'packs'} onClick={() => go('packs')}>
        Packs
      </button>
      <button aria-pressed={on === 'verbs'} onClick={() => go('verbs')}>
        Verbs
      </button>
      <button aria-pressed={on === 'words'} onClick={() => go('words')}>
        Words
      </button>
    </div>
  );
}

/** Where a word or verb page's back button goes, and what it says. */
export function backLabel(backTo: string): string {
  if (backTo === 'verbs') return 'Verbs';
  if (backTo.startsWith('words/')) return 'Back to the word';
  if (backTo.startsWith('words')) return 'Words';
  return 'Back to the pack';
}

const GROUPS: Ending[] = ['ar', 'er', 'ir'];

export function VerbList() {
  const list = verbsInUse(settings.value);
  return (
    <main class="page">
      <h1>Packs</h1>
      <PacksSwitch on="verbs" />
      <p class="muted" style={{ marginTop: '12px' }}>
        Every verb in the packs that are switched on. Open one to see all its forms.
      </p>
      <div class="legend">
        <span>
          <span class="chip irr">irregular</span>the forms don't follow the usual pattern
        </span>
        <span>
          <span class="chip stem">e → ie</span>usual endings, but the stem changes
        </span>
      </div>
      {GROUPS.map((g) => {
        const verbs = list.filter((v) => endingOf(v.base) === g);
        if (verbs.length === 0) return null;
        return (
          <section class="vgroup">
            <h2>-{g} verbs</h2>
            <ul class="list">
              {verbs.map((v) => (
                <li>
                  <a class="list-row vrow" href={`#/verbs/${encodeURIComponent(v.base)}`}>
                    <span class="grow">
                      <b lang="es">{v.base}</b>
                      <span class="sub">{v.lemma.en}</span>
                    </span>
                    {v.lemma.irr ? (
                      <span class="chip irr">irregular</span>
                    ) : (
                      v.lemma.stem && <span class="chip stem">{v.lemma.stem}</span>
                    )}
                    <span class="count">{v.cards === 1 ? '1 card' : `${v.cards} cards`}</span>
                    <Next />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </main>
  );
}

/** One verb's page. Opened from the Verbs or Words list, or from a word tapped in a pack (?back=packs/<id>&tense=…). */
export function VerbScreen({ base, query }: { base: string; query?: URLSearchParams }) {
  const backTo = query?.get('back') ?? 'verbs';
  const target = tableTarget(
    (query?.get('tense') ?? undefined) as Tense | undefined,
    (query?.get('person') ?? undefined) as Person | undefined,
  );
  const word = query?.get('word');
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
      {words.verbs[base] ? (
        <VerbView
          base={base}
          tense={query?.get('tense') ? target.tense : undefined}
          person={target.person}
          from={word ? { word, parts: query?.get('parts') ?? undefined } : undefined}
        />
      ) : (
        <p style={{ marginTop: '16px' }}>There's no table for that verb yet.</p>
      )}
    </main>
  );
}
