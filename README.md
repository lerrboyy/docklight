# DOCKLIGHT — Harbour Crane Arcade

[![Competition](https://make.fun/badge/best-arcade-game-20261201-2000/lerrboyy/docklight/competition.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)
[![Rank](https://make.fun/badge/best-arcade-game-20261201-2000/lerrboyy/docklight/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)
[![Reward](https://make.fun/badge/best-arcade-game-20261201-2000/lerrboyy/docklight/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)

You are the night-shift crane operator at a small harbour. Grab containers off
the conveyor, swing the crane along the quay, and drop them into the hold of a
cargo ship that never stops rocking on the waves. Stack them tight, clear full
rows, survive the wind — and when the typhoon comes, hold the harbour together.

## How to play

Open `game/index.html` in a desktop browser. No network, no install.

- **Move crane:** Left / Right arrows or A / D, or move the mouse
- **Winch (lower / raise the hook):** Up / Down arrows or W / S
- **Grab / drop:** Space or mouse click
- **Slow time:** Shift (if bought in the chandlery)
- **Pause:** P · **Mute:** M · **Restart on game over:** R

## The game

- **6 container types, each a real decision:** timber (safe), steel (heavy,
  wind-proof), glass (worth the most, shatters if dropped from high), fruit
  (spoils in 12s), firework (pops in pairs, clears a 3×3 pocket), ice
  (melts 20s after landing).
- **The hold is a 7-wide grid.** Full rows clear for +100. Three or more of
  the same type in a row pop as a combo. Wind gusts push falling containers;
  the ship rolls on the waves, so the hold sways under the drop point.
- **5 docks, escalating:** Calm Water, Crosswind, Chop, Squall, and the
  Typhoon boss ship every 5th ship — lightning, driving rain, and a drifting
  barge that blocks columns.
- **The chandlery:** between ships, spend coins on 6 permanent upgrades —
  Magnet Hook, Gyro Stabiliser, Slow Time, Spare Hull, Wide Hook, Storm
  Lantern.
- **Lives are hull hearts** (top-right). Dropping a container into the sea or
  shattering glass costs a hull heart. Score is at the top, dock and ship
  number at the top-left, and the game over screen shows the final score.

## Build

`main.ts` (Node 22) builds the entry's deliverables into the output
directory: a copy of the game, the screenshots, and a dossier describing the
entry. It clears only the *contents* of the output directory, never the
directory itself.

```sh
node main.ts
```

## Screenshots

Real renders of the game's own code, under `screenshots/`:

1. Title screen
2. Mid-game, Dock 1 — containers stacking into the hold
3. Typhoon round, Dock 5 — rain, the drifting barge, a busy hold
4. Game over with the final score

## Tech

- Canvas 2D, all art drawn in code — no image files.
- All sound generated with WebAudio oscillators — no audio files.
- No network requests, no accounts, no wallet, no dependencies.

## License

MIT — see [LICENSE](LICENSE).
