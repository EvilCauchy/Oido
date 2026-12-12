import type { EventRec, Order, TicketLine } from './types';

export const lineKey = (l: Pick<TicketLine, 'item' | 'mods'>) => `${l.item}|${[...l.mods].sort().join(',')}`;

/** Adds up lines with the same item and modifiers. */
export function normalize(lines: TicketLine[]): Map<string, TicketLine> {
  const out = new Map<string, TicketLine>();
  for (const l of lines) {
    if (l.qty <= 0) continue;
    const k = lineKey(l);
    const prev = out.get(k);
    if (prev) prev.qty += l.qty;
    else out.set(k, { item: l.item, mods: [...l.mods].sort(), qty: l.qty });
  }
  return out;
}

export interface LineResult {
  item: string;
  mods: string[];
  expected: number;
  given: number;
}

export interface TicketResult {
  score: number;
  perfect: boolean;
  lines: LineResult[];
}

/**
 * Score = correctly taken units / (expected units + extra units).
 * A wrong modifier counts as one missed unit and one extra unit.
 */
export function gradeTicket(expected: TicketLine[], given: TicketLine[]): TicketResult {
  const exp = normalize(expected);
  const giv = normalize(given);
  const keys = new Set([...exp.keys(), ...giv.keys()]);
  let matched = 0;
  let total = 0;
  let extra = 0;
  const lines: LineResult[] = [];
  for (const k of keys) {
    const e = exp.get(k);
    const g = giv.get(k);
    const eq = e?.qty ?? 0;
    const gq = g?.qty ?? 0;
    matched += Math.min(eq, gq);
    total += eq;
    extra += Math.max(0, gq - eq);
    const src = (e ?? g)!;
    lines.push({ item: src.item, mods: src.mods, expected: eq, given: gq });
  }
  // Expected lines first, then extras.
  lines.sort((a, b) => Number(b.expected > 0) - Number(a.expected > 0));
  const score = total + extra === 0 ? 0 : matched / (total + extra);
  return { score, perfect: matched === total && extra === 0, lines };
}

export interface OrderStats {
  attempts: number;
  best: number;
  last: number;
  lastTs?: string;
}

export function orderStats(events: EventRec[]): Map<string, OrderStats> {
  const out = new Map<string, OrderStats>();
  for (const e of events) {
    if (e.kind !== 'comanda' || !e.itemId) continue;
    const score = Number(e.data.score ?? 0);
    const s = out.get(e.itemId) ?? { attempts: 0, best: 0, last: 0 };
    s.attempts++;
    s.best = Math.max(s.best, score);
    if (!s.lastTs || e.ts > s.lastTs) {
      s.last = score;
      s.lastTs = e.ts;
    }
    out.set(e.itemId, s);
  }
  return out;
}

/** Next order to practise at a level: never tried first, then weakest, then oldest. */
export function pickOrder(orders: Order[], level: number, stats: Map<string, OrderStats>, skip?: string): Order {
  const pool = orders.filter((o) => o.level === level && o.id !== skip);
  const list = pool.length ? pool : orders.filter((o) => o.level === level);
  const scored = list.map((o) => {
    const s = stats.get(o.id);
    const untried = s ? 0 : 1;
    return { o, key: [untried ? 0 : 1, s ? s.last : 0, s?.lastTs ?? ''], r: Math.random() };
  });
  scored.sort((a, b) => {
    for (let i = 0; i < 3; i++) {
      if (a.key[i] < b.key[i]) return -1;
      if (a.key[i] > b.key[i]) return 1;
    }
    return a.r - b.r;
  });
  return scored[0].o;
}
