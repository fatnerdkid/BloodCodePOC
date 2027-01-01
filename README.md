# Grimdark Clash

A small two-player tactical wargame for the browser, inspired by One Page Rules: Grimdark Future. The rules engine is written in [Blood](https://github.com/anomalyco/blood) and compiled to a 42 KB WebAssembly module. Two players share one screen, or play by message: take a turn, send the code, paste the one that comes back. A code holds the armies, a seed and every order, and the engine replays it. It is packed, not encrypted, so it relies on players being fair.

## Play

Open `web/index.html` in a browser with WebGL 2. Nothing to install or build. Drag turns the table, scroll or pinch zooms.

## Work on it

Needs Blood 0.0.30.

```sh
(cd core && blood test)   # rules tests, random full matches, turn-order model check
./build.sh                # rebuild web/core.js after changing core/
```

| Path | What it is |
|---|---|
| `core/geo.blood` | Fixed-point geometry and the terrain layout |
| `core/turn.blood` | Activation order, model-checked against deadlocks |
| `core/sim.blood` | Units, movement, shooting, melee, morale, scoring, odds |
| `core/wasm.blood` | Functions exported to JavaScript |
| `web/game.js` | Input, panels, dice feed and match flow (no rules) |
| `web/scene.js` | The 3D table: terrain, units, overlays, effects, camera |
| `web/code.js` | Play by message: packs a match into a short code |
| `web/flat.js` | 2D board, used when 3D draws nothing |
| `web/minis.js` | The miniatures |
| `web/models.js`, `web/vendor/` | Bundled CC0 models and three.js, see [CREDITS.md](CREDITS.md) |
| `tools/three-bundle.js` | Entry for rebuilding `web/vendor/three.js` with esbuild |

`apply(match, command, seed)` is deterministic, so a room server can later run the same module and replay a match from its commands and seeds.

## Rule choices the design left open

- 3600 units across 36" makes one unit a hundredth of an inch, not a tenth.
- Three sizes: Skirmish (36", 4 units a side, 3 markers), Battle (48", 6 units, 5 markers), War (60", 8 units, 5 markers). Each side deploys in its own third of the board.
- Skirmish codes start with `GC1`, the original format. `GC2` adds the size and wider fields. New matches use `GC3`, which also marks the rule that units may walk through friends; older codes replay under the old rule.
- Craters give cover and are also difficult ground (at most 6" of movement through them). Otherwise the Spitter Brood's Strider rule would do nothing.
- Moves and charges go straight when they can, else around pillars and bases with up to two bends. The whole walk counts against the allowance. Sight runs along the line between base centres.
- Blast ignores cover, and multiplies hits up to the number of models in the target.
- Shaken units that strike back fight as if Fatigued.
- Tactical Aura is a choice on one shot per round, and the Captain cannot use it on itself.
- After a melee that both units survive, the charger steps back 1".
- The roll-off winner deploys first and takes the first activation.

## Not built yet

Online rooms (Cloudflare Worker and Durable Object), and sound.
