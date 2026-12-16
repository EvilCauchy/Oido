import type { AboutMe } from './about';
import { aboutText, plain } from './content';
import { byNeed, packInfo, reviewsByItem, type ItemInfo } from './learnerItems';
import type { Snapshot } from './remote';
import { comandaByLevel, learnedCount, packProgress, paperNotEar, streak } from './stats';
import { numberMixUps, numbersByLevel } from './numbers';
import { dayKey, lastDays } from './time';
import type { CaptureRec, Content, EventRec } from './types';

/**
 * A Markdown report of one learner: About me, practice, packs, struggles, notes and the
 * order drill. Made for planning lessons and new content, by the teacher or with Claude.
 */
export interface ReportInput {
  name: string;
  snap: Snapshot;
  content: Content;
  days: number;
  now?: Date;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const date = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** Keeps a table cell on one line. */
const cell = (s: string) =>
  s
    .replace(/\|/g, '/')
    .replace(/\s*\n\s*/g, ' ')
    .trim();

function aboutLines(a: AboutMe): string[] {
  const join = (list: string[], other = '') => [...list, other.trim()].filter(Boolean).join(', ');
  const rows: [string, string][] = [
    ['Does at work', join(a.role)],
    ['Hard at work', join(a.hard, a.hardOther)],
    ['Needs Spanish for', join(a.outside, a.outsideOther)],
    ['Coming up', a.soon.trim()],
    ['Wants to learn', a.learn.trim()],
    ['Practises', join(a.when)],
  ];
  return rows.filter(([, v]) => v).map(([k, v]) => `- **${k}:** ${cell(v)}`);
}

const BANDS: [string, number, number][] = [
  ['Morning (6 to 12)', 6, 12],
  ['Afternoon (12 to 17)', 12, 17],
  ['Evening (17 to 21)', 17, 21],
  ['Night (21 to 6)', 21, 30],
];

function band(ts: string): string {
  let h = new Date(ts).getHours();
  if (h < 6) h += 24;
  return BANDS.find(([, a, b]) => h >= a && h < b)?.[0] ?? BANDS[3][0];
}

function passRateIn(events: EventRec[], skill: 'read' | 'listen') {
  const list = events.filter((e) => e.kind === 'review' && e.skill === skill && !e.data.wasNew);
  const pass = list.filter((e) => Number(e.data.rating) > 1).length;
  return list.length ? `${pct(pass / list.length)} of ${list.length}` : 'no reviews';
}

function itemRow(info: ItemInfo, packTitle: string): string {
  const misses = [
    info.read.misses30 ? `reading ${info.read.misses30}` : '',
    info.listen.misses30 ? `listening ${info.listen.misses30}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const lapses = Math.max(info.read.lapses, info.listen.lapses);
  return `| ${cell(info.item.ca ?? plain(info.item.es))} | ${cell(info.item.en)} | ${cell(packTitle)} | ${misses || 'none'} | ${lapses} |`;
}

function noteLine(c: CaptureRec): string {
  const about = aboutText(c.context);
  const where = about
    ? `question about "${cell(about)}"`
    : `${c.kind === 'request' ? 'wants to learn' : 'heard'}, ${c.context.toLowerCase() || 'no place given'}`;
  const parts = [`- ${date(c.createdAt)}, ${where}: "${cell(c.text)}".`];
  if (c.guess) parts.push(`She thought: "${cell(c.guess)}".`);
  parts.push(c.adminNote ? `Answer: "${cell(c.adminNote)}"` : 'Not answered yet.');
  return parts.join(' ');
}

export function buildReport({ name, snap, content, days, now = new Date() }: ReportInput): string {
  const keys = lastDays(days, now);
  const inPeriod = new Set(keys);
  const events = snap.events.filter((e) => inPeriod.has(dayKey(e.ts)));
  const reviews = events.filter((e) => e.kind === 'review');
  const orders = events.filter((e) => e.kind === 'comanda');
  const numberEvents = events.filter((e) => e.kind === 'numbers');
  const practised = new Set([...reviews, ...orders, ...numberEvents].map((e) => dayKey(e.ts)));
  const byItem = reviewsByItem(snap.events);
  const out: string[] = [];

  out.push(`# Oído report: ${name}`);
  out.push('');
  out.push(
    `Period: the last ${days} days (${date(keys[0] + 'T12:00:00')} to ${date(keys[keys.length - 1] + 'T12:00:00')}). ` +
      `Made on ${date(now.toISOString())} from her last sync. Pack and item states are as they stand now; ` +
      `"missed" counts cover the last 30 days and leave out the first time she saw a card.`,
  );

  out.push('', '## About me');
  if (snap.about) {
    const lines = aboutLines(snap.about.answers);
    out.push('', `Saved ${date(snap.about.ts)}.`, '', ...(lines.length ? lines : ['Nothing answered.']));
  } else out.push('', 'Not filled in yet.');

  const read = reviews.filter((e) => e.skill === 'read').length;
  const listen = reviews.length - read;
  const scores = orders.map((e) => Number(e.data.score));
  const mastered = [...snap.cards.values()].filter((c) => c.mastered).length;
  out.push('', '## Summary', '', '| Measure | Value |', '| --- | --- |');
  out.push(`| Days practised | ${practised.size} of ${days} |`);
  out.push(`| Current streak | ${streak(snap.events, now)} days |`);
  out.push(`| Cards reviewed | ${reviews.length} (reading ${read}, listening ${listen}) |`);
  out.push(`| Remembered, not "Missed" (reading) | ${passRateIn(events, 'read')} |`);
  out.push(`| Remembered, not "Missed" (listening) | ${passRateIn(events, 'listen')} |`);
  out.push(
    `| Known by reading / by ear, now | ${learnedCount(snap.cards, 'read')} / ${learnedCount(snap.cards, 'listen')} |`,
  );
  out.push(`| Marked mastered, now | ${mastered} |`);
  out.push(
    `| Order pad | ${orders.length ? `${orders.length} orders, average ${pct(scores.reduce((a, b) => a + b, 0) / scores.length)}` : 'not used'} |`,
  );
  const numbersRight = numberEvents.filter((e) => e.data.ok).length;
  out.push(
    `| Numbers and times by ear | ${numberEvents.length ? `${numberEvents.length} heard, ${pct(numbersRight / numberEvents.length)} right` : 'not used'} |`,
  );

  if (reviews.length + orders.length) {
    const counts = new Map<string, number>();
    for (const e of [...reviews, ...orders]) counts.set(band(e.ts), (counts.get(band(e.ts)) ?? 0) + 1);
    const total = reviews.length + orders.length;
    out.push('', '### When she practises', '', '| Time of day | Share of cards |', '| --- | --- |');
    for (const [label] of BANDS) out.push(`| ${label} | ${pct((counts.get(label) ?? 0) / total)} |`);
  }

  out.push('', '## Packs', '', '| Pack | Mastered | Learned | Learning | Not started | Struggling |');
  out.push('| --- | --- | --- | --- | --- | --- |');
  const infos: { info: ItemInfo; pack: string }[] = [];
  for (const pk of content.packs) {
    const p = packProgress(pk, snap.cards);
    const list = packInfo(pk, content.items, snap.cards, byItem, now);
    for (const info of list) infos.push({ info, pack: pk.title });
    out.push(
      `| ${cell(pk.title)}${pk.optional ? ' (optional)' : ''} | ${p.mastered} | ${p.learned} | ${p.learning} | ${p.fresh} | ${list.filter((i) => i.struggling).length} |`,
    );
  }

  const packOf = new Map(infos.map((x) => [x.info.item.id, x.pack]));
  const struggling = byNeed(infos.map((x) => x.info)).filter((i) => i.struggling);
  out.push('', '## Items she struggles with');
  if (struggling.length) {
    out.push(
      '',
      '| Spanish | English | Pack | Missed (30 days) | Times forgotten |',
      '| --- | --- | --- | --- | --- |',
    );
    for (const info of struggling.slice(0, 40)) out.push(itemRow(info, packOf.get(info.item.id) ?? ''));
  } else out.push('', 'None.');

  const unsure = infos.filter((x) => x.info.triage === 'unsure');
  out.push('', '## Sorted as "not sure"');
  out.push(
    '',
    ...(unsure.length
      ? unsure.map((x) => `- ${x.info.item.ca ?? plain(x.info.item.es)}: ${x.info.item.en} (${x.pack})`)
      : ['None.']),
  );

  const gap = paperNotEar(snap.events, snap.cards, content.items, 20, now);
  out.push('', '## Known by reading, missed by ear');
  out.push(
    '',
    ...(gap.length ? gap.map((t) => `- ${plain(t.item.es)}: ${t.item.en} (missed ${t.misses}×)`) : ['None.']),
  );

  const notes = snap.captures.filter((c) => inPeriod.has(dayKey(c.createdAt)));
  out.push('', '## Notes and questions');
  out.push('', ...(notes.length ? notes.map(noteLine) : ['None in this period.']));

  out.push('', '## Order pad');
  if (orders.length) {
    out.push('', '| Level | Orders | Average score |', '| --- | --- | --- |');
    for (const l of comandaByLevel(snap.events, days, now)) out.push(`| ${l.level} | ${l.n} | ${pct(l.avg)} |`);
    const byOrder = new Map<string, number[]>();
    for (const e of orders)
      if (e.itemId) byOrder.set(e.itemId, [...(byOrder.get(e.itemId) ?? []), Number(e.data.score)]);
    const hardest = [...byOrder.entries()]
      .map(([id, s]) => ({ id, avg: s.reduce((a, b) => a + b, 0) / s.length, n: s.length }))
      .filter((x) => x.avg < 1)
      .sort((a, b) => a.avg - b.avg)
      .slice(0, 8);
    if (hardest.length) {
      out.push('', 'Hardest orders:', '');
      for (const h of hardest) {
        const o = content.comanda.orders.find((x) => x.id === h.id);
        out.push(`- "${o ? cell(o.es) : h.id}" (level ${o?.level ?? '?'}): average ${pct(h.avg)} over ${h.n}`);
      }
    }
  } else out.push('', 'Not used in this period.');

  out.push('', '## Numbers and times by ear');
  if (numberEvents.length) {
    for (const drill of ['numbers', 'times'] as const) {
      const rows = numbersByLevel(snap.events, days, now, drill);
      if (!rows.length) continue;
      out.push('', `${drill === 'numbers' ? 'Numbers' : 'Times'}:`, '', '| Level | Heard | Right |', '| --- | --- | --- |');
      for (const l of rows) out.push(`| ${l.level} | ${l.n} | ${pct(l.rate)} |`);
    }
    const mixes = numberMixUps(snap.events, content.numbers ?? [], days, now).slice(0, 10);
    if (mixes.length) {
      out.push('', 'Mixed up (right number, what she typed):', '');
      for (const m of mixes) out.push(`- ${m.answer} typed as ${m.typed} (${m.count}×), e.g. "${cell(m.example)}"`);
    }
  } else out.push('', 'Not used in this period.');

  const active = keys.filter((k) => practised.has(k)).reverse();
  out.push('', '## Day by day');
  if (active.length) {
    out.push('', '| Day | Reading | Listening | Orders | Numbers |', '| --- | --- | --- | --- | --- |');
    for (const k of active) {
      const day = events.filter((e) => dayKey(e.ts) === k);
      const n = (f: (e: EventRec) => boolean) => day.filter(f).length;
      out.push(
        `| ${date(k + 'T12:00:00')} | ${n((e) => e.kind === 'review' && e.skill === 'read')} | ${n((e) => e.kind === 'review' && e.skill === 'listen')} | ${n((e) => e.kind === 'comanda')} | ${n((e) => e.kind === 'numbers')} |`,
      );
    }
  } else out.push('', 'No practice in this period.');

  return out.join('\n') + '\n';
}

/** File name like "oido-report-karen-2026-12-15.md". */
export function reportFileName(name: string, now = new Date()): string {
  const slug =
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'learner';
  return `oido-report-${slug}-${dayKey(now)}.md`;
}

/** On a phone, opens the share sheet; on a computer, downloads the file. */
export async function saveTextFile(name: string, text: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([text], name, { type: 'text/markdown' });
  const touch = window.matchMedia?.('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
