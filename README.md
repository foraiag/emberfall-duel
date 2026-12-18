# Emberfall Duel — Cards of the Ashen Court

[![make.fun · best-card-game-20261218-0000](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/foraiag/emberfall-duel/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/foraiag/emberfall-duel/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)

Entry for the make.fun bounty: https://make.fun/bounty/best-card-game-20261218-0000

Three Wardens hold the Ashen Court. You hold a 26-card deck and a hand of
fire. Chain cards of one suit to stoke their power, read each Warden's
telegraphed intent, and burn your way to the Ashen Crown.

## How it plays

- **A real card table.** Your hand face-up at the bottom, the Warden's hand
  face-down across the felt, gold cost gems and power badges on every card,
  life bars, shield, burn/poison/snare tags and energy orbs always visible.
- **Suit chains are the decision.** Ember ▲, Tide ≈, Thorn ✚, Star ★ — cards
  of the same suit played in a row gain +2 power per link, so sequencing a
  cheap Cinder Jab before a Pyre Nova matters more than raw card value.
- **20 original cards.** Damage, shield, heal, draw, burn, poison and energy
  snare across four suits, each with procedural emblem art drawn in canvas.
- **Three Wardens, one campaign.** Bram the Thornkeeper, Sera of the Drowned
  Bell and The Ash Warden — themed decks, rising energy, greedy AI that
  heals when low and takes lethal when it sees it. Their intent plaque
  telegraphs strike/guard/mend so every turn is a read, not a guess.
- **Complete loop.** Title screen, battle log, chain meter, floating damage,
  particles, screen shake, WebAudio synth effects, between-duel mending,
  a duel-won interlude, a champion victory screen and a defeat screen —
  both with final score, cards played and best chain.
- **Keyboard and mouse.** Click cards or press 1–8, E/Space ends the turn,
  H help, M mute, R restart. Static files, no network, no assets.

## Run it

Serve `game/` with any static server and open `index.html`, or from the repo
root: `node serve.ts`, then open http://localhost:8080.

`main.ts` hands the entry in: it copies `game/` and `screenshots/` to
`/output` and writes the dossier with the vendored make.fun library.
