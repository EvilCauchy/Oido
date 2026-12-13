import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { content } from '../lib/content';
import { gradeTicket, orderStats, pickOrder, type TicketResult } from '../lib/comanda';
import { hasBothVoices, nextGender, otherGender, say, stopSpeech, type Gender } from '../lib/speech';
import { addEvent, events } from '../lib/store';
import { syncNow } from '../lib/sync';
import { BackButton } from '../components/BackButton';
import { AskButton } from '../components/Ask';
import type { MenuGroup, MenuItem, Order, TicketLine } from '../lib/types';
import { Minus, Plus, Speaker } from '../components/icons';

const { menu, mods, orders } = content.comanda;
const menuById = new Map(menu.map((m) => [m.id, m]));
const modById = new Map(mods.map((m) => [m.id, m]));

const LEVELS = [
  { n: 1, label: 'Simple' },
  { n: 2, label: 'Extras' },
  { n: 3, label: 'Rush hour' },
] as const;

const GROUPS: { id: MenuGroup; label: string }[] = [
  { id: 'coffee', label: 'Café y té' },
  { id: 'drink', label: 'Bebidas' },
  { id: 'food', label: 'Comida' },
];

const LEVEL_KEY = 'oido-comanda-level';
const MODE_KEY = 'oido-comanda-read';

function ticketNo(id: string, attempt: number): string {
  let h = 7;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return String(((h + attempt * 37) % 9000) + 1000);
}

function LineText({ line }: { line: Pick<TicketLine, 'item' | 'mods' | 'qty'> }) {
  const m = menuById.get(line.item);
  return (
    <>
      <span class="qty">{line.qty}</span>
      <span class="label">{m?.label ?? line.item}</span>
      {line.mods.length > 0 && <span class="mods">{line.mods.map((x) => modById.get(x)?.label ?? x).join(', ')}</span>}
    </>
  );
}

export function Comanda() {
  const [level, setLevel] = useState<number>(() => Number(localStorage.getItem(LEVEL_KEY)) || 1);
  const [readMode, setReadMode] = useState(() => localStorage.getItem(MODE_KEY) === '1');
  const stats = useMemo(() => orderStats(events.value), [events.value]);
  const [order, setOrder] = useState<Order>(() => pickOrder(orders, level, stats));
  const [attempt, setAttempt] = useState(0);
  const [lines, setLines] = useState<TicketLine[]>([]);
  const [editing, setEditing] = useState<number | null>(null);
  const [result, setResult] = useState<TicketResult | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [showText, setShowText] = useState(false);
  const plays = useRef({ normal: 0, slow: 0 });
  const startedAt = useRef(Date.now());

  // Each order gets a customer voice (following the setting); the switch button swaps it.
  const orderGender = useMemo(() => nextGender(), [order.id, attempt]);
  const [switched, setSwitched] = useState(false);
  const gender: Gender = switched ? otherGender(orderGender) : orderGender;

  const play = async (slow = false, g = gender) => {
    plays.current[slow ? 'slow' : 'normal']++;
    setSpeaking(true);
    await say(order.es, { id: order.id, slow, gender: g });
    setSpeaking(false);
  };

  useEffect(() => {
    plays.current = { normal: 0, slow: 0 };
    startedAt.current = Date.now();
    if (!readMode) void play();
    return () => stopSpeech();
  }, [order.id, attempt]);

  const newOrder = (lv = level) => {
    setOrder(pickOrder(orders, lv, orderStats(events.value), order.id));
    setAttempt((a) => a + 1);
    setLines([]);
    setResult(null);
    setShowText(false);
    setEditing(null);
    setSwitched(false);
  };

  const chooseLevel = (n: number) => {
    localStorage.setItem(LEVEL_KEY, String(n));
    setLevel(n);
    newOrder(n);
  };

  const toggleReadMode = () => {
    const next = !readMode;
    localStorage.setItem(MODE_KEY, next ? '1' : '0');
    setReadMode(next);
    if (!next) void play();
    else stopSpeech();
  };

  const addItem = (m: MenuItem) => {
    if (result) return;
    const i = lines.findIndex((l) => l.item === m.id && l.mods.length === 0);
    if (i >= 0) setLines(lines.map((l, j) => (j === i ? { ...l, qty: l.qty + 1 } : l)));
    else setLines([...lines, { item: m.id, qty: 1, mods: [] }]);
  };

  const updateLine = (i: number, patch: Partial<TicketLine>) => {
    setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  };

  const removeLine = (i: number) => {
    setLines(lines.filter((_, j) => j !== i));
    setEditing(null);
  };

  const splitLine = (i: number) => {
    const l = lines[i];
    const next = [...lines];
    next[i] = { ...l, qty: l.qty - 1 };
    next.splice(i + 1, 0, { item: l.item, qty: 1, mods: [...l.mods] });
    setLines(next);
    setEditing(i + 1);
  };

  const check = async () => {
    const r = gradeTicket(order.ticket, lines);
    setResult(r);
    stopSpeech();
    await addEvent('comanda', {
      itemId: order.id,
      data: {
        score: Math.round(r.score * 100) / 100,
        level: order.level,
        plays: plays.current.normal,
        slow: plays.current.slow,
        textShown: showText || readMode,
        mode: readMode ? 'read' : 'listen',
        ms: Date.now() - startedAt.current,
      },
    });
    void syncNow();
  };

  const best = stats.get(order.id)?.best;
  const editLine = editing !== null ? lines[editing] : null;
  const editGroup = editLine ? menuById.get(editLine.item)?.group : undefined;

  return (
    <main class="page focus" style={{ paddingBottom: '96px' }}>
      <AskButton
        key={order.id}
        about={`order:${order.id}`}
        text={order.es}
        hideText={!readMode && !showText && !result}
        bottom={20}
      />
      <div class="study-top">
        <BackButton to="" />
        <h2 style={{ flex: 1 }}>Take the order</h2>
      </div>

      <div class="levels" role="group" aria-label="Difficulty">
        {LEVELS.map((l) => (
          <button aria-pressed={level === l.n} onClick={() => chooseLevel(l.n)}>
            {l.label}
          </button>
        ))}
      </div>

      {!readMode ? (
        <div class="order-audio">
          <button class={`play${speaking ? ' speaking' : ''}`} aria-label="Hear the order again" onClick={() => void play()}>
            <Speaker />
          </button>
          <button class="btn quiet small" onClick={() => void play(true)}>
            Slower
          </button>
          {hasBothVoices(order.id) && (
            <button
              class="btn quiet small"
              onClick={() => {
                setSwitched(!switched);
                void play(false, otherGender(gender));
              }}
            >
              {gender === 'f' ? 'Male voice' : 'Female voice'}
            </button>
          )}
          <span class="spacer" />
          {!result && !showText && (
            <button class="link" onClick={() => setShowText(true)}>
              Show the words
            </button>
          )}
        </div>
      ) : null}

      {(readMode || showText || result) && (
        <div style={{ marginTop: '14px' }}>
          <p class="small muted">The customer says:</p>
          <p class="es" lang="es" style={{ fontSize: '22px' }}>
            {order.es}
          </p>
          {result && <p class="muted">{order.en}</p>}
        </div>
      )}

      <div class="pad ticket">
        <div class="pad-head">
          <span>Mesa {(order.id.length % 9) + 1}</span>
          <span>Camarera: tú</span>
          <span class="pad-no">Nº {ticketNo(order.id, attempt)}</span>
        </div>

        {!result ? (
          lines.length === 0 ? (
            <p class="hand ticket-empty">Tap the menu below to write the order…</p>
          ) : (
            <ul class="ticket-lines">
              {lines.map((l, i) => (
                <li class="ticket-line hand">
                  <button class="line-main" onClick={() => setEditing(i)} aria-label={`Change line ${i + 1}`}>
                    <LineText line={l} />
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : (
          <ul class="ticket-lines">
            {result.lines.map((r) => {
              const ok = r.expected === r.given;
              const cls = ok ? 'ok' : r.expected === 0 ? 'bad' : 'missed';
              return (
                <li class={`ticket-line hand ${cls}`}>
                  <span class="line-main">
                    <LineText line={{ item: r.item, mods: r.mods, qty: r.expected > 0 ? r.expected : r.given }} />
                  </span>
                  <span class="small" style={{ fontFamily: 'var(--font)' }}>
                    {ok ? '✓' : r.expected === 0 ? 'not ordered' : r.given === 0 ? 'missed' : `you wrote ${r.given}`}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {result ? (
        <div>
          <p class="score-line">
            {result.perfect ? '¡Perfecto! Every line right.' : `${Math.round(result.score * 100)}% of the order right.`}
          </p>
          <div class="stack" style={{ marginTop: '16px' }}>
            <button class="btn block" onClick={() => newOrder()}>
              Next order
            </button>
            <button
              class="btn quiet block"
              onClick={() => {
                setLines([]);
                setResult(null);
                setAttempt((a) => a + 1);
              }}
            >
              Try this one again
            </button>
          </div>
        </div>
      ) : (
        <>
          <div style={{ marginTop: '20px' }}>
            {GROUPS.map((g) => (
              <div class="menu-group">
                <h3>{g.label}</h3>
                <div class="menu-chips">
                  {menu
                    .filter((m) => m.group === g.id)
                    .map((m) => (
                      <button onClick={() => addItem(m)} title={m.en}>
                        {m.label}
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
          <p class="small muted" style={{ marginTop: '12px' }}>
            Tap a line on the ticket to change the amount or add extras like "sin hielo".
          </p>
          <button class="btn block" style={{ marginTop: '16px' }} disabled={lines.length === 0} onClick={() => void check()}>
            Check the ticket
          </button>
        </>
      )}

      <div class="row" style={{ marginTop: '20px' }}>
        <button class="link" onClick={toggleReadMode}>
          {readMode ? 'Use sound again' : "Can't use sound? Read the order instead"}
        </button>
        <span class="spacer" />
        {best !== undefined && <span class="small muted">Best: {Math.round(best * 100)}%</span>}
      </div>

      {editLine && editing !== null && (
        <div class="sheet-backdrop" onClick={() => setEditing(null)}>
          <div class="sheet" role="dialog" aria-label="Change line" onClick={(e) => e.stopPropagation()}>
            <div class="row">
              <h2 style={{ flex: 1 }}>{menuById.get(editLine.item)?.label}</h2>
              <div class="qty-btns">
                <button aria-label="One less" onClick={() => (editLine.qty > 1 ? updateLine(editing, { qty: editLine.qty - 1 }) : removeLine(editing))}>
                  <Minus width={18} height={18} />
                </button>
                <span class="hand" style={{ minWidth: '1.5em', textAlign: 'center' }}>
                  {editLine.qty}
                </span>
                <button aria-label="One more" onClick={() => updateLine(editing, { qty: editLine.qty + 1 })}>
                  <Plus width={18} height={18} />
                </button>
              </div>
            </div>
            <p class="small muted" style={{ margin: '14px 0 8px' }}>
              Extras
            </p>
            <div class="segmented">
              {mods
                .filter((m) => editGroup && m.groups.includes(editGroup))
                .map((m) => {
                  const on = editLine.mods.includes(m.id);
                  return (
                    <button
                      aria-pressed={on}
                      title={m.en}
                      onClick={() =>
                        updateLine(editing, {
                          mods: on ? editLine.mods.filter((x) => x !== m.id) : [...editLine.mods, m.id],
                        })
                      }
                    >
                      {m.label}
                    </button>
                  );
                })}
            </div>
            <div class="stack" style={{ marginTop: '20px' }}>
              {editLine.qty > 1 && (
                <button class="btn quiet block" onClick={() => splitLine(editing)}>
                  Split one off (to give it different extras)
                </button>
              )}
              <div class="row">
                <button class="btn quiet" style={{ flex: 1 }} onClick={() => removeLine(editing)}>
                  Remove
                </button>
                <button class="btn" style={{ flex: 1 }} onClick={() => setEditing(null)}>
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
