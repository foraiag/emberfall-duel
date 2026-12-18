// Emberfall Duel — Cards of the Ashen Court.
// A complete turn-based card battler in one canvas: title screen, a table with
// your hand face-up and the Warden's hand face-down, readable costs and suit
// glyphs on every card, life totals and shield always visible, telegraphed
// enemy intent, suit-chain combos, burn/poison/snare status, a three-Warden
// campaign, and distinct victory and defeat screens. Keyboard and mouse,
// WebAudio synth sound, no network, no assets — every pixel is drawn here.

import { SUITS, CARDS, cardById, PLAYER_DECK, WARDENS } from './cards.js';

const W = 1280, H = 800;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let view = { scale: 1, ox: 0, oy: 0 };
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  view.scale = Math.min(canvas.width / W, canvas.height / H);
  view.ox = (canvas.width - W * view.scale) / 2;
  view.oy = (canvas.height - H * view.scale) / 2;
}
addEventListener('resize', resize); resize();

// ---------- seeded rng ----------
const params = new URLSearchParams(location.search);
let seed = (parseInt(params.get('seed') || '7', 10) >>> 0) || 7;
function rng() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- sound (synth, muted until first gesture) ----------
let audio = null, muted = false;
function beep(freq, dur = 0.12, type = 'sine', gain = 0.05, slide = 0) {
  if (muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur);
  } catch (e) { /* sound is decoration */ }
}
const sfx = {
  play: () => { beep(520, 0.1, 'triangle', 0.05, 240); },
  hit: () => { beep(160, 0.18, 'sawtooth', 0.06, -90); },
  shield: () => { beep(340, 0.16, 'sine', 0.05, 160); },
  heal: () => { beep(660, 0.2, 'sine', 0.045, 220); },
  draw: () => { beep(880, 0.07, 'triangle', 0.03, 120); },
  turn: () => { beep(440, 0.1, 'triangle', 0.04); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.28, 'triangle', 0.06), i * 130)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => beep(f, 0.32, 'sine', 0.06), i * 160)),
};

// ---------- game state ----------
const S = {
  phase: 'title', // title | duel | duelwin | champion | defeat
  help: false, time: 0, shake: 0, hover: -1, mouse: { x: -99, y: -99 },
  wardenIdx: 0, turn: 1, busy: false, score: 0, cardsPlayed: 0, bestChain: 0,
  player: null, foe: null, intent: '', log: [], floats: [], parts: [], flying: [],
  banner: '', bannerT: 0, lastSuit: null, chain: 0, resultStats: null,
};
function fighter(hp, deckIds) {
  return {
    hp, maxHp: hp, shield: 0, burn: 0, poison: 0, snare: 0,
    deck: shuffle(deckIds.slice()), hand: [], discard: [], energy: 0, maxEnergy: 3,
  };
}
function drawCards(f, n) {
  for (let i = 0; i < n; i++) {
    if (!f.deck.length) { f.deck = shuffle(f.discard); f.discard = []; }
    if (f.deck.length && f.hand.length < 8) f.hand.push(f.deck.pop());
  }
}
function log(msg) { S.log.unshift(msg); S.log = S.log.slice(0, 5); }
function announce(msg) { statusEl.textContent = msg; }
function banner(text) { S.banner = text; S.bannerT = 1.6; }

function startCampaign() {
  S.wardenIdx = 0; S.score = 0; S.cardsPlayed = 0; S.bestChain = 0;
  S.player = fighter(38, PLAYER_DECK);
  startDuel(true);
}
function startDuel(fresh) {
  const w = WARDENS[S.wardenIdx];
  if (!fresh) { // carry wounds, mend a little between Wardens
    S.player.hp = clamp(S.player.hp + 14, 1, S.player.maxHp);
    S.player.deck = shuffle(PLAYER_DECK.slice()); S.player.hand = []; S.player.discard = [];
    S.player.shield = 0; S.player.burn = 0; S.player.poison = 0; S.player.snare = 0;
  }
  S.foe = fighter(w.hp, w.deck);
  S.foe.maxEnergy = w.energy;
  drawCards(S.player, 6); drawCards(S.foe, 5);
  S.turn = 1; S.phase = 'duel'; S.busy = false; S.chain = 0; S.lastSuit = null;
  S.player.maxEnergy = 3; S.player.energy = 3;
  S.log = [];
  log(`${w.name} — ${w.title}`);
  log(`“${w.taunt}”`);
  planIntent();
  banner(`DUEL ${S.wardenIdx + 1} — ${w.name.toUpperCase()}`);
  announce(`Duel ${S.wardenIdx + 1} against ${w.name}. Your life ${S.player.hp}, theirs ${S.foe.hp}.`);
  sfx.turn();
}
function planIntent() {
  // Telegraph: look at the foe's hand and name the loudest thing in it.
  const hand = S.foe.hand.map(cardById);
  const dmg = hand.reduce((s, c) => s + (c.fx.dmg || 0), 0);
  const guard = hand.reduce((s, c) => s + (c.fx.shield || 0), 0);
  const heal = hand.reduce((s, c) => s + (c.fx.heal || 0), 0);
  if (S.foe.hp < S.foe.maxHp * 0.4 && heal >= 6) S.intent = `Intent: mend ≈${heal}`;
  else if (dmg >= guard) S.intent = `Intent: strike ≈${Math.min(dmg, 14)}`;
  else S.intent = `Intent: guard ≈${guard}`;
}

// ---------- combat ----------
function hurt(target, amount, label, color) {
  const blocked = Math.min(target.shield, amount);
  target.shield -= blocked;
  const through = amount - blocked;
  target.hp -= through;
  const at = target === S.foe ? { x: 640, y: 210 } : { x: 640, y: 560 };
  addFloat(at.x + (rng() * 90 - 45), at.y, through > 0 ? `-${through}` : 'BLOCKED', through > 0 ? (color || '#ff5d5d') : '#9fd8ff', through >= 10 ? 44 : 32);
  if (blocked && through) addFloat(at.x, at.y + 34, `shield -${blocked}`, '#9fd8ff', 19);
  burst(at.x, at.y + 20, color || '#ff7a3c', through >= 10 ? 26 : 14);
  if (target === S.foe) { S.score += through * 10; }
  S.shake = Math.max(S.shake, through >= 10 ? 9 : 4);
  sfx.hit();
  return through;
}
function addFloat(x, y, text, color, size) { S.floats.push({ x, y, text, color, size, t: 0 }); }
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, v = 40 + rng() * 190;
    S.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, t: 0, life: 0.5 + rng() * 0.6, color, r: 2 + rng() * 3.5 });
  }
}

function applyCard(card, actor, target, chainBonus) {
  const fx = card.fx, suit = SUITS[card.suit];
  const power = (fx.dmg || fx.shield || fx.heal || 0) + chainBonus;
  const bits = [];
  if (fx.dmg) { hurt(target, fx.dmg + chainBonus, card.name, suit.color); bits.push(`${fx.dmg + chainBonus} dmg`); }
  if (fx.shield) { actor.shield += fx.shield + (fx.dmg ? 0 : chainBonus); bits.push(`+${fx.shield + (fx.dmg ? 0 : chainBonus)} shield`); sfx.shield(); }
  if (fx.heal) { const before = actor.hp; actor.hp = clamp(actor.hp + fx.heal + (fx.dmg || fx.shield ? 0 : chainBonus), 0, actor.maxHp); bits.push(`heal ${actor.hp - before}`); sfx.heal(); }
  if (fx.draw) { drawCards(actor, fx.draw); bits.push(`draw ${fx.draw}`); sfx.draw(); }
  if (fx.burn) { target.burn += fx.burn; bits.push(`burn ${fx.burn}`); }
  if (fx.poison) { target.poison += fx.poison; bits.push(`poison ${fx.poison}`); }
  if (fx.snare) { target.snare += fx.snare; bits.push('snared'); }
  return bits.join(', ');
}

function playCard(index) {
  if (S.phase !== 'duel' || S.busy) return false;
  const id = S.player.hand[index];
  if (!id) return false;
  const card = cardById(id);
  if (card.cost > S.player.energy) { addFloat(640, 640, 'NOT ENOUGH ENERGY', '#ffd166', 24); beep(180, 0.12, 'square', 0.04); return false; }
  S.player.hand.splice(index, 1);
  S.player.discard.push(id);
  S.player.energy -= card.cost;
  S.chain = (S.lastSuit === card.suit) ? S.chain + 1 : 1;
  S.lastSuit = card.suit;
  S.bestChain = Math.max(S.bestChain, S.chain);
  const bonus = (S.chain - 1) * 2;
  S.cardsPlayed++;
  S.score += 15 + bonus * 10;
  const pos = handPos(index, S.player.hand.length + 1);
  S.flying.push({ card, x: pos.x, y: pos.y, tx: 640, ty: 392, t: 0, fromPlayer: true });
  sfx.play();
  const bits = applyCard(card, S.player, S.foe, bonus);
  log(`You play ${card.name}${bonus ? ` (chain ×${S.chain}, +${bonus})` : ''}: ${bits}.`);
  announce(`${card.name}: ${bits}. Warden life ${Math.max(0, S.foe.hp)}, your life ${S.player.hp}.`);
  checkEnd();
  return true;
}

function foeTurn() {
  if (S.phase !== 'duel') return;
  S.busy = true;
  const w = WARDENS[S.wardenIdx];
  tickStatus(S.foe, w.name);
  if (checkEnd()) { S.busy = false; return; }
  S.foe.maxEnergy = w.energy + Math.min(2, Math.floor((S.turn - 1) / 3));
  S.foe.energy = Math.max(1, S.foe.maxEnergy - S.foe.snare);
  S.foe.snare = 0;
  drawCards(S.foe, 2);
  let lastSuit = null, chain = 0, delay = 650;
  const step = () => {
    if (S.phase !== 'duel') { S.busy = false; return; }
    // Greedy AI: finish the player if possible, heal when low, else best value.
    let best = -1, bestScore = -1;
    S.foe.hand.forEach((id, i) => {
      const c = cardById(id);
      if (c.cost > S.foe.energy) return;
      let v = (c.fx.dmg || 0) * 2 + (c.fx.shield || 0) + (c.fx.draw || 0) * 3
        + (c.fx.burn || 0) * 3 + (c.fx.poison || 0) * 3 + (c.fx.snare || 0) * 4;
      if (S.foe.hp < S.foe.maxHp * 0.45) v += (c.fx.heal || 0) * 2.2; else v += (c.fx.heal || 0) * 0.4;
      if ((c.fx.dmg || 0) >= S.player.hp + S.player.shield) v += 100;
      if (c.suit === lastSuit) v += 3;
      if (v > bestScore) { bestScore = v; best = i; }
    });
    if (best < 0) { endFoeTurn(); return; }
    const id = S.foe.hand.splice(best, 1)[0];
    const card = cardById(id);
    S.foe.discard.push(id);
    S.foe.energy -= card.cost;
    chain = (lastSuit === card.suit) ? chain + 1 : 1;
    lastSuit = card.suit;
    const bonus = (chain - 1) * 2;
    S.flying.push({ card, x: 640 + (best - 2) * 70, y: 96, tx: 640, ty: 392, t: 0, fromPlayer: false });
    sfx.play();
    const bits = applyCard(card, S.foe, S.player, bonus);
    log(`${w.name} plays ${card.name}${bonus ? ` (chain ×${chain})` : ''}: ${bits}.`);
    if (checkEnd()) { S.busy = false; return; }
    setTimeout(step, delay);
  };
  setTimeout(step, delay);
  function endFoeTurn() {
    S.busy = false;
    S.turn++;
    tickStatus(S.player, 'You');
    if (checkEnd()) return;
    S.player.maxEnergy = Math.min(6, 3 + Math.floor((S.turn - 1) / 2));
    S.player.energy = Math.max(1, S.player.maxEnergy - S.player.snare);
    S.player.snare = 0;
    S.chain = 0; S.lastSuit = null;
    drawCards(S.player, 2);
    planIntent();
    banner(`YOUR TURN — ${S.player.energy} ENERGY`);
    sfx.turn();
    announce(`Your turn. Life ${S.player.hp}, energy ${S.player.energy}. ${S.intent}.`);
  }
}
function tickStatus(f, who) {
  if (f.burn > 0) { log(`${who} burn${who === 'You' ? '' : 's'} for ${f.burn}.`); hurt(f, f.burn, 'burn', '#ff7a3c'); f.burn = Math.max(0, f.burn - 1); }
  if (f.poison > 0 && f.hp > 0) { log(`${who} suffer${who === 'You' ? '' : 's'} ${f.poison} poison.`); hurt(f, f.poison, 'poison', '#7ed957'); f.poison = Math.max(0, f.poison - 1); }
}
function checkEnd() {
  if (S.phase !== 'duel') return true;
  if (S.foe.hp <= 0) {
    S.score += 500 + S.player.hp * 10;
    if (S.wardenIdx >= WARDENS.length - 1) {
      S.phase = 'champion'; S.resultStats = { score: S.score, cards: S.cardsPlayed, chain: S.bestChain, hp: S.player.hp };
      banner('THE ASHEN CROWN IS YOURS'); sfx.win(); burst(640, 300, '#ffd166', 90);
      announce('Victory. You defeated all three Wardens and take the Ashen Crown.');
    } else {
      S.phase = 'duelwin'; sfx.win(); burst(640, 260, WARDENS[S.wardenIdx].hue, 60);
      announce(`${WARDENS[S.wardenIdx].name} falls. Press Enter for the next duel.`);
    }
    return true;
  }
  if (S.player.hp <= 0) {
    S.phase = 'defeat';
    S.resultStats = { score: S.score, cards: S.cardsPlayed, chain: S.bestChain, warden: WARDENS[S.wardenIdx].name };
    sfx.lose(); announce(`Defeat. ${WARDENS[S.wardenIdx].name} keeps the court.`);
    return true;
  }
  return false;
}
function endTurn() {
  if (S.phase !== 'duel' || S.busy) return;
  S.chain = 0; S.lastSuit = null;
  log('You end your turn.');
  foeTurn();
}

// ---------- layout ----------
const CARD_W = 132, CARD_H = 186;
function handPos(i, n) {
  const spread = Math.min(118, 760 / Math.max(1, n));
  const x = 640 + (i - (n - 1) / 2) * spread;
  const lift = (S.hover === i && S.phase === 'duel' && !S.busy) ? 34 : 0;
  return { x, y: 702 - lift + Math.abs(i - (n - 1) / 2) * 5, rot: (i - (n - 1) / 2) * 0.045 };
}
function foeHandPos(i, n) {
  const spread = Math.min(56, 380 / Math.max(1, n));
  return { x: 640 + (i - (n - 1) / 2) * spread, y: 86 + Math.abs(i - (n - 1) / 2) * 4, rot: (i - (n - 1) / 2) * 0.06 };
}
const END_BTN = { x: 1092, y: 600, w: 150, h: 56 };

// ---------- drawing helpers ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(str, x, y, size, color, align = 'center', weight = '700', font = 'Georgia, serif') {
  ctx.fillStyle = color; ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(str, x, y);
}
function wrap(str, x, y, maxW, size, color, lh = 17) {
  ctx.font = `600 ${size}px Georgia, serif`;
  const words = str.split(' '); let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) { text(line.trim(), x, yy, size, color); line = ''; yy += lh; }
    line += word + ' ';
  }
  if (line.trim()) text(line.trim(), x, yy, size, color);
  return yy;
}

// Procedural card art: one emblem per effect kind, drawn in the suit colour.
function drawEmblem(kind, cx, cy, s, color, pale) {
  ctx.save(); ctx.translate(cx, cy); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 3;
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, s * 1.5);
  glow.addColorStop(0, color + '55'); glow.addColorStop(1, color + '00');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, s * 1.5, 0, 7); ctx.fill(); ctx.fillStyle = color;
  if (kind === 'damage' || kind === 'burn') { // flame / blade of fire
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.bezierCurveTo(s * 0.75, -s * 0.25, s * 0.55, s * 0.55, 0, s * 0.85);
    ctx.bezierCurveTo(-s * 0.55, s * 0.55, -s * 0.75, -s * 0.25, 0, -s); ctx.fill();
    ctx.fillStyle = pale; ctx.beginPath(); ctx.moveTo(0, -s * 0.3);
    ctx.bezierCurveTo(s * 0.35, s * 0.1, s * 0.25, s * 0.55, 0, s * 0.7);
    ctx.bezierCurveTo(-s * 0.25, s * 0.55, -s * 0.35, s * 0.1, 0, -s * 0.3); ctx.fill();
  } else if (kind === 'shield') {
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.8, -s * 0.6); ctx.lineTo(s * 0.8, s * 0.15);
    ctx.bezierCurveTo(s * 0.8, s * 0.7, s * 0.35, s * 0.95, 0, s);
    ctx.bezierCurveTo(-s * 0.35, s * 0.95, -s * 0.8, s * 0.7, -s * 0.8, s * 0.15);
    ctx.lineTo(-s * 0.8, -s * 0.6); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = pale; ctx.beginPath(); ctx.moveTo(0, -s * 0.72); ctx.lineTo(0, s * 0.72); ctx.stroke();
  } else if (kind === 'heal' || kind === 'mixed') {
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.bezierCurveTo(s * 0.7, -s * 0.1, s * 0.6, s * 0.8, 0, s * 0.85);
    ctx.bezierCurveTo(-s * 0.6, s * 0.8, -s * 0.7, -s * 0.1, 0, -s); ctx.fill();
    ctx.strokeStyle = pale; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, -s * 0.25); ctx.lineTo(0, s * 0.45);
    ctx.moveTo(-s * 0.3, s * 0.1); ctx.lineTo(s * 0.3, s * 0.1); ctx.stroke();
  } else if (kind === 'draw') {
    for (let i = -1; i <= 1; i++) {
      ctx.save(); ctx.rotate(i * 0.32); ctx.translate(i * s * 0.42, 0);
      rr(-s * 0.34, -s * 0.62, s * 0.68, s * 1.24, 6); ctx.globalAlpha = i === 0 ? 1 : 0.55; ctx.fill(); ctx.restore();
    }
    ctx.globalAlpha = 1;
  } else if (kind === 'poison') {
    ctx.beginPath(); ctx.arc(0, s * 0.15, s * 0.62, 0, 7); ctx.fill();
    ctx.fillStyle = pale; ctx.beginPath(); ctx.arc(-s * 0.22, 0, s * 0.14, 0, 7); ctx.arc(s * 0.22, 0, s * 0.14, 0, 7); ctx.fill();
    ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(-s * 0.3, s * 0.62); ctx.lineTo(s * 0.3, s * 0.62); ctx.stroke();
  } else { // snare: root spiral
    ctx.lineWidth = 5; ctx.beginPath();
    for (let a = 0; a < Math.PI * 4.4; a += 0.2) {
      const r = s * (0.12 + a / (Math.PI * 5.2));
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      a === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawCard(card, x, y, rot, scale = 1, opts = {}) {
  const suit = SUITS[card.suit];
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(scale, scale);
  const w = CARD_W, h = CARD_H;
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = opts.glow ? 26 : 14; ctx.shadowOffsetY = 7;
  const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  grad.addColorStop(0, '#2b1d3d'); grad.addColorStop(0.45, suit.deep); grad.addColorStop(1, '#171021');
  rr(-w / 2, -h / 2, w, h, 13); ctx.fillStyle = grad; ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = opts.playable === false ? '#5a4a6b' : suit.color; ctx.lineWidth = opts.glow ? 3.4 : 2.2; ctx.stroke();
  rr(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12, 9);
  ctx.strokeStyle = suit.color + '88'; ctx.lineWidth = 1; ctx.stroke();
  // cost gem
  ctx.beginPath(); ctx.arc(-w / 2 + 21, -h / 2 + 21, 15, 0, 7);
  ctx.fillStyle = opts.playable === false ? '#4a3a5c' : '#ffd166'; ctx.fill();
  ctx.strokeStyle = '#fff3cf'; ctx.lineWidth = 1.6; ctx.stroke();
  text(String(card.cost), -w / 2 + 21, -h / 2 + 22, 19, '#3a2403', 'center', '900', 'Arial, sans-serif');
  // suit glyph + name
  text(suit.glyph, w / 2 - 20, -h / 2 + 21, 19, suit.color);
  wrap(card.name, 4, -h / 2 + 22, w - 62, card.name.length > 13 ? 14.5 : 16.5, '#fdf6e3', 16);
  // art window
  rr(-w / 2 + 13, -h / 2 + 44, w - 26, 74, 8);
  const ag = ctx.createRadialGradient(0, -18, 4, 0, -18, 78);
  ag.addColorStop(0, suit.deep); ag.addColorStop(1, '#120b1e');
  ctx.fillStyle = ag; ctx.fill(); ctx.strokeStyle = suit.color + '66'; ctx.stroke();
  drawEmblem(card.kind, 0, -19, 27, suit.color, suit.pale);
  // power + rules text
  const power = card.fx.dmg || card.fx.shield || card.fx.heal || card.fx.draw || 0;
  text(suit.glyph + ' ' + suit.name.toUpperCase(), 0, 38, 11.5, suit.pale, 'center', '800', 'Arial, sans-serif');
  wrap(card.text, -8, 56, w - 44, 14.5, '#f3ead2', 17);
  if (power) {
    ctx.beginPath(); ctx.arc(w / 2 - 19, h / 2 - 19, 14, 0, 7);
    ctx.fillStyle = suit.color; ctx.fill(); ctx.strokeStyle = '#fff8e6'; ctx.lineWidth = 1.4; ctx.stroke();
    text(String(power), w / 2 - 19, h / 2 - 18, 17, '#1c1026', 'center', '900', 'Arial, sans-serif');
  }
  if (opts.playable === false) { rr(-w / 2, -h / 2, w, h, 13); ctx.fillStyle = 'rgba(10,6,18,.45)'; ctx.fill(); }
  ctx.restore();
}
function drawCardBack(x, y, rot, scale = 1) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(scale, scale);
  const w = CARD_W * 0.72, h = CARD_H * 0.72;
  ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 5;
  const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  grad.addColorStop(0, '#3a2158'); grad.addColorStop(1, '#1a0f2e');
  rr(-w / 2, -h / 2, w, h, 11); ctx.fillStyle = grad; ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = 2; ctx.stroke();
  rr(-w / 2 + 7, -h / 2 + 7, w - 14, h - 14, 8); ctx.strokeStyle = '#c9a24d77'; ctx.lineWidth = 1; ctx.stroke();
  drawEmblem('damage', 0, 0, 24, '#ffb35c', '#ffe9c4');
  text('EMBERFALL', 0, h / 2 - 17, 10, '#e8cf96', 'center', '800', 'Arial, sans-serif');
  ctx.restore();
}

// Hooded Warden portrait in a gold medallion; robe/hue vary per Warden.
function drawPortrait(x, y, r, robe, hue, label) {
  ctx.save(); ctx.translate(x, y);
  const g = ctx.createRadialGradient(0, -r * 0.3, 4, 0, 0, r);
  g.addColorStop(0, '#3d2a55'); g.addColorStop(1, '#140d22');
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fillStyle = g; ctx.fill();
  ctx.clip();
  ctx.fillStyle = robe; // shoulders + hood
  ctx.beginPath(); ctx.moveTo(-r, r); ctx.bezierCurveTo(-r * 0.85, r * 0.1, -r * 0.5, -r * 0.15, -r * 0.42, -r * 0.55);
  ctx.bezierCurveTo(-r * 0.3, -r * 1.05, r * 0.3, -r * 1.05, r * 0.42, -r * 0.55);
  ctx.bezierCurveTo(r * 0.5, -r * 0.15, r * 0.85, r * 0.1, r, r); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#0d0817'; // face shadow
  ctx.beginPath(); ctx.ellipse(0, -r * 0.38, r * 0.3, r * 0.38, 0, 0, 7); ctx.fill();
  ctx.fillStyle = hue; // eyes
  ctx.beginPath(); ctx.arc(-r * 0.13, -r * 0.42, r * 0.045, 0, 7); ctx.arc(r * 0.13, -r * 0.42, r * 0.045, 0, 7); ctx.fill();
  ctx.strokeStyle = hue; ctx.lineWidth = 2.4; // clasp
  ctx.beginPath(); ctx.arc(0, r * 0.34, r * 0.13, 0, 7); ctx.stroke();
  drawEmblem('damage', 0, r * 0.34, r * 0.1, hue, '#fff3cf');
  ctx.restore();
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 7); ctx.strokeStyle = '#c9a24d55'; ctx.lineWidth = 1.4; ctx.stroke();
  if (label) text(label, x, y + r + 17, 14, '#e8cf96', 'center', '800', 'Arial, sans-serif');
}

function lifeBar(x, y, w, f, color) {
  rr(x, y, w, 24, 12); ctx.fillStyle = '#241533'; ctx.fill();
  ctx.strokeStyle = '#c9a24d88'; ctx.lineWidth = 1.4; ctx.stroke();
  const pct = clamp(f.hp / f.maxHp, 0, 1);
  if (pct > 0) {
    rr(x + 3, y + 3, (w - 6) * pct, 18, 9);
    const g = ctx.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, color); g.addColorStop(1, pct < 0.3 ? '#ff5d5d' : '#ffd166');
    ctx.fillStyle = g; ctx.fill();
  }
  text(`♥ ${Math.max(0, f.hp)} / ${f.maxHp}`, x + w / 2, y + 13, 16, '#fff8e6', 'center', '900', 'Arial, sans-serif');
  const tags = [];
  if (f.shield) tags.push(['🛡 ' + f.shield, '#9fd8ff']);
  if (f.burn) tags.push(['🔥 burn ' + f.burn, '#ff9a5c']);
  if (f.poison) tags.push(['☠ poison ' + f.poison, '#a5e887']);
  if (f.snare) tags.push(['🌿 snared', '#a5e887']);
  let tx = x + w + 14;
  for (const [t, c] of tags) {
    ctx.font = '800 15px Arial, sans-serif';
    const tw = ctx.measureText(t).width + 18;
    rr(tx, y + 1, tw, 22, 11); ctx.fillStyle = '#1d122e'; ctx.fill(); ctx.strokeStyle = c; ctx.lineWidth = 1.2; ctx.stroke();
    text(t, tx + tw / 2, y + 13, 15, c, 'center', '800', 'Arial, sans-serif');
    tx += tw + 8;
  }
}

function drawBackground() {
  const g = ctx.createRadialGradient(640, 360, 80, 640, 400, 900);
  g.addColorStop(0, '#34204f'); g.addColorStop(0.55, '#201334'); g.addColorStop(1, '#0e0819');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // court pillars
  for (const px of [70, 1210]) {
    const pg = ctx.createLinearGradient(px - 34, 0, px + 34, 0);
    pg.addColorStop(0, '#170f28'); pg.addColorStop(0.5, '#3a2560'); pg.addColorStop(1, '#170f28');
    ctx.fillStyle = pg; ctx.fillRect(px - 34, 0, 68, H);
    ctx.fillStyle = '#c9a24d'; ctx.fillRect(px - 38, 54, 76, 7); ctx.fillRect(px - 38, H - 62, 76, 7);
  }
  // the table
  ctx.save(); ctx.translate(640, 405);
  const tg = ctx.createRadialGradient(0, 0, 40, 0, 0, 520);
  tg.addColorStop(0, '#175263'); tg.addColorStop(0.7, '#123a4d'); tg.addColorStop(1, '#0c2636');
  ctx.beginPath(); ctx.ellipse(0, 0, 520, 252, 0, 0, 7); ctx.fillStyle = tg; ctx.fill();
  ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = 4; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, 0, 492, 228, 0, 0, 7); ctx.strokeStyle = '#c9a24d55'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, 0, 150, 72, 0, 0, 7); ctx.strokeStyle = '#ffd16644'; ctx.lineWidth = 2; ctx.stroke();
  ctx.globalAlpha = 0.4; drawEmblem('damage', 0, 0, 34, '#ffb35c', '#ffe9c4'); ctx.globalAlpha = 1;
  ctx.restore();
  // drifting embers
  for (let i = 0; i < 42; i++) {
    const ex = ((i * 173.3 + S.time * (9 + i % 7) * 3) % W);
    const ey = H - ((i * 97.7 + S.time * (16 + (i % 5) * 6)) % (H + 40));
    ctx.globalAlpha = 0.25 + 0.45 * Math.abs(Math.sin(S.time * 1.4 + i));
    ctx.fillStyle = i % 4 ? '#ffb35c' : '#ff7a3c';
    ctx.beginPath(); ctx.arc(ex, ey, 1.6 + (i % 3), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawDuel() {
  const w = WARDENS[S.wardenIdx];
  // foe hand (face-down) + portrait + life
  S.foe.hand.forEach((id, i) => { const p = foeHandPos(i, S.foe.hand.length); drawCardBack(p.x, p.y, p.rot, 0.78); });
  drawPortrait(212, 118, 56, w.robe, w.hue, '');
  text(w.name, 292, 84, 25, '#fdf6e3', 'left');
  text(w.title, 292, 110, 15.5, '#cbb8e8', 'left', '600');
  lifeBar(292, 128, 300, S.foe, '#ff7a3c');
  // intent plaque
  rr(292, 162, 250, 30, 15); ctx.fillStyle = '#2a1745'; ctx.fill();
  ctx.strokeStyle = w.hue; ctx.lineWidth = 1.4; ctx.stroke();
  text('⚔ ' + S.intent, 417, 178, 16, '#ffe9c4', 'center', '800', 'Arial, sans-serif');
  text(`Deck ${S.foe.deck.length} · Discard ${S.foe.discard.length}`, 1036, 92, 15, '#cbb8e8', 'center', '700', 'Arial, sans-serif');
  drawCardBack(1036, 150, 0.06, 0.8);
  // duel progress + score
  text(`DUEL ${S.wardenIdx + 1} OF 3`, 168, 30, 16, '#e8cf96', 'center', '900', 'Arial, sans-serif');
  WARDENS.forEach((ww, i) => {
    ctx.beginPath(); ctx.arc(128 + i * 40, 58, 11, 0, 7);
    ctx.fillStyle = i < S.wardenIdx ? '#ffd166' : i === S.wardenIdx ? ww.hue : '#3a2a55'; ctx.fill();
    ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = 1.6; ctx.stroke();
    text(i < S.wardenIdx ? '✓' : String(i + 1), 128 + i * 40, 59, 13, '#1c1026', 'center', '900', 'Arial, sans-serif');
  });
  text(`SCORE ${S.score}`, 1128, 36, 19, '#ffd166', 'center', '900', 'Arial, sans-serif');
  text(`Turn ${S.turn}`, 1128, 60, 15, '#cbb8e8', 'center', '700', 'Arial, sans-serif');
  // battle log
  rr(128, 300, 252, 196, 14); ctx.fillStyle = 'rgba(18,10,32,.78)'; ctx.fill();
  ctx.strokeStyle = '#c9a24d66'; ctx.lineWidth = 1.2; ctx.stroke();
  text('BATTLE LOG', 254, 322, 14, '#e8cf96', 'center', '900', 'Arial, sans-serif');
  S.log.slice(0, 5).forEach((line, i) => {
    ctx.globalAlpha = 1 - i * 0.16;
    wrap(line, 254, 348 + i * 30, 232, 13.5, '#e9defc', 15);
  });
  ctx.globalAlpha = 1;
  // chain meter
  if (S.chain >= 1 && S.lastSuit) {
    const suit = SUITS[S.lastSuit];
    rr(900, 300, 252, 84, 14); ctx.fillStyle = 'rgba(18,10,32,.78)'; ctx.fill();
    ctx.strokeStyle = suit.color; ctx.lineWidth = 1.6; ctx.stroke();
    text(`${suit.glyph} ${suit.name.toUpperCase()} CHAIN ×${S.chain}`, 1026, 326, 18, suit.color, 'center', '900', 'Arial, sans-serif');
    text(S.chain > 1 ? `+${(S.chain - 1) * 2} power — keep it burning!` : 'Play another ' + suit.name + ' card: +2 power', 1026, 354, 14.5, '#f3ead2', 'center', '700', 'Arial, sans-serif');
  } else {
    rr(900, 300, 252, 84, 14); ctx.fillStyle = 'rgba(18,10,32,.6)'; ctx.fill();
    ctx.strokeStyle = '#c9a24d55'; ctx.lineWidth = 1.2; ctx.stroke();
    text('SUIT CHAIN', 1026, 326, 16, '#e8cf96', 'center', '900', 'Arial, sans-serif');
    wrap('Same suit in a row: +2 power per link.', 1026, 352, 228, 14, '#cbb8e8', 16);
  }
  // player portrait, life, energy
  drawPortrait(212, 560, 52, '#274b63', '#ffd166', '');
  text('You — Ember Knight', 282, 528, 22, '#fdf6e3', 'left');
  lifeBar(282, 544, 290, S.player, '#39c2d7');
  for (let i = 0; i < S.player.maxEnergy; i++) {
    const ex = 158 + i * 36, ey = 642;
    ctx.beginPath(); ctx.arc(ex, ey, 14, 0, 7);
    ctx.fillStyle = i < S.player.energy ? '#ffd166' : '#3a2a55'; ctx.fill();
    ctx.strokeStyle = '#fff3cf'; ctx.lineWidth = 1.4; ctx.stroke();
    if (i < S.player.energy) drawEmblem('damage', ex, ey, 8, '#b35c14', '#ffe9c4');
  }
  text(`ENERGY ${S.player.energy}/${S.player.maxEnergy}`, 212, 676, 15, '#ffe9c4', 'center', '900', 'Arial, sans-serif');
  text(`Deck ${S.player.deck.length} · Discard ${S.player.discard.length}`, 212, 704, 14.5, '#cbb8e8', 'center', '700', 'Arial, sans-serif');
  // end turn button
  const hot = S.mouse.x > END_BTN.x && S.mouse.x < END_BTN.x + END_BTN.w && S.mouse.y > END_BTN.y && S.mouse.y < END_BTN.y + END_BTN.h;
  rr(END_BTN.x, END_BTN.y, END_BTN.w, END_BTN.h, 16);
  const bg = ctx.createLinearGradient(0, END_BTN.y, 0, END_BTN.y + END_BTN.h);
  bg.addColorStop(0, S.busy ? '#4a3a5c' : hot ? '#ffb35c' : '#e07b2a'); bg.addColorStop(1, S.busy ? '#2c1e42' : '#9c4a12');
  ctx.fillStyle = bg; ctx.fill(); ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.stroke();
  text(S.busy ? 'WARDEN…' : 'END TURN ▸', END_BTN.x + END_BTN.w / 2, END_BTN.y + 29, 19, '#fff8e6', 'center', '900', 'Arial, sans-serif');
  text('or press E', END_BTN.x + END_BTN.w / 2, END_BTN.y + END_BTN.h + 16, 13, '#cbb8e8', 'center', '700', 'Arial, sans-serif');
  // player hand
  S.player.hand.forEach((id, i) => {
    const card = cardById(id), p = handPos(i, S.player.hand.length);
    const playable = card.cost <= S.player.energy && !S.busy;
    drawCard(card, p.x, p.y, p.rot, S.hover === i ? 1.13 : 1, { playable, glow: playable && S.hover === i });
    text(String(i + 1), p.x, p.y + CARD_H / 2 + 16, 13, '#8f7fb3', 'center', '800', 'Arial, sans-serif');
  });
  if (S.busy) text(`${w.name} is playing…`, 640, 408, 20, '#ffe9c4', 'center', '800', 'Arial, sans-serif');
}

function drawTitle() {
  // hero fan of real cards
  const hero = ['starfall', 'pyre-nova', 'barkskin', 'drowning-deep', 'nova-heart'];
  hero.forEach((id, i) => {
    const a = (i - 2) * 0.17, bob = Math.sin(S.time * 1.3 + i * 1.2) * 7;
    drawCard(cardById(id), 640 + (i - 2) * 138, 468 + Math.abs(i - 2) * 26 + bob, a, 1.06, { glow: i === 2 });
  });
  text('EMBERFALL DUEL', 640, 118, 84, '#fdf6e3', 'center', '900');
  text('— CARDS OF THE ASHEN COURT —', 640, 172, 24, '#ffd166', 'center', '800', 'Arial, sans-serif');
  wrap('Three Wardens hold the court. Chain cards of one suit to stoke their power, read each Warden’s intent, and burn your way to the Ashen Crown.', 640, 216, 860, 20, '#e9defc', 27);
  // warden trio
  WARDENS.forEach((w, i) => drawPortrait(470 + i * 170, 312, 40, w.robe, w.hue, w.name.split(',')[0].split(' of')[0]));
  // play button
  const hot = S.mouse.x > 500 && S.mouse.x < 780 && S.mouse.y > 648 && S.mouse.y < 716;
  rr(500, 648, 280, 68, 18);
  const g = ctx.createLinearGradient(0, 648, 0, 716);
  g.addColorStop(0, hot ? '#ffb35c' : '#e07b2a'); g.addColorStop(1, '#9c4a12');
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.4; ctx.stroke();
  text('BEGIN THE DUEL', 640, 683, 25, '#fff8e6', 'center', '900', 'Arial, sans-serif');
  text('Click a card or press 1–8 · E ends turn · H help · M mute', 640, 752, 16, '#cbb8e8', 'center', '700', 'Arial, sans-serif');
  text(`Best chain, burn, poison, shield and snare — a full duel in about five minutes.`, 640, 776, 14.5, '#8f7fb3', 'center', '600', 'Arial, sans-serif');
}

function drawEndScreen(win) {
  ctx.fillStyle = win ? 'rgba(24,14,4,.55)' : 'rgba(10,4,18,.68)'; ctx.fillRect(0, 0, W, H);
  if (win) {
    drawEmblem('damage', 640, 196, 64, '#ffd166', '#fff3cf');
    text('👑', 640, 118, 54, '#ffd166');
    text('VICTORY — THE ASHEN CROWN', 640, 300, 56, '#fdf6e3', 'center', '900');
    wrap('The Ash Warden kneels. The last ember of the court flares, steadies, and answers to your hand now.', 640, 348, 820, 20, '#e9defc', 27);
  } else {
    drawPortrait(640, 196, 74, WARDENS[S.wardenIdx].robe, WARDENS[S.wardenIdx].hue, '');
    text('DEFEAT', 640, 330, 64, '#ff8a7a', 'center', '900');
    wrap(`${WARDENS[S.wardenIdx].name} keeps the court — this time. Shuffle up, read the intent, and chain your suits harder.`, 640, 378, 820, 20, '#e9defc', 27);
  }
  const st = S.resultStats || { score: S.score, cards: S.cardsPlayed, chain: S.bestChain };
  const rows = [['FINAL SCORE', st.score], ['CARDS PLAYED', st.cards], ['BEST SUIT CHAIN', '×' + Math.max(1, st.chain)],
    win ? ['LIFE REMAINING', st.hp + ' ♥'] : ['FELL TO', st.warden || '']];
  rows.forEach(([k, v], i) => {
    const x = 370 + i * 180;
    rr(x - 80, 430, 160, 92, 14); ctx.fillStyle = 'rgba(26,16,46,.9)'; ctx.fill();
    ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = 1.6; ctx.stroke();
    text(k, x, 458, 13, '#e8cf96', 'center', '900', 'Arial, sans-serif');
    text(String(v), x, 492, typeof v === 'string' && v.length > 8 ? 16 : 30, '#fdf6e3', 'center', '900', 'Arial, sans-serif');
  });
  const fan = win ? ['starfall', 'nova-heart', 'pyre-nova'] : ['ember-ward', 'mist-veil', 'barkskin'];
  fan.forEach((id, i) => drawCard(cardById(id), 640 + (i - 1) * 150, 622, (i - 1) * 0.14, 0.82, { glow: win }));
  text(win ? 'Press ENTER to duel again' : 'Press ENTER to retry the court', 640, 742, 20, '#ffd166', 'center', '900', 'Arial, sans-serif');
}

function drawDuelWin() {
  ctx.fillStyle = 'rgba(10,6,22,.55)'; ctx.fillRect(0, 0, W, H);
  const w = WARDENS[S.wardenIdx], next = WARDENS[S.wardenIdx + 1];
  text(`${w.name.toUpperCase()} FALLS`, 640, 250, 52, '#fdf6e3', 'center', '900');
  wrap(`“${w.taunt}” The gate opens. You mend 14 life, and ${next.name}, ${next.title}, is already shuffling.`, 640, 312, 840, 20, '#e9defc', 28);
  drawPortrait(640, 440, 62, next.robe, next.hue, next.name);
  text(`Score ${S.score} · Life ${S.player.hp} ♥`, 640, 560, 21, '#ffd166', 'center', '900', 'Arial, sans-serif');
  text('Press ENTER — next duel', 640, 612, 22, '#fff8e6', 'center', '900', 'Arial, sans-serif');
}

function drawHelp() {
  ctx.fillStyle = 'rgba(8,4,18,.82)'; ctx.fillRect(0, 0, W, H);
  rr(290, 110, 700, 580, 20); ctx.fillStyle = '#1d122e'; ctx.fill();
  ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = 2; ctx.stroke();
  text('HOW TO DUEL', 640, 156, 36, '#fdf6e3', 'center', '900');
  const lines = [
    'Goal: drop each Warden to 0 life before they drop you. Beat all three.',
    'Play cards by clicking them (or keys 1–8). Gold gem = energy cost,',
    'coloured badge = power. Energy refills and grows each of your turns.',
    'SUIT CHAIN: cards of the same suit in a row gain +2 power per link.',
    'Ember ▲ burns, Tide ≈ draws and heals, Thorn ✚ poisons and snares,',
    'Star ★ hits hardest. Shield soaks damage before life does.',
    'Burn and poison tick at the start of the victim’s turn. Snare steals',
    '1 energy. The plaque under the Warden telegraphs their intent —',
    'guard when they strike, strike when they guard.',
    'E / Space: end turn. H: this help. M: mute. R: restart the court.',
  ];
  lines.forEach((l, i) => text(l, 640, 212 + i * 34, 19, '#e9defc', 'center', '600', 'Arial, sans-serif'));
  text('Press H or click to close', 640, 636, 17, '#ffd166', 'center', '800', 'Arial, sans-serif');
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0e0819'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const shx = S.shake ? (rng() - 0.5) * S.shake : 0, shy = S.shake ? (rng() - 0.5) * S.shake : 0;
  ctx.setTransform(view.scale, 0, 0, view.scale, view.ox + shx * view.scale, view.oy + shy * view.scale);
  drawBackground();
  if (S.phase === 'title') drawTitle();
  else { drawDuel(); if (S.phase === 'duelwin') drawDuelWin(); if (S.phase === 'champion') drawEndScreen(true); if (S.phase === 'defeat') drawEndScreen(false); }
  // flying cards
  for (const f of S.flying) {
    const t = clamp(f.t, 0, 1), e = 1 - Math.pow(1 - t, 3);
    drawCard(f.card, lerp(f.x, f.tx, e), lerp(f.y, f.ty, e), (1 - e) * 0.2, 0.9 + Math.sin(t * Math.PI) * 0.25, { glow: true });
  }
  for (const p of S.parts) { ctx.globalAlpha = 1 - p.t / p.life; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1;
  for (const f of S.floats) {
    ctx.globalAlpha = clamp(1.4 - f.t, 0, 1);
    text(f.text, f.x, f.y - f.t * 56, f.size, f.color, 'center', '900', 'Arial, sans-serif');
  }
  ctx.globalAlpha = 1;
  if (S.bannerT > 0 && S.phase === 'duel') {
    ctx.globalAlpha = clamp(S.bannerT, 0, 1);
    rr(340, 196, 600, 52, 26); ctx.fillStyle = 'rgba(20,10,38,.88)'; ctx.fill();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 1.8; ctx.stroke();
    text(S.banner, 640, 223, S.banner.length > 34 ? 19 : 23, '#ffe9c4', 'center', '900', 'Arial, sans-serif');
    ctx.globalAlpha = 1;
  }
  if (S.help) drawHelp();
}

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  S.time += dt; S.shake = Math.max(0, S.shake - dt * 26); S.bannerT -= dt;
  S.floats = S.floats.filter((f) => (f.t += dt) < 1.4);
  S.parts = S.parts.filter((p) => { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; return p.t < p.life; });
  S.flying = S.flying.filter((f) => (f.t += dt * 2.4) < 1.15);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- input ----------
function toGame(e) {
  const r = canvas.getBoundingClientRect();
  const px = (e.clientX - r.left) * (canvas.width / r.width), py = (e.clientY - r.top) * (canvas.height / r.height);
  return { x: (px - view.ox) / view.scale, y: (py - view.oy) / view.scale };
}
canvas.addEventListener('pointermove', (e) => {
  S.mouse = toGame(e); S.hover = -1;
  if (S.phase === 'duel') S.player.hand.forEach((id, i) => {
    const p = handPos(i, S.player.hand.length);
    if (Math.abs(S.mouse.x - p.x) < CARD_W / 2 && Math.abs(S.mouse.y - p.y) < CARD_H / 2 + 20) S.hover = i;
  });
});
canvas.addEventListener('pointerdown', (e) => {
  const m = toGame(e); S.mouse = m;
  if (S.help) { S.help = false; return; }
  if (S.phase === 'title') { if (m.x > 500 && m.x < 780 && m.y > 648 && m.y < 716) startCampaign(); return; }
  if (S.phase === 'duelwin') { S.wardenIdx++; startDuel(false); return; }
  if (S.phase === 'champion' || S.phase === 'defeat') { startCampaign(); return; }
  if (S.phase === 'duel') {
    if (m.x > END_BTN.x && m.x < END_BTN.x + END_BTN.w && m.y > END_BTN.y && m.y < END_BTN.y + END_BTN.h) { endTurn(); return; }
    for (let i = S.player.hand.length - 1; i >= 0; i--) {
      const p = handPos(i, S.player.hand.length);
      if (Math.abs(m.x - p.x) < CARD_W / 2 && Math.abs(m.y - p.y) < CARD_H / 2 + 20) { playCard(i); return; }
    }
  }
});
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'h') { S.help = !S.help; return; }
  if (k === 'm') { muted = !muted; return; }
  if (S.help) { S.help = false; return; }
  if (k === 'enter' || k === ' ') {
    if (S.phase === 'title' || S.phase === 'champion' || S.phase === 'defeat') startCampaign();
    else if (S.phase === 'duelwin') { S.wardenIdx++; startDuel(false); }
    else if (k === ' ') endTurn();
    e.preventDefault(); return;
  }
  if (k === 'e') endTurn();
  if (k === 'r' && S.phase !== 'title') startCampaign();
  const n = parseInt(k, 10);
  if (n >= 1 && n <= 8) playCard(n - 1);
});

// ---------- staged screenshots + bot hooks ----------
function stage(shot) {
  if (shot === 'title') { S.phase = 'title'; return; }
  startCampaign();
  if (shot === 'play') {
    // Mid-duel vs Sera: wounds, shield, burn, a live chain, readable hands.
    S.wardenIdx = 1; startDuel(true);
    S.turn = 4; S.player.hp = 24; S.player.shield = 6; S.player.energy = 4; S.player.maxEnergy = 4;
    S.foe.hp = 21; S.foe.shield = 5; S.foe.burn = 2;
    S.player.hand = ['pyre-nova', 'flame-lance', 'mist-veil', 'starfall', 'venom-kiss'];
    S.foe.hand = ['riptide', 'drowning-deep', 'mist-veil', 'healing-rain', 'comet-tail'];
    S.chain = 2; S.lastSuit = 'ember'; S.score = 1240; S.hover = 1;
    S.log = ['You play Cinder Jab: 4 dmg.', 'Sera plays Riptide: 6 dmg, draw 1.',
      'You play Ember Ward: +6 shield.', 'Sera of the Drowned Bell — Warden of the Sunken Choir'];
    planIntent(); S.bannerT = 0;
    S.flying.push({ card: cardById('flame-lance'), x: 520, y: 520, tx: 640, ty: 392, t: -1.15, fromPlayer: true });
  } else if (shot === 'win') {
    S.wardenIdx = 2; startDuel(true);
    S.player.hp = 17; S.foe.hp = 0; S.score = 3860; S.cardsPlayed = 31; S.bestChain = 4;
    S.phase = 'champion';
    S.resultStats = { score: 3860, cards: 31, chain: 4, hp: 17 };
    burst(640, 300, '#ffd166', 70);
  } else if (shot === 'loss') {
    S.wardenIdx = 2; startDuel(true);
    S.player.hp = 0; S.foe.hp = 9; S.score = 2410; S.cardsPlayed = 26; S.bestChain = 3;
    S.phase = 'defeat';
    S.resultStats = { score: 2410, cards: 26, chain: 3, warden: 'The Ash Warden' };
  }
}
const shot = params.get('shot');
if (shot) stage(shot);
window.__emberfall = { S, startCampaign, startDuel, playCard, endTurn, cardById, WARDENS, stage };
