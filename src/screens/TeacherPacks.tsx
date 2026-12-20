import { useMemo, useState } from 'preact/hooks';
import { items, packById, packs, plain } from '../lib/content';
import { go } from '../lib/router';
import { say, unlockSpeech } from '../lib/speech';
import { packProgress } from '../lib/stats';
import { relativeTime, shortInterval } from '../lib/time';
import type { CaptureRec, Pack } from '../lib/types';
import {
  byNeed,
  FILTERS,
  GRADE_NAME,
  matches,
  packInfo,
  reviewsByItem,
  STAGE_NAME,
  type ItemFilter,
  type ItemInfo,
  type Review,
  type SkillInfo,
} from '../lib/learnerItems';
import { learnerName } from '../lib/teacher';
import type { Snapshot } from '../lib/remote';
import { PackBar, PackLegend } from '../components/Progress';
import { PackIcon } from '../components/PackIcon';
import { WhoLine } from '../components/Who';
import { Back, Speaker } from '../components/icons';
import { LearnerHeader, useLearnerData } from './Teacher';

const TRIAGE_NAME = { know: 'Know it', unsure: 'Not sure', new: 'New to her' } as const;

function useReviews(snap: Snapshot | null): Map<string, Review[]> {
  return useMemo(() => (snap ? reviewsByItem(snap.events) : new Map()), [snap]);
}

/** Her packs, each with her progress and how many items she struggles with. */
export function TeacherPackList() {
  const snap = useLearnerData();
  const reviews = useReviews(snap);
  const rows = (list: Pack[]) => (
    <ul class="list" style={{ marginTop: '16px' }}>
      {list.map((pk) => {
        const p = packProgress(pk, snap!.cards);
        const struggling = packInfo(pk, items, snap!.cards, reviews).filter((i) => i.struggling).length;
        return (
          <li>
            <a class="list-row" href={`#/packs/${pk.id}`}>
              <span class="pack-badge">
                <PackIcon name={pk.icon} />
              </span>
              <span class="grow">
                <span style={{ fontWeight: 650 }}>{pk.title}</span>
                <PackBar p={p} />
                <span class="sub">
                  {p.mastered + p.learned} of {p.total} known
                  {struggling > 0 && <span class="struggle-count"> · {struggling} struggling</span>}
                </span>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
  return (
    <main class="page">
      <LearnerHeader title="Packs" />
      {snap && (
        <>
          <p class="muted" style={{ marginTop: '12px' }}>
            Open a pack to see where she stands with each item.
          </p>
          {rows(packs.filter((pk) => !pk.optional))}
          <section class="section">
            <h2>Life outside work</h2>
            {rows(packs.filter((pk) => pk.optional))}
          </section>
          <PackLegend />
        </>
      )}
    </main>
  );
}

function skillLine(s: SkillInfo): string {
  if (s.stage === 'new') return STAGE_NAME.new;
  const now = new Date();
  const parts = [STAGE_NAME[s.stage], `${s.reps} ${s.reps === 1 ? 'review' : 'reviews'}`];
  if (s.lapses) parts.push(`forgotten ${s.lapses}×`);
  if (s.last) parts.push(`last ${relativeTime(s.last)}`);
  if (s.due) {
    const due = new Date(s.due);
    parts.push(due <= now ? 'due now' : `back in ${shortInterval(now, due)}`);
  }
  return parts.join(' · ');
}

function pillOf(info: ItemInfo): { cls: string; label: string } {
  if (info.struggling) return { cls: 'struggling', label: 'Struggling' };
  const st = info.read.stage;
  return { cls: st === 'new' ? '' : st, label: STAGE_NAME[st] };
}

function summary(info: ItemInfo): string {
  const short = (s: SkillInfo) => (s.stage === 'new' ? 'not started' : STAGE_NAME[s.stage].toLowerCase());
  const parts = [`Read: ${short(info.read)}`, `Listen: ${short(info.listen)}`];
  const misses = info.read.misses30 + info.listen.misses30;
  if (misses) parts.push(`missed ${misses}×`);
  if (info.triage === 'unsure') parts.push('not sure');
  return parts.join(' · ');
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function TeacherItemRow({ info, notes }: { info: ItemInfo; notes: CaptureRec[] }) {
  const [open, setOpen] = useState(false);
  const { item } = info;
  const pill = pillOf(info);
  const rows: [string, string][] = [
    ['Sorted as', info.triage ? TRIAGE_NAME[info.triage] : 'Not sorted'],
    ['Reading', skillLine(info.read)],
    ['Listening', item.listen === false || item.ca ? 'Not in listening' : skillLine(info.listen)],
    ['Missed, 30 days', `reading ${info.read.misses30}, listening ${info.listen.misses30}`],
  ];
  return (
    <li>
      <button class="list-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="grow">
          <WhoLine speaker={item.speaker} />
          <span lang={item.ca ? 'ca' : 'es'}>{item.ca ?? plain(item.es)}</span>
          <span class="sub">{item.ca ? `${item.es}: ${item.en}` : item.en}</span>
          <span class="sub small">{summary(info)}</span>
        </span>
        <span class={`status ${pill.cls}`}>{pill.label}</span>
      </button>
      {open && (
        <div class="stack item-detail">
          <dl class="about-view">
            {rows.map(([k, v]) => (
              <div>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {info.history.length > 0 && (
            <div>
              <h3 class="detail-head">Last reviews</h3>
              <ul class="history">
                {info.history.slice(0, 8).map((r) => (
                  <li>
                    <span>{day(r.ts)}</span>
                    <span>{r.skill === 'listen' ? 'Listening' : 'Reading'}</span>
                    <span class={`grade-name g${r.rating}`}>
                      {GRADE_NAME[r.rating] ?? '?'}
                      {r.wasNew ? ' (first time)' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {notes.length > 0 && (
            <div>
              <h3 class="detail-head">Her questions about it</h3>
              <ul class="history">
                {notes.map((c) => (
                  <li class="note-q">
                    <span>“{c.text}”</span>
                    <span class="muted">{c.adminNote ? `Answer: ${c.adminNote}` : 'Not answered yet'}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!item.ca && (
            <div class="row">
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
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** One of her packs: every item with her state, struggling items first. */
export function TeacherPackDetail({ packId }: { packId: string }) {
  const snap = useLearnerData();
  const reviews = useReviews(snap);
  const [filter, setFilter] = useState<ItemFilter>('all');
  const pack = packById(packId);
  const infos = useMemo(() => (snap && pack ? packInfo(pack, items, snap.cards, reviews) : []), [snap, pack, reviews]);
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
  const shown = byNeed(infos.filter((i) => matches(i, filter)));
  const p = snap ? packProgress(pack, snap.cards) : null;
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
      <p class="small muted" style={{ marginTop: '6px' }}>
        {learnerName.value}'s items, from her last sync.
      </p>
      {p && (
        <>
          <PackBar p={p} />
          <p class="small muted" style={{ marginTop: '6px' }}>
            {p.mastered} mastered, {p.learned} learned, {p.learning} learning, {p.fresh} new
          </p>
        </>
      )}
      {snap && (
        <>
          <div class="segmented" role="group" aria-label="Show" style={{ marginTop: '16px' }}>
            {FILTERS.map((f) => (
              <button aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                {f.label} ({infos.filter((i) => matches(i, f.id)).length})
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p class="muted small" style={{ marginTop: '16px' }}>
              No items here.
            </p>
          ) : (
            <ul class="list" style={{ marginTop: '8px' }}>
              {shown.map((info) => (
                <TeacherItemRow
                  key={info.item.id}
                  info={info}
                  notes={snap.captures.filter((c) => c.context === `card:${info.item.id}`)}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
