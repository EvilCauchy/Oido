import { useState } from 'preact/hooks';
import { isPackOn, items, packById, packs, plain, speakerLabel } from '../lib/content';
import { go } from '../lib/router';
import { cardKey, isLearned, markMastered, State, unmaster } from '../lib/srs';
import { say, unlockSpeech } from '../lib/speech';
import { packProgress } from '../lib/stats';
import { addEvent, cards, putCards, saveSettings, settings } from '../lib/store';
import type { CardRec, Item, Pack } from '../lib/types';
import { PackBar, PackLegend } from '../components/Progress';
import { Back, Speaker } from '../components/icons';
import { unsortedIds } from './Sort';
import { PackIcon } from '../components/PackIcon';
import { PacksSwitch } from './Verbs';
import { lookup } from '../lib/words';
import { TapHint, TappableSpanish, WordPopup, rememberWordHelpUsed, type Tapped } from '../components/WordHelp';

export function PackList() {
  return (
    <main class="page">
      <h1>Packs</h1>
      <PacksSwitch on="packs" />
      <p class="muted" style={{ marginTop: '12px' }}>
        Your daily practice mixes in every pack that's switched on.
      </p>
      <PackRows list={packs.filter((pk) => !pk.optional)} />
      {packs.some((pk) => pk.optional) && (
        <section class="section">
          <h2>Life outside work</h2>
          <p class="small muted">These start switched off. Open one to add it to your daily practice.</p>
          <PackRows list={packs.filter((pk) => pk.optional)} />
        </section>
      )}
      <PackLegend />
    </main>
  );
}

function PackRows({ list }: { list: Pack[] }) {
  return (
    <ul class="list" style={{ marginTop: '20px' }}>
      {list.map((pk) => {
        const p = packProgress(pk, cards.value);
        const off = !isPackOn(pk.id, settings.value);
        return (
          <li>
            <a class="list-row" href={`#/packs/${pk.id}`}>
              <span class="pack-badge">
                <PackIcon name={pk.icon} />
              </span>
              <span class="grow">
                <span style={{ fontWeight: 650 }}>{pk.title}</span>
                {off && (
                  <span class="status" style={{ marginLeft: '8px' }}>
                    Off
                  </span>
                )}
                <span class="sub">{pk.description}</span>
                <PackBar p={p} />
                <span class="sub">
                  {p.mastered + p.learned} of {p.total} known
                </span>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function statusOf(rec: CardRec | undefined): { cls: string; label: string } {
  if (rec?.mastered) return { cls: 'mastered', label: 'Mastered' };
  if (isLearned(rec)) return { cls: 'learned', label: 'Learned' };
  if (rec?.fsrs && rec.fsrs.state !== State.New) return { cls: 'learning', label: 'Learning' };
  return { cls: '', label: 'New' };
}

function ItemRow({ item }: { item: Item }) {
  const [open, setOpen] = useState(false);
  const [tapped, setTapped] = useState<Tapped | null>(null);
  const rec = cards.value.get(cardKey(item.id, 'read'));
  const st = statusOf(rec);
  const toggleMastered = async () => {
    const now = new Date();
    if (rec?.mastered) {
      await putCards([unmaster(rec, item.id, 'read', now)]);
      await addEvent('unmastered', { itemId: item.id, skill: 'read' });
    } else {
      await putCards([markMastered(rec, item.id, 'read', now)]);
      await addEvent('mastered', { itemId: item.id, skill: 'read', data: { from: 'pack' } });
    }
  };
  return (
    <li>
      <button class="list-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="grow">
          {/* Open, the Spanish moves below, where each word can be tapped. */}
          {!(open && !item.ca) && <span lang={item.ca ? 'ca' : 'es'}>{item.ca ?? plain(item.es)}</span>}
          <span class={open && !item.ca ? undefined : 'sub'}>{item.ca ? `${item.es}: ${item.en}` : item.en}</span>
        </span>
        <span class={`status ${st.cls}`}>{st.label}</span>
      </button>
      {open && (
        <div style={{ padding: '0 2px 16px' }} class="stack">
          {!item.ca && (
            <div>
              <TappableSpanish
                itemId={item.id}
                es={item.es}
                tapped={tapped}
                onTap={(t) => {
                  rememberWordHelpUsed();
                  setTapped(t);
                }}
                style={{ fontSize: '22px' }}
              />
              <TapHint />
            </div>
          )}
          {tapped && (
            <WordPopup
              tapped={tapped}
              onClose={() => setTapped(null)}
              onVerb={(base, tense, person) => {
                const q = new URLSearchParams({ back: `packs/${item.pack}` });
                if (tense) q.set('tense', tense);
                if (person) q.set('person', person);
                if (tapped.word.toLowerCase() !== base) q.set('word', tapped.word);
                const parts = lookup(tapped.itemId, tapped.word, tapped.nth)?.form.parts;
                if (parts) q.set('parts', parts);
                go(`verbs/${encodeURIComponent(base)}?${q}`);
              }}
            />
          )}
          {item.speaker && <p class="small muted">{speakerLabel[item.speaker]}</p>}
          {item.note && <p class="note">{item.note}</p>}
          <div class="row">
            {!item.ca && (
              <button
                class="btn quiet small"
                onClick={() => {
                  unlockSpeech();
                  void say(item.say ?? plain(item.es), { id: item.id });
                }}
              >
                <Speaker width={18} height={18} />
                Listen
              </button>
            )}
            <button class="btn quiet small" onClick={() => void toggleMastered()}>
              {rec?.mastered ? 'Back into practice' : 'Mark as mastered'}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

export function PackDetail({ packId }: { packId: string }) {
  const pack = packById(packId);
  if (!pack) {
    return (
      <main class="page">
        <p>That pack doesn't exist any more.</p>
        <button class="btn" onClick={() => go('packs')}>
          All packs
        </button>
      </main>
    );
  }
  const p = packProgress(pack, cards.value);
  const unsorted = unsortedIds(pack.id).length;
  const off = !isPackOn(pack.id, settings.value);
  const listenable = pack.items.some((id) => items[id].listen);
  const toggle = () => {
    // Optional packs are listed when switched on; the others when switched off.
    const key = pack.optional ? 'activePacks' : 'inactivePacks';
    const list = (settings.value[key] ?? []).filter((x) => x !== pack.id);
    const add = pack.optional ? off : !off;
    saveSettings({ [key]: add ? [...list, pack.id] : list });
  };
  return (
    <main class="page">
      <button
        class="link"
        onClick={() => go('packs')}
        style={{ display: 'inline-flex', gap: '4px', alignItems: 'center' }}
      >
        <Back width={18} height={18} />
        Packs
      </button>
      <h1 style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '12px' }}>
        <span class="pack-badge">
          <PackIcon name={pack.icon} />
        </span>
        {pack.title}
      </h1>
      <p class="muted" style={{ marginTop: '6px' }}>
        {pack.description}
      </p>
      <PackBar p={p} />
      <p class="small muted" style={{ marginTop: '6px' }}>
        {p.mastered} mastered, {p.learned} learned, {p.learning} learning, {p.fresh} new
      </p>

      <div class="stack" style={{ marginTop: '20px' }}>
        {unsorted > 0 && (
          <button class="btn block" onClick={() => go(`sort/${pack.id}`)}>
            Sort what you already know ({unsorted})
          </button>
        )}
        <div class="row">
          <button class="btn quiet" style={{ flex: 1 }} onClick={() => go(`study/read?pack=${pack.id}`)}>
            Read this pack
          </button>
          {listenable && (
            <button
              class="btn quiet"
              style={{ flex: 1 }}
              onClick={() => {
                unlockSpeech();
                go(`study/listen?pack=${pack.id}`);
              }}
            >
              Listen to it
            </button>
          )}
        </div>
        <label class="toggle">
          <input type="checkbox" checked={!off} onChange={toggle} />
          <span>Include in daily practice</span>
        </label>
        {pack.optional && off && (
          <p class="small muted">
            This pack is for life outside work, so it stays out of daily practice until you switch it on.
          </p>
        )}
      </div>

      <section class="section">
        <h2>{pack.items.length} items</h2>
        <ul class="list">
          {pack.items.map((id) => (
            <ItemRow item={items[id]} key={id} />
          ))}
        </ul>
      </section>
    </main>
  );
}
