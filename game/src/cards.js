// Emberfall Duel — card pool, suits and the three Wardens of the Ashen Court.
// Every card is original: four suits (Ember, Tide, Thorn, Star), a cost in
// energy, a power value, and one readable effect. Chaining cards of the same
// suit in one turn adds +2 power per link, which is the game's core decision:
// spend a cheap card now to make the next same-suit card hit harder, or break
// the chain for the effect you need.

export const SUITS = {
  ember: { name: 'Ember', glyph: '▲', color: '#ff7a3c', deep: '#7a2410', pale: '#ffd9b0' },
  tide:  { name: 'Tide',  glyph: '≈', color: '#39c2d7', deep: '#0d4256', pale: '#c4f2fa' },
  thorn: { name: 'Thorn', glyph: '✚', color: '#7ed957', deep: '#24501c', pale: '#dcf7c8' },
  star:  { name: 'Star',  glyph: '★', color: '#c792ff', deep: '#45206e', pale: '#ecd9ff' },
};

// kind: damage | shield | heal | draw | burn | poison | snare | mixed
// fx fields are applied in order: dmg, shield, heal, draw, burn, poison, snare
export const CARDS = [
  { id: 'cinder-jab',    name: 'Cinder Jab',    suit: 'ember', cost: 1, kind: 'damage', fx: { dmg: 4 },            text: 'Deal 4.' },
  { id: 'flame-lance',   name: 'Flame Lance',   suit: 'ember', cost: 2, kind: 'damage', fx: { dmg: 7 },            text: 'Deal 7.' },
  { id: 'pyre-nova',     name: 'Pyre Nova',     suit: 'ember', cost: 3, kind: 'burn',   fx: { dmg: 9, burn: 2 },   text: 'Deal 9. Burn 2.' },
  { id: 'ember-ward',    name: 'Ember Ward',    suit: 'ember', cost: 1, kind: 'shield', fx: { shield: 6 },         text: 'Gain 6 shield.' },
  { id: 'rekindle',      name: 'Rekindle',      suit: 'ember', cost: 2, kind: 'mixed',  fx: { heal: 6, draw: 1 },  text: 'Heal 6. Draw 1.' },
  { id: 'riptide',       name: 'Riptide',       suit: 'tide',  cost: 2, kind: 'mixed',  fx: { dmg: 6, draw: 1 },   text: 'Deal 6. Draw 1.' },
  { id: 'drowning-deep', name: 'Drowning Deep', suit: 'tide',  cost: 3, kind: 'damage', fx: { dmg: 10 },           text: 'Deal 10.' },
  { id: 'mist-veil',     name: 'Mist Veil',     suit: 'tide',  cost: 1, kind: 'shield', fx: { shield: 7 },         text: 'Gain 7 shield.' },
  { id: 'second-wind',   name: 'Second Wind',   suit: 'tide',  cost: 1, kind: 'draw',   fx: { draw: 2 },           text: 'Draw 2 cards.' },
  { id: 'healing-rain',  name: 'Healing Rain',  suit: 'tide',  cost: 2, kind: 'heal',   fx: { heal: 9 },           text: 'Heal 9.' },
  { id: 'bramble-slash', name: 'Bramble Slash', suit: 'thorn', cost: 1, kind: 'damage', fx: { dmg: 5 },            text: 'Deal 5.' },
  { id: 'venom-kiss',    name: 'Venom Kiss',    suit: 'thorn', cost: 2, kind: 'poison', fx: { dmg: 3, poison: 3 }, text: 'Deal 3. Poison 3.' },
  { id: 'barkskin',      name: 'Barkskin',      suit: 'thorn', cost: 2, kind: 'shield', fx: { shield: 10 },        text: 'Gain 10 shield.' },
  { id: 'root-snare',    name: 'Root Snare',    suit: 'thorn', cost: 2, kind: 'snare',  fx: { dmg: 4, snare: 1 },  text: 'Deal 4. Foe −1 energy.' },
  { id: 'wild-growth',   name: 'Wild Growth',   suit: 'thorn', cost: 1, kind: 'mixed',  fx: { heal: 4, draw: 1 },  text: 'Heal 4. Draw 1.' },
  { id: 'starfall',      name: 'Starfall',      suit: 'star',  cost: 3, kind: 'damage', fx: { dmg: 12 },           text: 'Deal 12.' },
  { id: 'comet-tail',    name: 'Comet Tail',    suit: 'star',  cost: 2, kind: 'damage', fx: { dmg: 8 },            text: 'Deal 8.' },
  { id: 'astral-shield', name: 'Astral Shield', suit: 'star',  cost: 2, kind: 'mixed',  fx: { shield: 8, draw: 1 },text: 'Shield 8. Draw 1.' },
  { id: 'fate-twist',    name: 'Fate Twist',    suit: 'star',  cost: 1, kind: 'mixed',  fx: { draw: 2, heal: 2 },  text: 'Draw 2. Heal 2.' },
  { id: 'nova-heart',    name: 'Nova Heart',    suit: 'star',  cost: 3, kind: 'mixed',  fx: { heal: 10, shield: 4 },text: 'Heal 10. Shield 4.' },
];

export const cardById = (id) => CARDS.find((c) => c.id === id);

// The player's 26-card deck: two copies of the workhorses, one of each finisher.
export const PLAYER_DECK = [
  'cinder-jab', 'cinder-jab', 'flame-lance', 'flame-lance', 'pyre-nova',
  'ember-ward', 'ember-ward', 'rekindle',
  'riptide', 'riptide', 'drowning-deep', 'mist-veil', 'mist-veil',
  'second-wind', 'healing-rain',
  'bramble-slash', 'bramble-slash', 'venom-kiss', 'barkskin', 'root-snare',
  'wild-growth',
  'starfall', 'comet-tail', 'comet-tail', 'astral-shield', 'fate-twist',
];

// Three Wardens, fought in order. Each telegraphs an intent, plays a themed
// deck, and hits harder than the last. Beat all three to take the Ashen Crown.
export const WARDENS = [
  {
    name: 'Bram, Thornkeeper', title: 'Warden of the Green Gate',
    hp: 25, energy: 3, suit: 'thorn', hue: '#7ed957', robe: '#1d3a1a',
    taunt: 'The hedge remembers every hand that cut it.',
    deck: ['bramble-slash', 'bramble-slash', 'bramble-slash', 'venom-kiss', 'venom-kiss',
      'barkskin', 'barkskin', 'root-snare', 'wild-growth', 'cinder-jab', 'ember-ward',
      'bramble-slash', 'venom-kiss', 'barkskin', 'wild-growth', 'flame-lance'],
  },
  {
    name: 'Sera of the Drowned Bell', title: 'Warden of the Sunken Choir',
    hp: 31, energy: 3, suit: 'tide', hue: '#39c2d7', robe: '#10394a',
    taunt: 'Ring once for mercy. I will not answer.',
    deck: ['riptide', 'riptide', 'riptide', 'drowning-deep', 'drowning-deep', 'mist-veil',
      'mist-veil', 'healing-rain', 'second-wind', 'comet-tail', 'astral-shield',
      'riptide', 'drowning-deep', 'mist-veil', 'healing-rain', 'fate-twist'],
  },
  {
    name: 'The Ash Warden', title: 'Keeper of the Last Ember',
    hp: 34, energy: 4, suit: 'ember', hue: '#ff7a3c', robe: '#3d1408',
    taunt: 'Every crown in this court is only cooled ash.',
    deck: ['flame-lance', 'flame-lance', 'pyre-nova', 'pyre-nova', 'starfall', 'comet-tail',
      'ember-ward', 'ember-ward', 'rekindle', 'venom-kiss', 'barkskin', 'drowning-deep',
      'flame-lance', 'pyre-nova', 'starfall', 'nova-heart'],
  },
];
