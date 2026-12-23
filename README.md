# TASS

**Totally Accurate Stickman Simulator.** Put red stickmen on one side and blue stickmen on the other, press Fight, and let the physics sort it out. It runs in any modern browser, on phones and computers.

## Play

The game is plain HTML and JavaScript with nothing to build. Browsers won't load modules straight from a folder, so serve it:

```
npm start        # then open http://localhost:8000
```

Any static host works too, GitHub Pages included.

- **Campaign**: 17 battles in two chapters, as Red on a limited supply of ink; spend less for more stars. Chapter 2 adds twists: second waves, a King to protect, holding out against the clock and restricted fighters
- **Sandbox**: any army on either side, up to 200 each
- **Surprise battle**: two random armies, straight to the fight
- **Take over any fighter** mid-battle and swing, shoot and jump yourself

28 fighters, from Runts to a tree-swinging Giant, a Drummer who speeds up nearby friends and a Scribbler who draws more Runts, and 4 battlefields: an open notebook, a hilly meadow, two rulers over a long drop, and a frozen pond with no grip.

## Controls

| | Phone or tablet | Computer |
|---|---|---|
| Place fighters | Tap, or hold and drag to paint | Click, or drag to paint |
| Remove | Eraser button | Right-click, or eraser (`X`) |
| Move the view | One finger | `WASD`, or drag outside the coloured areas |
| Turn and tilt | Twist; two fingers up or down | Right-drag, or `Q` `E` `R` `F` |
| Zoom | Pinch | Wheel, or `+` `-` |
| Pick a fighter | Tap a card | `1`–`8`, `Tab` for the next group |
| Undo, brush size | Buttons | `Z`, `B` |
| Fight, pause, slow motion | Buttons | `Enter`, `Space`, `T` |
| Take over a fighter | Tap them in battle | Click them, or `C` |
| While in control | Stick, drag to look, Attack, Jump | `WASD`, mouse, click, `Space`; `C` lets go |

## How it works

Each stickman is 11 points joined by rigid sticks, plus a point for the end of each weapon, stepped 240 times a second (`src/sim/world.js`). Muscles pull the points towards a pose, and feet step only when the hips drift away from them, so a shoved fighter really does stumble to stay up. A weapon is a capsule tested against each body, and the damage and the shove both come from how fast it is moving where it lands. Hard hits weaken the muscles, and with no muscles you are a ragdoll.

```
src/sim/      physics, fighters, AI, maps, campaign (no browser needed)
src/render/   three.js drawing, scenery, effects, camera
src/main.js   modes, armies and interface
src/input.js  mouse, touch and keyboard
src/audio.js  synthesised sound
test/         headless battles
```

To add a fighter, add an entry to `src/sim/units.js`; to add a swing, add keyframes to `src/sim/poses.js`.

```
npm test          # physics, maps, and a three-star win for every level
npm run balance   # equal-budget round robin between all fighters
```

[three.js](https://threejs.org) r187 is included in `vendor/` under its MIT licence.
