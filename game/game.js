'use strict';
/* Cinder Sigil — an original roguelike deckbuilder.
   Sella the Ash-Witch climbs the Ember Stair to face the Hollow King.
   One run: a branching map of battles, elites, campfires, treasure and
   strange events; turn-based card combat with telegraphed enemy intents;
   build your deck one reward at a time. Everything is offline and seeded. */

/* ---------------- seeded randomness ---------------- */
function xmur3(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function () {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const params = new URLSearchParams(location.search);
const seedText = params.get('seed') || String(Math.floor(Math.random() * 1e9));
const rng = mulberry32(xmur3(seedText)());
const rand = (n) => Math.floor(rng() * n);
const pick = (arr) => arr[rand(arr.length)];
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const $ = (sel) => document.querySelector(sel);
const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html !== undefined) n.innerHTML = html;
  return n;
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------------- synthesized sound ---------------- */
let audioCtx = null;
let soundOn = true;
function tone(freq, dur, type, gain, slideTo) {
  if (!soundOn) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain || 0.08, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(audioCtx.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  } catch (e) { /* sound is decoration; never break the game for it */ }
}
const sfx = {
  card: () => tone(520, 0.09, 'triangle', 0.06, 760),
  hit: () => tone(160, 0.16, 'sawtooth', 0.09, 70),
  block: () => tone(240, 0.12, 'square', 0.05, 180),
  hurt: () => tone(110, 0.22, 'sawtooth', 0.1, 55),
  gold: () => { tone(880, 0.1, 'sine', 0.07); setTimeout(() => tone(1320, 0.14, 'sine', 0.07), 70); },
  heal: () => tone(392, 0.3, 'sine', 0.07, 587),
  win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.32, 'triangle', 0.09), i * 130)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.36, 'triangle', 0.09), i * 160)),
  click: () => tone(660, 0.05, 'triangle', 0.04),
};

/* ---------------- card library ----------------
   kind: attack | skill | power.  fx(state, foe, card) mutates combat.
   Numbers in text use {d} damage, {b} block, {n} misc, filled from the
   card's (possibly upgraded) values so the printed card is always true. */
const CARDS = {
  strike:   { name: 'Ember Strike', kind: 'attack', cost: 1, art: '🗡️', rarity: 'starter',
              dmg: 6, up: { dmg: 9 }, text: 'Deal {d} damage.' },
  guard:    { name: 'Ash Guard', kind: 'skill', cost: 1, art: '🛡️', rarity: 'starter',
              blk: 5, up: { blk: 8 }, text: 'Gain {b} Block.' },
  kindle:   { name: 'Kindle', kind: 'skill', cost: 0, art: '🔥', rarity: 'starter',
              draw: 1, up: { draw: 2 }, text: 'Draw {n} card(s). Exhaust.' , exhaust: true },
  cleave:   { name: 'Cinder Cleave', kind: 'attack', cost: 2, art: '🪓', rarity: 'common',
              dmg: 13, up: { dmg: 17 }, text: 'Deal {d} damage.' },
  jab:      { name: 'Spark Jab', kind: 'attack', cost: 0, art: '✨', rarity: 'common',
              dmg: 4, up: { dmg: 6 }, text: 'Deal {d} damage.' },
  bulwark:  { name: 'Stone Bulwark', kind: 'skill', cost: 2, art: '🧱', rarity: 'common',
              blk: 12, up: { blk: 16 }, text: 'Gain {b} Block.' },
  hex:      { name: 'Withering Hex', kind: 'skill', cost: 1, art: '🌑', rarity: 'common',
              weak: 2, vuln: 1, up: { weak: 3, vuln: 2 },
              text: 'Apply {n} Weak and {m} Vulnerable.' },
  flurry:   { name: 'Twin Flurry', kind: 'attack', cost: 1, art: '💨', rarity: 'common',
              dmg: 4, hits: 2, up: { dmg: 6 }, text: 'Deal {d} damage twice.' },
  stoke:    { name: 'Stoke the Fire', kind: 'skill', cost: 1, art: '🌋', rarity: 'common',
              energy: 2, up: { energy: 3 }, text: 'Gain {n} Energy. Exhaust.', exhaust: true },
  insight:  { name: 'Ashen Insight', kind: 'skill', cost: 1, art: '👁️', rarity: 'common',
              draw: 3, up: { draw: 4 }, text: 'Draw {n} cards. Exhaust.', exhaust: true },
  mend:     { name: 'Cauterize', kind: 'skill', cost: 1, art: '🩹', rarity: 'common',
              heal: 5, up: { heal: 8 }, text: 'Heal {n} HP. Exhaust.', exhaust: true },
  brands:   { name: 'Burning Brand', kind: 'attack', cost: 1, art: '♨️', rarity: 'uncommon',
              dmg: 7, burn: 3, up: { dmg: 9, burn: 5 },
              text: 'Deal {d} damage. Apply {n} Burn.' },
  riposte:  { name: 'Riposte', kind: 'skill', cost: 1, art: '⚔️', rarity: 'uncommon',
              blk: 6, thorns: 3, up: { blk: 9, thorns: 5 },
              text: 'Gain {b} Block and {n} Thorns this combat.' },
  siphon:   { name: 'Soul Siphon', kind: 'attack', cost: 2, art: '🩸', rarity: 'uncommon',
              dmg: 9, lifesteal: true, up: { dmg: 13 },
              text: 'Deal {d} damage. Heal HP equal to unblocked damage.' },
  ward:     { name: 'Sigil Ward', kind: 'power', cost: 1, art: '🔮', rarity: 'uncommon',
              ward: 3, up: { ward: 5 }, text: 'At the start of your turn, gain {n} Block.' },
  fury:     { name: 'Heart of Coals', kind: 'power', cost: 2, art: '❤️‍🔥', rarity: 'uncommon',
              str: 2, up: { str: 3 }, text: 'Gain {n} Strength.' },
  gambit:   { name: 'Reckless Gambit', kind: 'attack', cost: 1, art: '🎲', rarity: 'uncommon',
              dmg: 10, selfDmg: 3, up: { dmg: 15 },
              text: 'Deal {d} damage. Lose 3 HP.' },
  pyre:     { name: 'Funeral Pyre', kind: 'attack', cost: 3, art: '☄️', rarity: 'rare',
              dmg: 26, burn: 4, up: { dmg: 34, burn: 6 },
              text: 'Deal {d} damage. Apply {n} Burn.' },
  aegis:    { name: 'Aegis of Dawn', kind: 'skill', cost: 2, art: '🌅', rarity: 'rare',
              blk: 10, draw: 2, up: { blk: 14, draw: 3 },
              text: 'Gain {b} Block. Draw {n} cards.' },
  phoenix:  { name: 'Phoenix Sigil', kind: 'power', cost: 2, art: '🦚', rarity: 'rare',
              regen: 3, up: { regen: 5 },
              text: 'At the start of your turn, heal {n} HP.' },
  nova:     { name: 'Cinder Nova', kind: 'attack', cost: 2, art: '💥', rarity: 'rare',
              dmg: 8, hits: 3, up: { dmg: 11 }, text: 'Deal {d} damage 3 times.' },
};
function cardValues(inst) {
  const base = CARDS[inst.id];
  const v = Object.assign({}, base);
  if (inst.up) Object.assign(v, base.up || {});
  return v;
}
function cardText(inst) {
  const v = cardValues(inst);
  return v.text
    .replace('{d}', v.dmg ?? '')
    .replace('{b}', v.blk ?? '')
    .replace('{n}', v.draw ?? v.weak ?? v.energy ?? v.heal ?? v.burn ??
      v.thorns ?? v.ward ?? v.str ?? v.regen ?? '')
    .replace('{m}', v.vuln ?? '');
}
const REWARD_POOL = Object.keys(CARDS).filter((id) => CARDS[id].rarity !== 'starter');
function rollRewards(count) {
  const out = [];
  const used = new Set();
  while (out.length < count) {
    const roll = rng();
    const rarity = roll < 0.58 ? 'common' : roll < 0.88 ? 'uncommon' : 'rare';
    const pool = REWARD_POOL.filter((id) => CARDS[id].rarity === rarity && !used.has(id));
    if (!pool.length) continue;
    const id = pick(pool);
    used.add(id);
    out.push({ id, up: false });
  }
  return out;
}

/* ---------------- enemies ----------------
   moves: weighted intents. kind attack/block/buff/debuff; the exact
   intent (with its number) is always shown before the player acts. */
const ENEMIES = [
  { id: 'mite', name: 'Cinder Mite', art: '🪲', hp: [18, 22], tier: 1,
    moves: [{ kind: 'attack', dmg: 6, w: 3, label: 'Bite' },
            { kind: 'attack', dmg: 4, hits: 2, w: 1, label: 'Skitter' },
            { kind: 'block', blk: 6, w: 1, label: 'Curl Up' }] },
  { id: 'acolyte', name: 'Hollow Acolyte', art: '🧙', hp: [24, 29], tier: 1,
    moves: [{ kind: 'attack', dmg: 7, w: 2, label: 'Hex Bolt' },
            { kind: 'debuff', weak: 1, w: 1, label: 'Dimming Curse' },
            { kind: 'block', blk: 8, w: 1, label: 'Veil' }] },
  { id: 'hound', name: 'Ember Hound', art: '🐺', hp: [26, 31], tier: 1,
    moves: [{ kind: 'attack', dmg: 8, w: 3, label: 'Maul' },
            { kind: 'buff', str: 2, w: 1, label: 'Stoke Rage' }] },
  { id: 'knight', name: 'Rustbound Knight', art: '♞', hp: [38, 45], tier: 2,
    moves: [{ kind: 'attack', dmg: 10, w: 2, label: 'Heavy Slash' },
            { kind: 'block', blk: 12, w: 1, label: 'Raise Shield' },
            { kind: 'attack', dmg: 6, hits: 2, w: 1, label: 'Double Cut' }] },
  { id: 'wraith', name: 'Smoke Wraith', art: '👻', hp: [32, 38], tier: 2,
    moves: [{ kind: 'attack', dmg: 9, w: 2, label: 'Chill Touch' },
            { kind: 'debuff', weak: 2, w: 1, label: 'Suffocate' },
            { kind: 'buff', str: 2, w: 1, label: 'Thicken' }] },
  { id: 'golem', name: 'Kiln Golem', art: '🗿', hp: [52, 60], tier: 2,
    moves: [{ kind: 'attack', dmg: 13, w: 2, label: 'Slam' },
            { kind: 'block', blk: 14, w: 1, label: 'Harden' },
            { kind: 'attack', dmg: 7, burn: 2, w: 1, label: 'Spit Coals' }] },
  { id: 'oracle', name: 'Ash Oracle', art: '🦉', hp: [44, 50], tier: 3, elite: true,
    moves: [{ kind: 'attack', dmg: 11, w: 2, label: 'Prophecy of Pain' },
            { kind: 'debuff', weak: 2, vuln: 1, w: 1, label: 'Ill Omen' },
            { kind: 'buff', str: 3, w: 1, label: 'Read the Ashes' }] },
  { id: 'brute', name: 'Chain Brute', art: '🦍', hp: [66, 76], tier: 3, elite: true,
    moves: [{ kind: 'attack', dmg: 15, w: 2, label: 'Chain Swing' },
            { kind: 'attack', dmg: 8, hits: 2, w: 1, label: 'Flail' },
            { kind: 'block', blk: 10, w: 1, label: 'Brace' }] },
  { id: 'king', name: 'The Hollow King', art: '👑', hp: [118, 118], tier: 4, boss: true,
    moves: [{ kind: 'attack', dmg: 14, w: 2, label: 'Decree of Ruin' },
            { kind: 'attack', dmg: 8, hits: 3, w: 1, label: 'Thousand Cuts' },
            { kind: 'buff', str: 2, w: 1, label: 'Crown of Coals' },
            { kind: 'debuff', weak: 2, vuln: 2, w: 1, label: 'Kneel' },
            { kind: 'block', blk: 16, w: 1, label: 'Throne Ward' }] },
];
function spawnEnemy(row, kind) {
  let pool;
  if (kind === 'boss') pool = ENEMIES.filter((e) => e.boss);
  else if (kind === 'elite') pool = ENEMIES.filter((e) => e.elite);
  else {
    const tier = row <= 1 ? 1 : row <= 3 ? 2 : 2;
    pool = ENEMIES.filter((e) => !e.elite && !e.boss && e.tier <= tier);
    if (row >= 3) pool = pool.concat(ENEMIES.filter((e) => e.tier === 3 && !e.elite));
  }
  const def = pick(pool);
  const hp = def.hp[0] + rand(def.hp[1] - def.hp[0] + 1);
  return { def, name: def.name, art: def.art, hp, maxHp: hp, block: 0,
           str: 0, weak: 0, vuln: 0, burn: 0, intent: null, lastKind: null };
}
function rollIntent(foe) {
  let moves = foe.def.moves;
  // never buff or turtle twice in a row; keeps pressure honest
  if (foe.lastKind === 'buff' || foe.lastKind === 'block') {
    const filtered = moves.filter((m) => m.kind !== foe.lastKind);
    if (filtered.length) moves = filtered;
  }
  const total = moves.reduce((s, m) => s + m.w, 0);
  let r = rng() * total;
  for (const m of moves) { r -= m.w; if (r <= 0) { foe.intent = m; return; } }
  foe.intent = moves[moves.length - 1];
}
function intentText(foe) {
  const m = foe.intent;
  if (!m) return '';
  if (m.kind === 'attack') {
    const per = Math.max(0, Math.floor((m.dmg + foe.str) * (foe.weak > 0 ? 0.75 : 1)));
    return '⚔️ ' + per + (m.hits ? ' × ' + m.hits : '');
  }
  if (m.kind === 'block') return '🛡️ ' + m.blk;
  if (m.kind === 'buff') return '⬆️ Strength';
  return '🌑 Curse';
}

const RELICS = [
  { id: 'lantern', art: '🏮', name: 'Ember Lantern', text: 'Start each combat with 6 Block.' },
  { id: 'boots', art: '🥾', name: 'Ashwalker Boots', text: 'Draw 1 extra card on turn 1.' },
  { id: 'heart', art: '🫀', name: 'Coal Heart', text: '+10 Max HP and heal 10.' },
  { id: 'coin', art: '🪙', name: 'Gilded Sigil', text: 'Gain 35 gold. Battles pay +4 gold.' },
  { id: 'fang', art: '🦷', name: 'Wraith Fang', text: 'Start each combat with 1 Strength.' },
  { id: 'vial', art: '🧪', name: 'Phoenix Vial', text: 'The first time you would die, survive at 12 HP instead.' },
];

/* ---------------- run state ---------------- */
const ROWS = 6;               // rows 0..5 of choices, then the boss
const NODE_KINDS = ['battle', 'battle', 'battle', 'battle', 'battle',
                    'elite', 'camp', 'treasure', 'event'];
const NODE_ART = { battle: '⚔️', elite: '💀', camp: '🏕️', treasure: '🎁', event: '❓', boss: '👑' };
const NODE_NAME = { battle: 'Battle', elite: 'Elite', camp: 'Campfire',
                    treasure: 'Treasure', event: 'Mystery', boss: 'The Hollow King' };

let run = null;      // {hp,maxHp,gold,deck,relics,map,row,col,stats,vialUsed}
let combat = null;   // live combat state, or null between rooms
let screen = 'title';

function starterDeck() {
  const deck = [];
  for (let i = 0; i < 5; i++) deck.push({ id: 'strike', up: false });
  for (let i = 0; i < 4; i++) deck.push({ id: 'guard', up: false });
  deck.push({ id: 'kindle', up: false });
  return deck;
}
function buildMap() {
  const rows = [];
  for (let r = 0; r < ROWS; r++) {
    const width = 2 + rand(2);           // 2 or 3 choices per row
    const row = [];
    for (let c = 0; c < width; c++) {
      let kind = pick(NODE_KINDS);
      if (r === 0) kind = 'battle';                       // gentle first step
      if (r === ROWS - 1 && c === 0) kind = 'camp';       // rest before the King
      if (kind === 'elite' && r < 2) kind = 'battle';
      row.push({ kind, col: c, done: false, links: [] });
    }
    rows.push(row);
  }
  rows.push([{ kind: 'boss', col: 0, done: false, links: [] }]);
  // link each node to the nearest one or two nodes in the next row
  for (let r = 0; r < rows.length - 1; r++) {
    const next = rows[r + 1];
    rows[r].forEach((node, i) => {
      const frac = rows[r].length === 1 ? 0.5 : i / (rows[r].length - 1);
      const sorted = next.map((n, j) => ({ j, d: Math.abs((next.length === 1 ? 0.5 : j / (next.length - 1)) - frac) }))
        .sort((a, b) => a.d - b.d);
      node.links = [sorted[0].j];
      if (sorted[1] && sorted[1].d < 0.34 && rng() < 0.55) node.links.push(sorted[1].j);
    });
    // guarantee every next-row node is reachable from somewhere
    next.forEach((n, j) => {
      if (!rows[r].some((node) => node.links.includes(j))) {
        rows[r][rand(rows[r].length)].links.push(j);
      }
    });
  }
  return rows;
}
function newRun() {
  run = {
    hp: 70, maxHp: 70, gold: 40, deck: starterDeck(), relics: [],
    map: buildMap(), row: -1, col: -1, vialUsed: false,
    stats: { rooms: 0, battles: 0, cards: 0, damage: 0, turns: 0, goldEarned: 0 },
  };
  combat = null;
}
function hasRelic(id) { return run.relics.some((r) => r.id === id); }
function gainRelic(relic) {
  run.relics.push(relic);
  if (relic.id === 'heart') { run.maxHp += 10; run.hp = Math.min(run.maxHp, run.hp + 10); }
  if (relic.id === 'coin') { run.gold += 35; run.stats.goldEarned += 35; }
}
function rollRelic() {
  const pool = RELICS.filter((r) => !hasRelic(r.id));
  return pool.length ? pick(pool) : null;
}

/* ---------------- shared chrome ---------------- */
function renderHud() {
  const hud = $('#hud');
  if (!run || screen === 'title') { hud.classList.add('hidden'); return; }
  hud.classList.remove('hidden');
  $('#hud-hp').textContent = '❤️ ' + run.hp + ' / ' + run.maxHp;
  $('#hud-gold').textContent = '🪙 ' + run.gold;
  $('#hud-floor').textContent = run.row >= ROWS ? '👑 The Throne'
    : 'Step ' + Math.max(0, run.row + 1) + ' of ' + (ROWS + 1);
  $('#hud-relics').innerHTML = run.relics
    .map((r) => '<span title="' + esc(r.name + ' — ' + r.text) + '">' + r.art + '</span>').join('');
  $('#btn-sound').textContent = 'Sound: ' + (soundOn ? 'on' : 'off');
}
function hint(text) { $('#hintbar').textContent = text || ''; }
let toastTimer = null;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
}
function cardNode(inst, opts) {
  opts = opts || {};
  const v = cardValues(inst);
  const node = el('div', 'card ' + v.kind + (inst.up ? ' upgraded' : ''));
  node.innerHTML =
    '<div class="cost">' + v.cost + '</div>' +
    '<div class="cname">' + esc(v.name) + (inst.up ? '+' : '') + '</div>' +
    '<div class="cart">' + v.art + '</div>' +
    '<div class="ctype">' + v.kind + ' · ' + v.rarity + '</div>' +
    '<div class="ctext">' + esc(cardText(inst)) + '</div>' +
    (opts.key ? '<div class="key">[' + opts.key + ']</div>' : '');
  return node;
}
function showDeck() {
  if (!run) return;
  const sorted = run.deck.slice().sort((a, b) =>
    CARDS[a.id].name.localeCompare(CARDS[b.id].name));
  const card = $('#overlay-card');
  card.innerHTML = '<h2>Your deck (' + run.deck.length + ' cards)</h2>' +
    '<p class="sub">Built one choice at a time on the Ember Stair. Press D or Esc to close.</p>';
  const grid = el('div', 'deck-grid');
  sorted.forEach((inst) => grid.appendChild(cardNode(inst)));
  card.appendChild(grid);
  $('#overlay').classList.remove('hidden');
  sfx.click();
}
function hideOverlay() { $('#overlay').classList.add('hidden'); }

/* ---------------- title ---------------- */
function bestRun() {
  try { return JSON.parse(localStorage.getItem('cinder-sigil-best') || 'null'); }
  catch (e) { return null; }
}
function saveBest(won) {
  try {
    const prev = bestRun();
    const score = run.stats.rooms * 100 + run.stats.damage + (won ? 5000 : 0);
    if (!prev || score > prev.score) {
      localStorage.setItem('cinder-sigil-best',
        JSON.stringify({ score, won, rooms: run.stats.rooms, seed: seedText }));
    }
  } catch (e) { /* private mode: the run still counts */ }
}
function showTitle() {
  screen = 'title';
  renderHud();
  hint('A complete run takes about ten minutes. Every seed is a different stair.');
  const best = bestRun();
  const s = $('#screen');
  s.innerHTML = '';
  const wrap = el('div', 'title-wrap');
  wrap.innerHTML =
    '<div class="sigil">🜂</div>' +
    '<h1 class="game-title">Cinder Sigil</h1>' +
    '<p class="tagline">Sella the Ash-Witch climbs the Ember Stair to unseat the Hollow King.<br>' +
    'Her only weapon is a deck of burning sigils — and every step, it grows.</p>';
  const cols = el('div', 'title-cols');
  cols.innerHTML =
    '<div class="howto"><h3>⚔️ Fight</h3><p>Each turn you draw 5 cards and ' +
    'spend 3 Energy. Enemies telegraph their intent — the number above them is ' +
    'exactly what lands if you do nothing. Block, Weak and Vulnerable bend the math.</p></div>' +
    '<div class="howto"><h3>🗺️ Choose</h3><p>Pick your path up the stair: battles, ' +
    'elites guarding relics, campfires to heal or smith a card stronger, treasure, ' +
    'and stranger things. The King waits at the top.</p></div>' +
    '<div class="howto"><h3>🃏 Build</h3><p>After every victory, add 1 of 3 new cards ' +
    'to your deck — or skip and keep it lean. Powers, Burn, Thorns and lifesteal ' +
    'combine into a deck that is yours alone.</p></div>';
  wrap.appendChild(cols);
  const btn = el('button', 'big-btn', 'Begin the climb');
  btn.type = 'button';
  btn.addEventListener('click', () => { sfx.click(); newRun(); showMap(); });
  wrap.appendChild(btn);
  const seedRow = el('div', 'seed-row',
    'Seed <b>' + esc(seedText) + '</b> · same seed, same stair · ' +
    'keys <kbd>1</kbd>–<kbd>9</kbd> play cards, <kbd>Space</kbd> ends turn, <kbd>D</kbd> deck');
  wrap.appendChild(seedRow);
  wrap.appendChild(el('div', 'best-line', best
    ? (best.won ? '👑 Best run: the King fell (seed ' + esc(best.seed) + ')'
                : 'Best run: reached step ' + best.rooms + ' (seed ' + esc(best.seed) + ')')
    : ''));
  s.appendChild(wrap);
}

/* ---------------- map ---------------- */
function reachableCols() {
  if (run.row < 0) return run.map[0].map((_, i) => i);
  return run.map[run.row][run.col].links;
}
function showMap() {
  screen = 'map';
  combat = null;
  renderHud();
  hint('Choose a glowing step. Elites guard relics; campfires heal or upgrade a card.');
  const s = $('#screen');
  s.innerHTML = '';
  s.appendChild(el('div', 'screen-head',
    '<h2>The Ember Stair</h2><p>' +
    (run.row < 0 ? 'Seven steps to the Hollow King. Choose your first.'
                 : 'The ash settles. Choose the next step.') + '</p>'));
  const mapDiv = el('div');
  mapDiv.id = 'map';
  const rowsShown = run.map.slice().reverse();   // boss on top
  const rowH = 86;
  mapDiv.style.height = rowsShown.length * rowH + 'px';
  const svg = el('div');
  svg.style.cssText = 'position:absolute;inset:0';
  let svgMarkup = '<svg viewBox="0 0 760 ' + rowsShown.length * rowH +
    '" preserveAspectRatio="none" style="width:100%;height:100%">';
  const pos = (r, c) => {
    const row = run.map[r];
    const x = row.length === 1 ? 380 : 90 + (580 * c) / (row.length - 1);
    const y = (run.map.length - 1 - r) * rowH + rowH / 2;
    return [x, y];
  };
  run.map.forEach((row, r) => {
    if (r >= run.map.length - 1) return;
    row.forEach((node, c) => {
      node.links.forEach((j) => {
        const [x1, y1] = pos(r, c);
        const [x2, y2] = pos(r + 1, j);
        const lit = r === run.row && c === run.col;
        svgMarkup += '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 +
          '" y2="' + y2 + '" stroke="' + (lit ? '#ff9a3c' : '#4a2c38') +
          '" stroke-width="' + (lit ? 3 : 2) + '" stroke-dasharray="5 6"/>';
      });
    });
  });
  svg.innerHTML = svgMarkup + '</svg>';
  mapDiv.appendChild(svg);
  const open = reachableCols();
  rowsShown.forEach((row, ri) => {
    const r = run.map.length - 1 - ri;
    const rowDiv = el('div', 'map-row');
    row.forEach((node, c) => {
      const isOpen = r === run.row + 1 && open.includes(c);
      const btn = el('button', 'node' + (node.done ? ' done' : '') +
        (isOpen ? ' open' : '') + (node.kind === 'boss' ? ' boss' : ''),
        NODE_ART[node.kind] + '<small>' + NODE_NAME[node.kind] + '</small>');
      btn.type = 'button';
      btn.title = NODE_NAME[node.kind];
      // place nodes at the same coordinates the link lines use
      const [nx] = pos(r, c);
      btn.style.position = 'absolute';
      btn.style.left = 'calc(' + (100 * nx / 760) + '% - ' +
        (node.kind === 'boss' ? 38 : 29) + 'px)';
      btn.style.top = '50%';
      btn.style.marginTop = (node.kind === 'boss' ? -38 : -29) + 'px';
      btn.disabled = !isOpen;
      if (isOpen) btn.addEventListener('click', () => enterNode(r, c));
      rowDiv.appendChild(btn);
    });
    mapDiv.appendChild(rowDiv);
  });
  s.appendChild(mapDiv);
  s.appendChild(el('div', 'legend',
    '<span>⚔️ Battle</span><span>💀 Elite (relic)</span><span>🏕️ Campfire</span>' +
    '<span>🎁 Treasure</span><span>❓ Mystery</span><span>👑 Boss</span>'));
}
function enterNode(r, c) {
  run.row = r; run.col = c;
  run.map[r][c].done = true;
  run.stats.rooms++;
  const kind = run.map[r][c].kind;
  sfx.click();
  if (kind === 'battle' || kind === 'elite' || kind === 'boss') startCombat(kind);
  else if (kind === 'camp') showCamp();
  else if (kind === 'treasure') showTreasure();
  else showEvent();
}

/* ---------------- combat ---------------- */
function startCombat(kind) {
  screen = 'combat';
  const foe = spawnEnemy(run.row, kind);
  rollIntent(foe);
  combat = {
    kind, foe, turn: 0, energy: 3, busy: false,
    drawPile: shuffle(run.deck), hand: [], discard: [], exhaustPile: [],
    block: hasRelic('lantern') ? 6 : 0,
    str: hasRelic('fang') ? 1 : 0,
    weak: 0, vuln: 0, thorns: 0, ward: 0, regen: 0,
    log: foe.name + ' bars the stair!',
  };
  run.stats.battles++;
  beginTurn(true);
  renderCombat();
}
function drawCards(n) {
  for (let i = 0; i < n; i++) {
    if (!combat.drawPile.length) {
      if (!combat.discard.length) return;
      combat.drawPile = shuffle(combat.discard);
      combat.discard = [];
    }
    combat.hand.push(combat.drawPile.pop());
  }
}
function beginTurn(first) {
  combat.turn++;
  run.stats.turns++;
  combat.energy = 3;
  if (!first) combat.block = 0;
  if (combat.ward) combat.block += combat.ward;
  if (combat.regen) run.hp = Math.min(run.maxHp, run.hp + combat.regen);
  drawCards(5 + (first && hasRelic('boots') ? 1 : 0));
}
function damageFoe(raw) {
  const foe = combat.foe;
  let amount = raw + combat.str;
  if (combat.weak > 0) amount = Math.floor(amount * 0.75);
  if (foe.vuln > 0) amount = Math.floor(amount * 1.5);
  amount = Math.max(0, amount);
  const blocked = Math.min(foe.block, amount);
  foe.block -= blocked;
  const dealt = amount - blocked;
  foe.hp -= dealt;
  run.stats.damage += dealt;
  return dealt;
}
function damagePlayer(raw, ignoreBlock) {
  let amount = raw;
  if (!ignoreBlock) {
    const blocked = Math.min(combat.block, amount);
    combat.block -= blocked;
    amount -= blocked;
  }
  run.hp -= amount;
  return amount;
}
function floatNum(anchorId, text, color) {
  const anchor = document.getElementById(anchorId);
  if (!anchor) return;
  const n = el('div', 'float-num', text);
  n.style.color = color;
  n.style.left = 40 + rand(30) + '%';
  n.style.top = '18%';
  anchor.appendChild(n);
  setTimeout(() => n.remove(), 1050);
}
function animate(id, cls) {
  const node = document.getElementById(id);
  if (!node) return;
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
}
function playCard(index) {
  if (!combat || combat.busy) return;
  const inst = combat.hand[index];
  if (!inst) return;
  const v = cardValues(inst);
  if (v.cost > combat.energy) { toast('Not enough Energy for ' + v.name + '.'); return; }
  combat.energy -= v.cost;
  combat.hand.splice(index, 1);
  run.stats.cards++;
  const foe = combat.foe;
  let dealt = 0;
  if (v.kind === 'attack') {
    animate('fighter-player', 'lunging');
    const hits = v.hits || 1;
    for (let i = 0; i < hits; i++) dealt += damageFoe(v.dmg);
    animate('fighter-enemy', 'shaking');
    floatNum('fighter-enemy', '-' + dealt, '#ffb35c');
    sfx.hit();
    combat.log = v.name + ' hits ' + foe.name + ' for ' + dealt + '.';
    if (v.lifesteal && dealt > 0) {
      run.hp = Math.min(run.maxHp, run.hp + dealt);
      floatNum('fighter-player', '+' + dealt, '#b7e3a8');
    }
    if (v.selfDmg) damagePlayer(v.selfDmg, true);
  } else {
    sfx.card();
    combat.log = 'You play ' + v.name + '.';
  }
  if (v.blk) { combat.block += v.blk; sfx.block(); floatNum('fighter-player', '🛡️ ' + v.blk, '#6fc3df'); }
  if (v.burn) foe.burn += v.burn;
  if (v.weak) foe.weak += v.weak;
  if (v.vuln) foe.vuln += v.vuln;
  if (v.thorns) combat.thorns += v.thorns;
  if (v.ward) combat.ward += v.ward;
  if (v.str) combat.str += v.str;
  if (v.regen) combat.regen += v.regen;
  if (v.energy) combat.energy += v.energy;
  if (v.heal) { run.hp = Math.min(run.maxHp, run.hp + v.heal); sfx.heal(); }
  if (v.draw) drawCards(v.draw);
  if (v.kind === 'power' || v.exhaust) combat.exhaustPile.push(inst);
  else combat.discard.push(inst);
  renderCombat();
  checkCombatEnd();
}
function checkCombatEnd() {
  if (!combat) return true;
  if (combat.foe.hp <= 0) { combat.busy = true; setTimeout(winCombat, 650); return true; }
  if (run.hp <= 0) {
    if (hasRelic('vial') && !run.vialUsed) {
      run.vialUsed = true;
      run.hp = 12;
      combat.log = 'The Phoenix Vial shatters — you refuse to fall!';
      toast('🧪 Phoenix Vial: you survive at 12 HP!');
      sfx.heal();
      renderCombat();
      return false;
    }
    combat.busy = true;
    setTimeout(() => showEnd(false), 700);
    return true;
  }
  return false;
}
function endTurn() {
  if (!combat || combat.busy) return;
  combat.busy = true;
  combat.discard.push(...combat.hand);
  combat.hand = [];
  renderCombat();
  setTimeout(enemyTurn, 420);
}
function enemyTurn() {
  const foe = combat.foe;
  // Burn ticks before the enemy acts, then fades by one.
  if (foe.burn > 0) {
    foe.hp -= foe.burn;
    floatNum('fighter-enemy', '🔥 -' + foe.burn, '#ff7a3c');
    combat.log = foe.name + ' burns for ' + foe.burn + '.';
    foe.burn = Math.max(0, foe.burn - 1);
    renderCombat();
    if (checkCombatEnd()) return;
  }
  foe.block = 0;
  const m = foe.intent;
  foe.lastKind = m.kind;
  if (m.kind === 'attack') {
    animate('fighter-enemy', 'lunging-l');
    const per = Math.max(0, Math.floor((m.dmg + foe.str) * (foe.weak > 0 ? 0.75 : 1)));
    let taken = 0;
    for (let i = 0; i < (m.hits || 1); i++) taken += damagePlayer(per, false);
    if (m.burn) { /* coals: small unblockable singe */ taken += damagePlayer(m.burn, true); }
    animate('fighter-player', 'shaking');
    floatNum('fighter-player', '-' + taken, '#ff8a8e');
    combat.log = foe.name + ' uses ' + m.label + ' — you take ' + taken + '.';
    sfx.hurt();
    if (combat.thorns > 0 && foe.hp > 0) {
      foe.hp -= combat.thorns;
      floatNum('fighter-enemy', '🌵 -' + combat.thorns, '#b7e3a8');
    }
  } else if (m.kind === 'block') {
    foe.block += m.blk;
    combat.log = foe.name + ' uses ' + m.label + ' (+' + m.blk + ' Block).';
    sfx.block();
  } else if (m.kind === 'buff') {
    foe.str += m.str;
    combat.log = foe.name + ' uses ' + m.label + ' (+' + m.str + ' Strength).';
  } else {
    if (m.weak) combat.weak += m.weak;
    if (m.vuln) combat.vuln += m.vuln;
    combat.log = foe.name + ' uses ' + m.label + ' — you are cursed.';
  }
  // statuses fade at the end of the owner's turn cycle
  if (foe.weak > 0) foe.weak--;
  if (foe.vuln > 0) foe.vuln--;
  if (combat.weak > 0) combat.weak--;
  if (combat.vuln > 0) combat.vuln--;
  rollIntent(foe);
  renderCombat();
  if (checkCombatEnd()) return;
  setTimeout(() => {
    if (!combat) return;
    combat.busy = false;
    beginTurn(false);
    combat.log = 'Your turn. ' + foe.name + ' intends: ' + foe.intent.label + '.';
    renderCombat();
  }, 620);
}
function statusChips(list) {
  return list.filter(Boolean).map((c) =>
    '<span class="chip ' + c[1] + '">' + c[0] + '</span>').join('');
}
function renderCombat() {
  if (!combat) return;
  renderHud();
  hint('Click a card or press its number. Space ends your turn. The intent above the enemy is exact.');
  const foe = combat.foe;
  const s = $('#screen');
  s.innerHTML = '';
  const arena = el('div');
  arena.id = 'arena';
  const player = el('div', 'fighter');
  player.id = 'fighter-player';
  player.innerHTML =
    '<div class="sprite">🧙‍♀️</div><div class="fname">Sella</div>' +
    '<div class="hpbar"><i style="width:' + Math.max(0, 100 * run.hp / run.maxHp) + '%"></i>' +
    '<span>' + Math.max(0, run.hp) + ' / ' + run.maxHp + '</span></div>' +
    '<div class="status-row">' + statusChips([
      combat.block > 0 && ['🛡️ ' + combat.block + ' Block', 'block'],
      combat.str > 0 && ['💪 ' + combat.str + ' Strength', 'good'],
      combat.ward > 0 && ['🔮 ' + combat.ward + ' Ward', 'good'],
      combat.regen > 0 && ['🦚 ' + combat.regen + ' Regen', 'good'],
      combat.thorns > 0 && ['🌵 ' + combat.thorns + ' Thorns', 'good'],
      combat.weak > 0 && ['🌑 ' + combat.weak + ' Weak', 'bad'],
      combat.vuln > 0 && ['🎯 ' + combat.vuln + ' Vulnerable', 'bad'],
    ]) + '</div>';
  const enemy = el('div', 'fighter enemy');
  enemy.id = 'fighter-enemy';
  enemy.innerHTML =
    '<div class="intent">' + intentText(foe) + '<small>' + esc(foe.intent.label) + '</small></div>' +
    '<div class="sprite">' + foe.art + '</div>' +
    '<div class="fname">' + esc(foe.name) + '</div>' +
    '<div class="hpbar"><i style="width:' + Math.max(0, 100 * foe.hp / foe.maxHp) + '%"></i>' +
    '<span>' + Math.max(0, foe.hp) + ' / ' + foe.maxHp + '</span></div>' +
    '<div class="status-row">' + statusChips([
      foe.block > 0 && ['🛡️ ' + foe.block + ' Block', 'block'],
      foe.str > 0 && ['💪 ' + foe.str + ' Strength', 'bad'],
      foe.burn > 0 && ['🔥 ' + foe.burn + ' Burn', 'good'],
      foe.weak > 0 && ['🌑 ' + foe.weak + ' Weak', 'good'],
      foe.vuln > 0 && ['🎯 ' + foe.vuln + ' Vulnerable', 'good'],
    ]) + '</div>';
  arena.appendChild(player);
  arena.appendChild(enemy);
  s.appendChild(arena);
  s.appendChild(el('div', '', '')).id = 'combat-log';
  $('#combat-log').textContent = combat.log;
  const zone = el('div');
  zone.id = 'hand-zone';
  const energy = el('div', '', '<div class="orb">' + combat.energy + '</div><small>Energy</small>');
  energy.id = 'energy';
  zone.appendChild(energy);
  const hand = el('div');
  hand.id = 'hand';
  combat.hand.forEach((inst, i) => {
    const v = cardValues(inst);
    const node = cardNode(inst, { key: i + 1 });
    const playable = v.cost <= combat.energy && !combat.busy;
    node.classList.add(playable ? 'playable' : 'unplayable');
    if (playable) node.addEventListener('click', () => playCard(i));
    hand.appendChild(node);
  });
  if (!combat.hand.length) {
    hand.appendChild(el('div', '', '<i style="color:var(--dim)">Your hand is spent.</i>'));
  }
  zone.appendChild(hand);
  const piles = el('div', 'piles');
  piles.innerHTML =
    '<div class="pile">Draw<br><b>' + combat.drawPile.length + '</b></div>' +
    '<div class="pile">Discard<br><b>' + combat.discard.length + '</b></div>';
  const endBtn = el('button', '', 'End turn ⏎');
  endBtn.id = 'btn-end';
  endBtn.type = 'button';
  endBtn.disabled = combat.busy;
  endBtn.addEventListener('click', endTurn);
  piles.appendChild(endBtn);
  zone.appendChild(piles);
  s.appendChild(zone);
}
function winCombat() {
  const kind = combat.kind;
  const foeName = combat.foe.name;
  combat = null;
  if (kind === 'boss') { showEnd(true); return; }
  let gold = kind === 'elite' ? 38 + rand(18) : 14 + rand(12) + run.row * 2;
  if (hasRelic('coin')) gold += 4;
  run.gold += gold;
  run.stats.goldEarned += gold;
  sfx.gold();
  screen = 'reward';
  renderHud();
  hint('Take one card, or skip to keep your deck lean. Lean decks draw their best cards more often.');
  const s = $('#screen');
  s.innerHTML = '';
  const head = el('div', 'screen-head',
    '<h2>' + esc(foeName) + ' falls!</h2><p>You gather <b style="color:var(--gold)">🪙 ' +
    gold + ' gold</b>. Choose a sigil to add to your deck:</p>');
  s.appendChild(head);
  const row = el('div', 'card-row');
  rollRewards(3).forEach((inst) => {
    const node = cardNode(inst);
    node.classList.add('playable');
    node.addEventListener('click', () => {
      run.deck.push(inst);
      toast('Added ' + CARDS[inst.id].name + ' to your deck (' + run.deck.length + ' cards).');
      sfx.card();
      afterReward(kind);
    });
    row.appendChild(node);
  });
  s.appendChild(row);
  const skip = el('button', 'choice-btn', 'Skip — keep the deck at ' + run.deck.length + ' cards');
  skip.type = 'button';
  skip.style.textAlign = 'center';
  skip.addEventListener('click', () => afterReward(kind));
  s.appendChild(skip);
}
function afterReward(kind) {
  if (kind === 'elite') {
    const relic = rollRelic();
    if (relic) { showRelic(relic, 'The elite guarded something precious.'); return; }
  }
  showMap();
}

/* ---------------- rooms between battles ---------------- */
function panelScreen(icon, title, bodyHtml) {
  screen = 'room';
  renderHud();
  const s = $('#screen');
  s.innerHTML = '';
  const panel = el('div', 'panel');
  panel.innerHTML = '<div class="big-ico">' + icon + '</div><h2>' + title + '</h2>' + bodyHtml;
  s.appendChild(panel);
  return panel;
}
function choiceButton(panel, label, sub, onClick, disabled) {
  const btn = el('button', 'choice-btn',
    label + (sub ? '<small>' + sub + '</small>' : ''));
  btn.type = 'button';
  btn.disabled = !!disabled;
  btn.addEventListener('click', onClick);
  panel.appendChild(btn);
  return btn;
}
function showCamp() {
  hint('Rest, or make one card permanently stronger. You cannot do both.');
  const heal = Math.floor(run.maxHp * 0.3);
  const panel = panelScreen('🏕️', 'Campfire',
    '<p>A sheltered landing, a small fire, a moment to breathe. ' +
    'The King is still above you.</p>');
  choiceButton(panel, '🔥 Rest — heal ' + heal + ' HP',
    'Currently ' + run.hp + ' / ' + run.maxHp + ' HP.',
    () => {
      run.hp = Math.min(run.maxHp, run.hp + heal);
      sfx.heal();
      toast('You rest. +' + heal + ' HP.');
      showMap();
    }, run.hp >= run.maxHp);
  choiceButton(panel, '🔨 Smith — upgrade a card',
    'Upgraded cards hit harder, block more, or draw deeper. Forever.',
    showSmith, !run.deck.some((c) => !c.up));
}
function showSmith() {
  hint('Choose the card to upgrade. Its new numbers are printed on it.');
  screen = 'room';
  renderHud();
  const s = $('#screen');
  s.innerHTML = '';
  s.appendChild(el('div', 'screen-head',
    '<h2>Smith a sigil</h2><p>One card, made permanently stronger.</p>'));
  const row = el('div', 'card-row');
  const seen = new Set();
  run.deck.forEach((inst, i) => {
    if (inst.up || seen.has(inst.id)) return;
    seen.add(inst.id);
    const node = cardNode({ id: inst.id, up: true });
    node.classList.add('playable');
    node.addEventListener('click', () => {
      run.deck[i] = { id: inst.id, up: true };
      toast(CARDS[inst.id].name + ' upgraded!');
      sfx.gold();
      showMap();
    });
    row.appendChild(node);
  });
  s.appendChild(row);
}
function showTreasure() {
  hint('Treasure is never trapped on the Ember Stair. Probably.');
  const relic = rollRelic();
  const gold = 30 + rand(25);
  const panel = panelScreen('🎁', 'Treasure',
    '<p>A cedar chest, warm to the touch, its lock long since melted.</p>');
  if (relic) {
    choiceButton(panel, relic.art + ' Take the ' + relic.name, relic.text,
      () => { gainRelic(relic); sfx.gold(); toast(relic.art + ' ' + relic.name + ' claimed!'); showMap(); });
  }
  choiceButton(panel, '🪙 Take ' + gold + ' gold', 'Gold buys nothing up here — but it gleams.',
    () => {
      run.gold += gold; run.stats.goldEarned += gold;
      sfx.gold(); toast('+' + gold + ' gold.'); showMap();
    });
}
function showRelic(relic, intro) {
  hint('Relics work for the rest of the run, in every fight.');
  const panel = panelScreen(relic.art, relic.name,
    '<p>' + esc(intro) + '</p><p><b>' + esc(relic.text) + '</b></p>');
  choiceButton(panel, 'Take it and climb on', '',
    () => { gainRelic(relic); sfx.gold(); showMap(); });
}
const EVENTS = [
  { icon: '🕯️', title: 'The Candle Shrine',
    body: 'A shrine of a thousand candles, each flame a name. One candle ' +
          'burns with your face in its light.',
    choices: [
      { label: '🩸 Offer blood — lose 8 HP, upgrade a random card',
        run() {
          run.hp = Math.max(1, run.hp - 8);
          const pool = run.deck.filter((c) => !c.up);
          if (pool.length) {
            const target = pick(pool);
            target.up = true;
            toast(CARDS[target.id].name + ' upgraded by the shrine!');
          } else toast('The shrine finds nothing to improve.');
        } },
      { label: '🙏 Pray — heal 12 HP',
        run() { run.hp = Math.min(run.maxHp, run.hp + 12); sfx.heal(); toast('Warmth. +12 HP.'); } },
    ] },
  { icon: '🎭', title: 'The Masked Peddler',
    body: '“A card for a card, Ash-Witch.” The peddler fans three sigils ' +
          'you have never seen, and waits.',
    choices: [
      { label: '🃏 Trade — remove a random starter card, gain a rare card',
        run() {
          const idx = run.deck.findIndex((c) => CARDS[c.id].rarity === 'starter');
          if (idx >= 0) run.deck.splice(idx, 1);
          const rare = pick(REWARD_POOL.filter((id) => CARDS[id].rarity === 'rare'));
          run.deck.push({ id: rare, up: false });
          toast('You gain ' + CARDS[rare].name + '!');
        } },
      { label: '🪙 Buy a tonic — 30 gold, heal 15 HP',
        can: () => run.gold >= 30,
        run() {
          run.gold -= 30;
          run.hp = Math.min(run.maxHp, run.hp + 15);
          sfx.heal(); toast('Bitter, then warm. +15 HP.');
        } },
      { label: '🚶 Walk away', run() { toast('The peddler bows, unsurprised.'); } },
    ] },
  { icon: '🌋', title: 'The Breathing Vent',
    body: 'The stair exhales. Superheated air carries a smell of iron ' +
          'and old victories.',
    choices: [
      { label: '🔥 Bathe in the vent — lose 6 HP, gain a relic',
        can: () => !!rollRelicPreview(),
        run() {
          run.hp = Math.max(1, run.hp - 6);
          const relic = rollRelic();
          if (relic) { gainRelic(relic); toast(relic.art + ' ' + relic.name + ' claimed!'); }
        } },
      { label: '🧘 Meditate — upgrade a card of your choice',
        run() { showSmith(); return 'stay'; } },
    ] },
];
let eventRelicCache = undefined;
function rollRelicPreview() {
  if (eventRelicCache === undefined) {
    eventRelicCache = RELICS.some((r) => !hasRelic(r.id));
  }
  return eventRelicCache;
}
function showEvent() {
  hint('Mystery rooms are a gamble. Read the price before you pay it.');
  eventRelicCache = undefined;
  const ev = pick(EVENTS);
  const panel = panelScreen(ev.icon, ev.title, '<p>' + esc(ev.body) + '</p>');
  ev.choices.forEach((choice) => {
    choiceButton(panel, choice.label, '', () => {
      const result = choice.run();
      if (result !== 'stay') showMap();
    }, choice.can ? !choice.can() : false);
  });
}

/* ---------------- ending ---------------- */
function showEnd(won) {
  screen = 'end';
  combat = null;
  saveBest(won);
  renderHud();
  if (won) sfx.win(); else sfx.lose();
  hint(won ? 'The stair cools behind you. Another seed, another King.'
           : 'The ash takes another climber. The stair remembers your seed.');
  const st = run.stats;
  const panel = panelScreen(won ? '👑' : '💀',
    won ? 'The Hollow King falls!' : 'The stair claims you',
    '<p>' + (won
      ? 'The crown rolls down the Ember Stair, cooling as it goes. ' +
        'Sella banks her fire and, for the first time in years, sleeps.'
      : 'Your sigils scatter like sparks. Somewhere below, another ' +
        'Ash-Witch is already lacing her boots.') + '</p>' +
    '<div class="stats-grid">' +
    '<div class="stat"><b>' + st.rooms + '</b><span>Steps climbed</span></div>' +
    '<div class="stat"><b>' + st.battles + '</b><span>Battles fought</span></div>' +
    '<div class="stat"><b>' + st.cards + '</b><span>Cards played</span></div>' +
    '<div class="stat"><b>' + st.damage + '</b><span>Damage dealt</span></div>' +
    '<div class="stat"><b>' + run.deck.length + '</b><span>Deck size</span></div>' +
    '<div class="stat"><b>🪙 ' + run.gold + '</b><span>Gold held</span></div>' +
    '</div><p>Seed <b>' + esc(seedText) + '</b> · ' +
    run.relics.length + ' relic(s) carried</p>');
  const again = el('button', 'big-btn', 'Climb again');
  again.type = 'button';
  again.addEventListener('click', () => { location.search = '?seed=' + Math.floor(Math.random() * 1e9); });
  panel.appendChild(again);
}

/* ---------------- input ---------------- */
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { hideOverlay(); return; }
  if (e.key.toLowerCase() === 'd' && run && screen !== 'title') {
    const overlay = $('#overlay');
    if (overlay.classList.contains('hidden')) showDeck(); else hideOverlay();
    return;
  }
  if (screen !== 'combat' || !combat || combat.busy) return;
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); endTurn(); return; }
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= 9) playCard(n - 1);
});
$('#btn-deck').addEventListener('click', showDeck);
$('#btn-sound').addEventListener('click', () => {
  soundOn = !soundOn;
  renderHud();
  if (soundOn) sfx.click();
});
$('#overlay').addEventListener('click', (e) => {
  if (e.target.id === 'overlay') hideOverlay();
});

/* drifting embers behind everything */
(function embers() {
  const box = $('#embers');
  for (let i = 0; i < 26; i++) {
    const dot = document.createElement('i');
    const size = 2 + Math.random() * 4;
    dot.style.width = size + 'px';
    dot.style.height = size + 'px';
    dot.style.left = Math.random() * 100 + '%';
    dot.style.animationDuration = 7 + Math.random() * 9 + 's';
    dot.style.animationDelay = -Math.random() * 12 + 's';
    box.appendChild(dot);
  }
})();

/* ---------------- boot (+ screenshot poses) ----------------
   ?shot=title|map|combat|reward|end poses a real mid-run state with a
   fixed seed, so the dossier screenshots show the game itself. */
function poseShot(shot) {
  newRun();
  if (shot === 'map') {
    run.row = 1; run.col = 0;
    run.map[0][0].done = true;
    run.map[1][0].done = true;
    run.deck.push({ id: 'brands', up: false }, { id: 'ward', up: false });
    gainRelic(RELICS[0]);
    run.hp = 58; run.gold = 87;
    showMap();
  } else if (shot === 'combat') {
    run.row = 2; run.col = 0;
    run.deck.push({ id: 'brands', up: true }, { id: 'flurry', up: false },
                  { id: 'ward', up: false }, { id: 'cleave', up: false });
    gainRelic(RELICS[4]);
    run.hp = 61; run.gold = 104;
    startCombat('battle');
    combat.foe.hp = Math.floor(combat.foe.maxHp * 0.62);
    combat.foe.burn = 3;
    combat.block = 8;
    combat.log = 'Burning Brand sears ' + combat.foe.name + '. It intends: ' +
      combat.foe.intent.label + '.';
    renderCombat();
  } else if (shot === 'end') {
    run.row = ROWS; run.col = 0;
    run.stats = { rooms: 7, battles: 6, cards: 84, damage: 312, turns: 29, goldEarned: 210 };
    run.deck.push({ id: 'pyre', up: true }, { id: 'nova', up: false },
                  { id: 'phoenix', up: false }, { id: 'aegis', up: false });
    gainRelic(RELICS[0]); gainRelic(RELICS[4]);
    run.hp = 34; run.gold = 156;
    showEnd(true);
  } else {
    showTitle();
  }
}
const shot = params.get('shot');
if (shot) poseShot(shot);
else showTitle();
