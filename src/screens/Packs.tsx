import { useEffect, useState } from 'preact/hooks';
import { isPackOn, items, packById, packs, plain } from '../lib/content';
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
import { WhoLine } from '../components/Who';
import { PacksSwitch } from './Verbs';
import { lookup } from '../lib/words';
import { TapHint, TappableSpanish, WordPopup, rememberWordHelpUsed, type Tapped } from '../components/WordHelp';
import {
  changesText,
  itemMark,
  markPackSeen,
  packChanges,
  packSeenAt,
  updatedPacks,
  type ItemMark,
} from '../lib/updates';

/** Switches a pack in or out of daily practice. Optional and fun packs are listed when on; the others when off. */
export function setPackOn(pack: Pack, on: boolean): void {
  const key = pack.optional ? 'activePacks' : 'inactivePacks';
  const list = (settings.value[key] ?? []).filter((x) => x !== pack.id);
  const add = pack.optional ? on : !on;
  saveSettings({ [key]: add ? [...list, pack.id] : list });
}

/** An on/off switch for one pack. */
export function PackSwitch({ pack }: { pack: Pack }) {
  const on = isPackOn(pack.id, settings.value);
  return (
    <button
      class={`switch${pack.fun ? ' fun' : ''}`}
      role="switch"
      aria-checked={on}
      aria-label={`${pack.title}: in daily practice`}
      onClick={() => setPackOn(pack, !on)}
    >
      <span class="switch-knob" />
    </button>
  );
}

export function PackList() {
  const onCount = packs.filter((pk) => isPackOn(pk.id, settings.value)).length;
  const life = packs.filter((pk) => pk.optional && !pk.fun);
  const fun = packs.filter((pk) => pk.fun);
  return (
    <main class="page">
      <h1>Packs</h1>
      <PacksSwitch on="packs" />
      <p class="muted" style={{ marginTop: '12px' }}>
        Daily practice uses the packs that are switched on:{' '}
        <b>
          {onCount} of {packs.length}
        </b>
        .
      </p>
      <PackRows list={packs.filter((pk) => !pk.optional)} />
      {life.length > 0 && (
        <section class="section">
          <h2>Life outside work</h2>
          <PackRows list={life} />
        </section>
      )}
      {fun.length > 0 && (
        <section class="section">
          <h2>Just for fun</h2>
          <PackRows list={fun} />
        </section>
      )}
      <PackLegend />
    </main>
  );
}

function PackRows({ list }: { list: Pack[] }) {
  return (
    <ul class="list" style={{ marginTop: '12px' }}>
      {list.map((pk) => {
        const p = packProgress(pk, cards.value);
        const off = !isPackOn(pk.id, settings.value);
        const news = updatedPacks.value.has(pk.id) ? changesText(packChanges(pk, packSeenAt(pk.id))) : '';
        return (
          <li class={`pack-row${off ? ' off' : ''}${pk.fun ? ' fun' : ''}`}>
            <a class="list-row" href={`#/packs/${pk.id}`}>
              <span class="pack-badge">
                <PackIcon name={pk.icon} />
                {news && (
                  <span class="news-dot" aria-hidden="true">
                    !
                  </span>
                )}
              </span>
              <span class="grow">
                <span style={{ fontWeight: 650 }}>{pk.title}</span>
                <span class="sub">{pk.description}</span>
                {news && <span class="news-text">{news}</span>}
                <PackBar p={p} />
                <span class="sub">
                  {p.mastered + p.learned} of {p.total} known{off ? ' · Off' : ''}
                </span>
              </span>
            </a>
            <PackSwitch pack={pk} />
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

function ItemRow({ item, mark }: { item: Item; mark?: ItemMark }) {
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
          <WhoLine speaker={item.speaker} />
          {/* Open, the Spanish moves below, where each word can be tapped. */}
          {!(open && !item.ca) && <span lang={item.ca ? 'ca' : 'es'}>{item.ca ?? plain(item.es)}</span>}
          <span class={open && !item.ca ? undefined : 'sub'}>{item.ca ? `${item.es}: ${item.en}` : item.en}</span>
        </span>
        <span class="row-tags">
          {mark && <span class="mark-tag">{mark === 'new' ? 'Just added' : 'Changed'}</span>}
          {/* A line just added is always unstarted, so "New" would only repeat it. */}
          {!(mark === 'new' && !st.cls) && <span class={`status ${st.cls}`}>{st.label}</span>}
        </span>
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
              onWord={(base) =>
                go(`words/${encodeURIComponent(base)}?${new URLSearchParams({ back: `packs/${item.pack}` })}`)
              }
            />
          )}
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
  // What's new is measured from the last visit, read once when the pack opens; the visit then counts as seen.
  const [since] = useState(() => packSeenAt(packId));
  const [onlyNew, setOnlyNew] = useState(false);
  useEffect(() => {
    if (pack) markPackSeen(packId);
  }, [packId]);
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
  const changes = packChanges(pack, since);
  const hasNews = changes.added + changes.changed > 0;
  const shown = onlyNew && hasNews ? pack.items.filter((id) => itemMark(items[id], since)) : pack.items;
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
        <span class={`pack-badge${pack.fun ? ' fun' : ''}`}>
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

      {hasNews && (
        <div class="notice news-notice">
          <span class="news-dot" aria-hidden="true">
            !
          </span>
          <span class="grow">
            <b>Since you last opened this pack:</b> {changesText(changes)}. They're marked below.{' '}
            <button class="link" onClick={() => setOnlyNew(!onlyNew)}>
              {onlyNew ? 'Show all' : 'Show only these'}
            </button>
          </span>
        </div>
      )}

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
        <div class="toggle">
          <PackSwitch pack={pack} />
          <span>{off ? 'Not in daily practice' : 'In daily practice'}</span>
        </div>
      </div>

      <section class="section">
        <h2>{shown === pack.items ? `${pack.items.length} items` : `${shown.length} added or changed items`}</h2>
        <ul class="list">
          {shown.map((id) => (
            <ItemRow item={items[id]} key={id} mark={itemMark(items[id], since)} />
          ))}
        </ul>
      </section>
    </main>
  );
}
