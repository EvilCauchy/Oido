import { useState } from 'preact/hooks';
import { isHeard, items, packById, plain } from '../lib/content';
import { go } from '../lib/router';
import { cardKey, isNew, markMastered, setTriage } from '../lib/srs';
import { addEvent, cards, putCards } from '../lib/store';
import { BackButton } from '../components/BackButton';
import { AskButton } from '../components/Ask';
import { WhoChip } from '../components/Who';

/** Unsorted = never studied in reading, not mastered, not sorted before. */
export function unsortedIds(packId: string): string[] {
  const pack = packById(packId);
  if (!pack) return [];
  return pack.items.filter((id) => {
    const rec = cards.value.get(cardKey(id, 'read'));
    return isNew(rec) && !rec?.mastered && !rec?.triage;
  });
}

/** Quick first pass through a pack: what does she already know? */
export function Sort({ packId }: { packId: string }) {
  const pack = packById(packId);
  const [ids] = useState(() => unsortedIds(packId));
  const [pos, setPos] = useState(0);
  const [counts, setCounts] = useState({ know: 0, unsure: 0, new: 0 });

  if (!pack) return null;
  const id = ids[pos];
  const item = id ? items[id] : undefined;

  const choose = async (choice: 'know' | 'unsure' | 'new') => {
    if (!item) return;
    const now = new Date();
    const prev = cards.value.get(cardKey(item.id, 'read'));
    let rec = setTriage(prev, item.id, choice, now);
    if (choice === 'know') rec = markMastered(rec, item.id, 'read', now);
    await putCards([rec]);
    await addEvent('triage', { itemId: item.id, skill: 'read', data: { choice } });
    setCounts((c) => ({ ...c, [choice]: c[choice] + 1 }));
    setPos((p) => p + 1);
  };

  return (
    <main class="page focus">
      <div class="study-top">
        <BackButton to={`packs/${packId}`} />
        <div class="bar">
          <span style={{ width: `${ids.length ? (pos / ids.length) * 100 : 100}%` }} />
        </div>
        <span class="study-count">
          {Math.min(pos + 1, ids.length)} / {ids.length}
        </span>
      </div>

      {item && <AskButton key={item.id} about={`card:${item.id}`} text={item.ca ?? plain(item.es)} bottom={190} />}
      {item ? (
        <div class={`card${isHeard(item.speaker) ? ' heard' : ''}`}>
          <div class="chips">
            <span class="chip">{pack.title}</span>
            <WhoChip speaker={item.speaker} />
          </div>
          <div class="prompt">
            <p class={item.ca ? 'ca-word' : 'es'} lang={item.ca ? 'ca' : 'es'}>
              {item.ca ?? plain(item.es)}
            </p>
            <p class="en" style={{ marginTop: '12px' }}>
              {item.ca ? `${item.es}: ${item.en}` : item.en}
            </p>
          </div>
          <div class="actions stack">
            <p class="muted small">Do you already know this?</p>
            <button class="btn block" onClick={() => void choose('know')}>
              Know it, skip it
            </button>
            <div class="row">
              <button class="btn quiet" style={{ flex: 1 }} onClick={() => void choose('unsure')}>
                Not sure
              </button>
              <button class="btn quiet" style={{ flex: 1 }} onClick={() => void choose('new')}>
                New to me
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div class="done-panel">
          <h1>All sorted!</h1>
          <p class="muted" style={{ marginTop: '12px' }}>
            {counts.know} skipped as known, {counts.unsure} to learn first, {counts.new} new. Known items still come up
            in listening, and get a spot check in about two months.
          </p>
          <div class="stack" style={{ marginTop: '24px' }}>
            <button class="btn block" onClick={() => go(`study/read?pack=${packId}`)}>
              Practise this pack
            </button>
            <button class="btn quiet block" onClick={() => go(`packs/${packId}`)}>
              Back to the pack
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
