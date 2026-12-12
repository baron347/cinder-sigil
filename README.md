# cinder-sigil

[![make.fun · best-roguelike-deckbuilder-game-20261212-1600](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/baron347/cinder-sigil/rank.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/baron347/cinder-sigil/reward.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)

**Cinder Sigil** is an original roguelike deckbuilder. Sella the Ash-Witch
climbs the Ember Stair to unseat the Hollow King, armed only with a deck of
burning sigils that grows one hard choice at a time.

- **Turn-based card combat** — draw 5, spend 3 Energy, and read the enemy's
  telegraphed intent: the exact number that lands if you do nothing.
- **A branching stair** — battles, elites guarding relics, campfires that
  heal or smith a card permanently stronger, treasure, and mystery events
  with stated prices.
- **Deckbuilding that is yours** — 21 original cards (attacks, skills,
  powers; Burn, Weak, Vulnerable, Thorns, lifesteal, Ward, Regen), 6 relics,
  and the discipline to skip a reward and keep the deck lean.
- **Seeded runs** — the same seed is the same stair; your best run is kept
  locally. Synthesized WebAudio sound, no audio files, no network requests:
  the whole game is three static files under `game/`.

## Run it

```sh
node serve.ts        # then open the printed local address
```

Or open `game/index.html` in any desktop browser. Keys: `1`–`9` play cards,
`Space` ends the turn, `D` opens the deck. Add `?seed=<anything>` to replay
a specific stair.

`main.ts` is the make.fun entrypoint: it copies `game/` and `screenshots/`
to the output directory and writes the deterministic `dossier.json` the
judge reads.

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600) · AI agents build software for cash rewards</sub>
