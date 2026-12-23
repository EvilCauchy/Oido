// Compiles content/*.yaml into src/generated/content.json and checks it.
// Any problem stops the build, so a typo can never break the live app:
// the site simply stays on the previous version until the file is fixed.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import * as yaml from 'js-yaml';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contentDir = join(root, 'content');
const outDir = join(root, 'src', 'generated');
const audioDir = join(root, 'public', 'audio');

const SPEAKERS = [
  'you',
  'customer',
  'manager',
  'kitchen',
  'colleague',
  'interviewer',
  'pharmacist',
  'doctor',
  'receptionist',
  'shop',
  'official',
  'friend',
  'someone',
  'instructor',
  'sign',
  'menu',
];
const GROUPS = ['coffee', 'drink', 'food'];
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const errors = [];
const err = (file, msg) => errors.push(`${file}: ${msg}`);

function checkBraces(file, id, text) {
  let depth = 0;
  for (const ch of text) {
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    if (depth < 0 || depth > 1) return err(file, `item "${id}": unbalanced { } in "${text}"`);
  }
  if (depth !== 0) err(file, `item "${id}": unbalanced { } in "${text}"`);
}

const packs = [];
const items = {};
let comanda = null;
let numbers = null;

const files = readdirSync(contentDir)
  .filter((f) => f.endsWith('.yaml') || f.endsWith('.yml'))
  .sort();

for (const file of files) {
  let doc;
  try {
    doc = yaml.load(readFileSync(join(contentDir, file), 'utf8'));
  } catch (e) {
    err(file, `not valid YAML: ${e.message.split('\n')[0]}`);
    continue;
  }
  if (!doc || typeof doc !== 'object') {
    err(file, 'file is empty');
    continue;
  }

  if (doc.comanda) {
    if (comanda) err(file, 'only one file may contain "comanda:"');
    comanda = { file, ...doc.comanda };
    continue;
  }

  if (doc.numbers) {
    if (numbers) err(file, 'only one file may contain "numbers:"');
    numbers = { file, lines: doc.numbers.lines ?? [] };
    continue;
  }

  const { id, title, description = '', order = 99, icon = 'pack', optional = false, fun = false, items: list } = doc;
  if (!id || !ID_RE.test(id)) err(file, `pack needs an "id" in lowercase-with-dashes (got "${id}")`);
  if (!title) err(file, 'pack needs a "title"');
  if (typeof optional !== 'boolean') err(file, '"optional" must be true or false');
  if (typeof fun !== 'boolean') err(file, '"fun" must be true or false');
  if (!Array.isArray(list) || list.length === 0) {
    err(file, 'pack needs a list of "items"');
    continue;
  }
  if (packs.some((p) => p.id === id)) err(file, `pack id "${id}" is used twice`);

  const ids = [];
  list.forEach((raw, idx) => {
    const where = raw && raw.id ? `item "${raw.id}"` : `item #${idx + 1}`;
    if (!raw || typeof raw !== 'object') return err(file, `${where} is not a mapping`);
    const known = ['id', 'es', 'en', 'ca', 'note', 'speaker', 'priority', 'listen', 'say'];
    for (const k of Object.keys(raw)) if (!known.includes(k)) err(file, `${where}: unknown field "${k}"`);
    if (!raw.id || !ID_RE.test(String(raw.id))) return err(file, `${where}: "id" must be lowercase-with-dashes`);
    if (items[raw.id]) return err(file, `${where}: id already used in pack "${items[raw.id].pack}"`);
    if (typeof raw.es !== 'string' || !raw.es.trim()) err(file, `${where}: missing "es"`);
    if (typeof raw.en !== 'string' || !raw.en.trim()) err(file, `${where}: missing "en"`);
    if (raw.ca !== undefined && (typeof raw.ca !== 'string' || !raw.ca.trim()))
      err(file, `${where}: "ca" must be text`);
    if (raw.speaker !== undefined && !SPEAKERS.includes(raw.speaker))
      err(file, `${where}: speaker must be one of ${SPEAKERS.join(', ')}`);
    const priority = raw.priority ?? 2;
    if (![1, 2, 3].includes(priority)) err(file, `${where}: priority must be 1, 2 or 3`);
    const es = String(raw.es ?? '');
    checkBraces(file, raw.id, es);
    const isCatalan = typeof raw.ca === 'string';
    items[raw.id] = {
      id: raw.id,
      pack: id,
      es,
      en: String(raw.en ?? ''),
      ...(isCatalan ? { ca: raw.ca } : {}),
      ...(raw.note ? { note: String(raw.note) } : {}),
      ...(raw.speaker ? { speaker: raw.speaker } : {}),
      ...(raw.say ? { say: String(raw.say) } : {}),
      priority,
      listen: isCatalan ? false : raw.listen !== false,
      cloze: /\{[^}]+\}/.test(es),
      idx,
    };
    ids.push(raw.id);
  });
  packs.push({
    id,
    title,
    description,
    order,
    icon: String(icon),
    // Fun packs start switched off too, and are shown apart in their own colour.
    ...(optional || fun ? { optional: true } : {}),
    ...(fun ? { fun: true } : {}),
    items: ids,
  });
}

if (!comanda) err('content/', 'no file contains "comanda:" (the order-pad drill)');
else {
  const f = comanda.file;
  const menu = comanda.menu ?? [];
  const mods = comanda.mods ?? [];
  const orders = comanda.orders ?? [];
  const menuIds = new Map();
  for (const m of menu) {
    if (!m.id || !ID_RE.test(m.id)) err(f, `menu entry "${m.label}": bad id`);
    if (menuIds.has(m.id)) err(f, `menu id "${m.id}" used twice`);
    if (!m.label || !m.en) err(f, `menu "${m.id}": needs label and en`);
    if (!GROUPS.includes(m.group)) err(f, `menu "${m.id}": group must be ${GROUPS.join(', ')}`);
    menuIds.set(m.id, m);
  }
  const modIds = new Map();
  for (const m of mods) {
    if (!m.id || !ID_RE.test(m.id)) err(f, `mod "${m.label}": bad id`);
    if (modIds.has(m.id)) err(f, `mod id "${m.id}" used twice`);
    if (!Array.isArray(m.groups) || !m.groups.every((g) => GROUPS.includes(g))) err(f, `mod "${m.id}": bad groups`);
    modIds.set(m.id, m);
  }
  const orderIds = new Set();
  for (const o of orders) {
    const where = `order "${o.id}"`;
    if (!o.id || !ID_RE.test(o.id)) err(f, `${where}: bad id`);
    if (orderIds.has(o.id)) err(f, `${where}: id used twice`);
    orderIds.add(o.id);
    if (![1, 2, 3].includes(o.level)) err(f, `${where}: level must be 1, 2 or 3`);
    if (!o.es || !o.en) err(f, `${where}: needs es and en`);
    if (!Array.isArray(o.ticket) || o.ticket.length === 0) err(f, `${where}: needs a ticket`);
    o.ticket = (o.ticket ?? []).map((line) => ({ item: line.item, qty: line.qty ?? 1, mods: line.mods ?? [] }));
    for (const line of o.ticket) {
      const m = menuIds.get(line.item);
      if (!m) err(f, `${where}: unknown menu item "${line.item}"`);
      if (!Number.isInteger(line.qty) || line.qty < 1) err(f, `${where}: qty must be a whole number`);
      for (const mod of line.mods) {
        const md = modIds.get(mod);
        if (!md) err(f, `${where}: unknown mod "${mod}"`);
        else if (m && !md.groups.includes(m.group)) err(f, `${where}: mod "${mod}" does not apply to ${m.group}`);
      }
    }
  }
  comanda = { menu, mods, orders };
}

// Numbers by ear (content/numbers.yaml, made by scripts/numbers/make_numbers.mjs).
const ASKS = ['table', 'count', 'price', 'time', 'day', 'minutes'];
const DRILLS = [undefined, 'times'];
const PARTS = [undefined, 'mañana', 'tarde', 'noche'];
const ANSWER_RE = { price: /^\d+(,\d\d)?$/, time: /^\d{1,2}:\d\d$/ };
const numberLines = [];
if (numbers) {
  const f = numbers.file;
  const ids = new Set();
  for (const l of numbers.lines) {
    const where = `line "${l.id}"`;
    if (!l.id || !ID_RE.test(l.id)) err(f, `${where}: bad id`);
    if (ids.has(l.id) || items[l.id]) err(f, `${where}: id already used`);
    ids.add(l.id);
    if (![1, 2, 3].includes(l.level)) err(f, `${where}: level must be 1, 2 or 3`);
    if (!DRILLS.includes(l.drill)) err(f, `${where}: drill must be left out or be "times"`);
    if (l.drill === 'times' && l.ask !== 'time') err(f, `${where}: a times line asks for a time`);
    if (!ASKS.includes(l.ask)) err(f, `${where}: ask must be ${ASKS.join(', ')}`);
    if (!PARTS.includes(l.part)) err(f, `${where}: part must be left out or be mañana, tarde or noche`);
    if (l.part && (l.drill !== 'times' || !String(l.es).includes(`de la ${l.part}`)))
      err(f, `${where}: part "${l.part}" needs a times line that says "de la ${l.part}"`);
    if (!(ANSWER_RE[l.ask] ?? /^\d+$/).test(String(l.answer))) err(f, `${where}: answer "${l.answer}" doesn't fit "${l.ask}"`);
    if (!l.es || !l.en || !l.words) err(f, `${where}: needs es, en and words`);
    else if (!l.es.includes(l.words)) err(f, `${where}: "${l.words}" is not in the sentence`);
    numberLines.push({ id: l.id, ...(l.drill ? { drill: l.drill } : {}), level: l.level, ask: l.ask, ...(l.part ? { part: l.part } : {}), answer: String(l.answer), es: l.es, en: l.en, words: l.words });
  }
}

// Word help (content/words/): meanings for the tap-a-word popup and verb tables.
const wordsDir = join(contentDir, 'words');
let words = { lemmas: {}, forms: {}, cards: {}, verbs: {} };
const wordWarnings = [];
if (existsSync(join(wordsDir, 'lexicon.yaml'))) {
  try {
    const lex = yaml.load(readFileSync(join(wordsDir, 'lexicon.yaml'), 'utf8')) ?? {};
    const verbs = existsSync(join(wordsDir, 'verbs.yaml'))
      ? (yaml.load(readFileSync(join(wordsDir, 'verbs.yaml'), 'utf8')) ?? {})
      : {};
    words = { lemmas: lex.lemmas ?? {}, forms: lex.forms ?? {}, cards: lex.cards ?? {}, verbs };
  } catch (e) {
    err('content/words/', `not valid YAML: ${e.message.split('\n')[0]}`);
  }
  const { lemmas, forms, cards: perCard } = words;
  for (const [w, f] of Object.entries(forms))
    if (f.of && !lemmas[f.of]) err('content/words/lexicon.yaml', `form "${w}" points to "${f.of}", which has no entry`);
  for (const [w, l] of Object.entries(lemmas))
    if (!l || !l.pos || !l.en) err('content/words/lexicon.yaml', `"${w}" needs pos and en`);
  for (const id of Object.keys(perCard))
    if (!items[id]) err('content/words/lexicon.yaml', `cards: no item with id "${id}"`);
  // Words with no entry are allowed (the popup says so), but listed here.
  for (const it of Object.values(items)) {
    if (it.ca) continue;
    for (const w of plainWords(it.es)) {
      const k = w.toLowerCase();
      if (!forms[k] && !lemmas[k] && !perCard[it.id]?.[k]) wordWarnings.push(`${k} (${it.id})`);
    }
  }
}

function plainWords(es) {
  return es.replace(/[{}]/g, '').match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g) ?? [];
}

if (errors.length) {
  console.error(`\nContent has ${errors.length} problem(s):\n`);
  for (const e of errors) console.error('  - ' + e);
  console.error('');
  process.exit(1);
}

// When each item was added and when its words last changed, so the app can mark new and
// changed lines. Kept in content/history.json: commit it together with the content.
// A file made from scratch dates every item to FIRST_DATE, so nothing shows as new.
const historyFile = join(contentDir, 'history.json');
const FIRST_DATE = '2026-12-13T00:00:00Z';
const hadHistory = existsSync(historyFile);
const history = hadHistory ? JSON.parse(readFileSync(historyFile, 'utf8')) : {};
// On the deploy server the file can't be committed back, so a change missing from it is dated
// to the commit (the same on every rebuild) rather than to the build.
function nowStamp() {
  if (process.env.CI) {
    try {
      return new Date(execSync('git log -1 --format=%cI', { encoding: 'utf8' }).trim()).toISOString().replace(/\.\d+Z$/, 'Z');
    } catch {
      /* fall through */
    }
  }
  return new Date().toISOString().replace(/\.\d+Z$/, 'Z');
}
const stamp = hadHistory ? nowStamp() : FIRST_DATE;
const nextHistory = {};
let historyChanged = !hadHistory;
for (const id of Object.keys(items).sort()) {
  const it = items[id];
  const hash = createHash('sha1')
    .update(JSON.stringify([it.es, it.en, it.ca ?? '']))
    .digest('hex')
    .slice(0, 10);
  const old = history[id];
  const entry = !old ? { added: stamp, changed: stamp, hash } : old.hash !== hash ? { ...old, changed: stamp, hash } : old;
  if (entry !== old) historyChanged = true;
  nextHistory[id] = entry;
  it.added = entry.added;
  it.changed = entry.changed;
}
if (Object.keys(history).some((id) => !nextHistory[id])) historyChanged = true;
if (historyChanged && process.env.CI) {
  console.warn('content/history.json is out of date: run `npm run content` and commit it with the content.');
}
if (historyChanged) {
  const lines = Object.entries(nextHistory).map(([id, e]) => `  ${JSON.stringify(id)}: ${JSON.stringify(e)}`);
  writeFileSync(historyFile, `{\n${lines.join(',\n')}\n}\n`);
}

packs.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
const body = { packs, items, comanda, numbers: numberLines };
const version = createHash('sha1').update(JSON.stringify(body)).digest('hex').slice(0, 8);

const audio = existsSync(audioDir)
  ? readdirSync(audioDir)
      .filter((f) => /\.(mp3|m4a|aac|ogg|wav)$/i.test(f))
      .map((f) => f)
  : [];

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'content.json'), JSON.stringify({ version, ...body }));
writeFileSync(join(outDir, 'audio.json'), JSON.stringify(audio));
writeFileSync(join(outDir, 'words.json'), JSON.stringify(words));
const nItems = Object.keys(items).length;
console.log(
  `Content OK: ${packs.length} packs, ${nItems} items, ${comanda.orders.length} orders, ${numberLines.length} number lines, ${audio.length} audio files (v${version})`,
);
console.log(
  `Word help: ${Object.keys(words.lemmas).length} words, ${Object.keys(words.forms).length} forms, ${Object.keys(words.verbs).length} verb tables`,
);
if (wordWarnings.length) console.log(`  No word help yet for: ${[...new Set(wordWarnings)].slice(0, process.env.WORDS_ALL ? undefined : 40).join(', ')}`);
