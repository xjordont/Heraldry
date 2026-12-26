# The board

A battle map in ink on one canvas. It draws a `State`, plays `Ev[]`, shows whatever overlays it is given, and says where somebody tapped. It knows no rules: what is legal, what a move costs, and who has Cover all come from outside as overlay data. There is no Preact in it, and it reads nothing but its arguments.

```ts
import { createBoard } from '../board/index.ts';
import { art, artFor, crop } from '../ui/assets.ts';

const board = createBoard(host, {
  art: { entry: artFor, crop, load: art },
  side: 0,
  onTap: (t) => { if (t.unit < 0) return false; choose(t.unit); return true; },
  onEvent: (ev, i) => log.show(i),
});
board.setState(view);                               // the view of the side that is looking
await board.play(events, { speed: 'normal', after: nextView });
board.setOverlay('reach', { cost: moves.cost, max: moves.max, steps: [6, 12] });
board.destroy();
```

`host` is an element that the board fills, or a `<canvas>` that it takes as it is. Types with their comments are in `types.ts`.

## Methods

| Method | What it does |
|---|---|
| `setState(view)` | Shows a state. While events play it waits until they are done. |
| `play(events, how?)` | Shows events in order. `how` is a speed, or `{ speed, after }`. Resolves after the last one, also after `skip()` and `destroy()`. Calls line up. |
| `skip()`, `playing`, `setSpeed(s)` | Ends the playback at once with everything in its final place, asks whether one runs, and sets the speed (`normal`, `fast`, or `instant`). |
| `setOverlay(name, data or null)`, `clearOverlays(...names)` | See below. |
| `fit()`, `center(at, px?)`, `frame(cells, { min, max })`, `zoom(factor, x?, y?)` | Camera. `px` is CSS pixels a square. |
| `follow(on)` | The player takes the camera by touching the map, and events then leave it alone. `follow(true)` gives it back. |
| `setInsets({ top, right, bottom, left })` | What the interface covers, in CSS pixels. The camera keeps the acting combatant and its targets out of there. The picture itself stays where it is on the screen, unless the whole board shows, which is fitted again. |
| `firm(on)` | Something is chosen: a view of the whole board stays where it is as well. |
| `hitTest(x, y, touch?)`, `toScreen(at)` | From CSS pixels to square, piece, and object, and back. |
| `camera`, `stats()`, `setOptions(o)`, `resize()`, `destroy()` | |

Pass `after` to `play()` whenever there is a state after the events. New combatants, Zones, terrain, and what is carried are read from it, and the board ends exactly there. Without it, the board changes only what the events themselves say.

`onEvent(ev, i)` fires when event `i` is on the board, always in order, so a log and an HP strip can keep step. `onCue` gives moments for sound.

## Overlays

All may show at once. Each has its own ink pattern, and none depends on colour.

| Name | Looks like | Data |
|---|---|---|
| `reach` | dots: solid up to the first of `steps`, then rings, a dashed line at each step, and a solid line round it all; the cost in the corner from 40 px a square | `{ cost, max, steps?, label? }`, straight from a `MoveMap` |
| `path` | solid line with an arrow, its cost at the end, and `!` where `bad` | `{ cells, size?, cost?, bad? }` |
| `range` | thick dashed ring | `{ cells, label? }` |
| `los` | dashed line with a dot at each end; an X where it is blocked; the word Cover | `[{ from, to, blocked?, cover? }]` |
| `cover` | the word Cover, or a small shield below 17 px a square | `{ units?, cells? }` |
| `area` | thick hatching with an outline, darker when `sure` | `{ cells, from?, label?, sure? }` |
| `threat` | a bent blade from the Monster to its target | `[{ from, to }]` |
| `targets` | corners round each one, solid when `picked` | `{ units?, cells?, objects?, picked? }` |
| `forbid` | an X on a square, and the picture of a piece faded inside its outline | `{ units?, cells? }` |
| `deploy` | solid band for yours, thin double band for the rival's | `{ yours?, rival?, both? }` |
| `exits` | arrows that leave the board | `[{ cells, label? }]` |
| `areas`, `marks` | named squares, and words on squares | |
| `dark` | grey with white strokes | Without it, a dark map is dark outside every Zone with `light`. |
| `select`, `cursor` | corners, and a heavy frame | The board moves `cursor` itself. |

## Pieces

Side is shape, never picture: yours has a thick black ring, the rival's a thin double ring, and a Monster a hatched hexagon. Below 40 device pixels or 28 CSS pixels (26 for a large one) a piece holds only its letter or number; above that, its picture. A Resting Monster is pale, with an empty border and `z` or the word. A combatant that has acted is pale with a tick. The one that acts has rays. One condition shows, the worst (`WORST` in `pieces.ts`). Prone lies flat, and Knocked Out has an X. The numeral on the right is height, and the diamond on the left is something carried.

## Input

- One finger or the mouse pans, two fingers pinch, and the wheel zooms at the pointer. `touch-action` is `none` on the canvas only.
- `onTap` returns `true` when it used the tap. Only a tap that nobody used can become a double-tap, which centres the map there. A game that always returns `true` has no double-tap.
- Below 24 px a square, a finger or pen on the ground zooms in to 32 px and chooses nothing. A piece can still be chosen, with some help for a near miss. A mouse is exact and always chooses.
- Arrow keys move a cursor by squares (Shift for five), Enter or Space taps there, `+` and `-` zoom, and Home shows the whole map. `onCursor` is for a live region.
- The small map shows when zoomed in. It can be dragged, and it gives way to whoever acts, is hit, or is selected.

## Pace

`play.ts` turns events into a score of cues, changes, and marks, and is pure. A blow lands 300 ms after it starts, and the next follows after 620 ms, or a little later when the camera has to go to another target or combatant. Monsters that only walk start 110 ms apart and overlap. A Monster Phase with more than two Monsters takes at most 900 ms for each, and never more than 18.5 s, by moving everything closer together. `fast` is 0.4 of the time. Under reduced motion pieces change place at once and strokes stand still; words, dice, and numbers stay.

## How it draws

- `cells.ts` turns a map and its patches into regions and outlines. `terrain.ts` and `marks.ts` turn those into strokes (`pen.ts`), measured in squares and seeded by feature ids, so the same map always gives the same drawing. There are four levels of detail.
- A feature's `art` picks its drawing. A kind that has none is drawn from the rules of its squares, and the unit test names it.
- `tiles.ts` keeps the ground as pictures of 512 pixels at the zoom in use, and a second set with everything on it, so that a pan costs the same whatever lies on the board.
- Pixel density is at most 2. No canvas passes 4096 pixels a side (`checkSize` throws), and the visible one stays under 9 million pixels.
- Nothing is drawn while nothing changes.

## Looking at it

`node tools/board-demo.ts` builds `dist/board-demo.html`, with invented battles on maps of all six Climates, buttons for every overlay, and two playbacks. `window.demo` drives it: `load(id, { heroes, monsters, rival, close, seed })`, `overlay(name, on)`, `play(speed)`, `feats(speed)`, `select(id)`, and `pan(frames)`, which returns frame times. Tests are in `tests/unit/board.test.ts`.
