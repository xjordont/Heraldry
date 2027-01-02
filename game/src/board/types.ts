// What the board offers to the rest of the game. It knows how things look, never what is legal.
import type { Ev, Obj, Side, Sq, State, Uid, Unit } from '../engine/types.ts';

/** Where the board gets its pictures. src/ui/assets.ts fits: `{ entry: artFor, crop, load: art }`. */
export interface ArtSource {
  /** Picture of a game entry ('mon.dire-wolf', 'hero.basic.ironscar'), if the book has one. */
  entry(id: string): string | undefined;
  /** The square of a picture to show in a piece. `art` is the picture that holds it, and `flip` shows it the other way round. */
  crop(id: string): { art: string; x: number; y: number; s: number; flip?: boolean };
  /** The board draws the picture at once and keeps none of them. */
  load(art: string): Promise<CanvasImageSource>;
}

export type Speed = 'normal' | 'fast' | 'instant';

export interface Tap {
  /** Square under the finger or the cursor. -1 outside the board. */
  sq: Sq;
  /** Combatant, or -1. Fingers get some help: a piece is never smaller than 40 CSS pixels to a touch. */
  unit: Uid;
  /** Id of the object there, or -1. */
  obj: number;
  /** CSS pixels from the board's top left. */
  x: number;
  y: number;
  by: 'touch' | 'mouse' | 'pen' | 'key';
}

export interface BoardOptions {
  /** The letters and numbers of the squares at the edge of the map. On, unless it is false. */
  names?: boolean;
  /** The most HP somebody can have now. Without it, the base number of the profile counts. */
  maxHp?: (u: Unit) => number;
  art?: ArtSource;
  /** The side whose pieces are "yours". Default 0. */
  side?: Side;
  /** No travel, shake, or ink splashes: pieces change place at once, and words and numbers still show. Default: what the system asks for. */
  reducedMotion?: boolean;
  /** The names of rounds and phases over the map. On, unless it is false. */
  banners?: boolean;
  /** Letters or number on a piece. Default: the number at the end of its name, otherwise its first letter. */
  label?(u: Unit): string;
  /** Entry of the picture for a piece. Default: its portrait, its class, or its Monster entry. */
  picture?(u: Unit): string | undefined;
  /** Return true when the tap was used. Only a tap that nobody used can become a double-tap that centres the map. */
  onTap?(t: Tap): boolean | void;
  /** The mouse is over another square, or has left (-1). A help for mouse users, never the only way to anything. */
  onHover?(t: Tap): void;
  /** The keyboard cursor moved. Say what is there in a live region. */
  onCursor?(t: Tap): void;
  /** The view changed. `taken` is true while the player holds the camera, and events no longer move it. */
  onCamera?(v: CameraView): void;
  /** The event with this place in the list is now on the board. The log and the HP strip can follow it. */
  onEvent?(ev: Ev, i: number): void;
  /** Moments for sound. */
  onCue?(cue: Sound): void;
  /** Accessible name. Default 'Battle map'. */
  name?: string;
  /** Small map when zoomed in. Default true. */
  overview?: boolean;
}
export type Sound = 'step' | 'slide' | 'swing' | 'shot' | 'spell' | 'hit' | 'crit' | 'block' | 'dice' | 'ko' | 'death' | 'wake' | 'heal' | 'summon' | 'round';

export interface CameraView {
  /** Middle of the view, in squares. */
  x: number;
  y: number;
  /** CSS pixels a square. */
  px: number;
  taken: boolean;
  /** False while it is on its way somewhere: what can be seen now may soon be out of view. */
  still: boolean;
}

/** Data of each overlay. They can all show at once: each has its own ink pattern. */
export interface Overlays {
  /** Squares that can be reached. Takes a MoveMap as it is. `steps`: costs where a line is drawn, such as the end of each AP. */
  reach: { cost: ArrayLike<number>; max: number; steps?: number[]; label?: string };
  /** Way of a move, square by square, from the start. `cost` is printed at its end. `bad`: indexes of steps that carry a risk. */
  path: { cells: Sq[]; size?: number; cost?: string; bad?: number[] };
  /** Squares within a distance. */
  range: { cells: Sq[]; label?: string };
  /** Lines of Sight, from middle to middle of squares or combatants. `blocked`: the square that stops it. */
  los: LosLine[];
  /** Combatants or squares that have Cover. */
  cover: { units?: Uid[]; cells?: Sq[] };
  /** Squares of an area. `from`: where it starts. `sure` false while it can still be moved. */
  /** `units`: who stands in it. */
  area: { cells: Sq[]; from?: Sq; label?: string; sure?: boolean; units?: Uid[] };
  /** Who threatens whom. */
  threat: { from: Uid; to: Uid }[];
  /** What can be chosen, and what has been. */
  targets: { units?: Uid[]; cells?: Sq[]; objects?: number[]; picked?: (Uid | { sq: Sq })[] };
  /** What cannot be chosen. */
  forbid: { units?: Uid[]; cells?: Sq[] };
  /** Deployment zones: `yours` has a solid band, `rival` a thin double band, `both` a chain of the two. */
  deploy: { yours?: Sq[]; rival?: Sq[]; both?: Sq[] };
  /** Exit squares, with arrows that leave the board. */
  exits: { cells: Sq[]; label?: string }[];
  /** Objective areas and other named squares. */
  areas: { cells: Sq[]; label: string }[];
  /** Numbers or words on squares. */
  marks: { sq: Sq; text: string }[];
  /** Darkness. Without this the board darkens a dark map outside every Zone that gives light. */
  dark: { cells: Sq[]; magical?: Sq[] };
  /** The selected combatant. */
  select: Uid;
  /** The keyboard cursor. The board sets it itself when a key is pressed. */
  cursor: Sq;
}
export interface LosLine { from: Uid | { sq: Sq }; to: Uid | { sq: Sq }; blocked?: Sq | boolean; cover?: boolean }
export type OverlayName = keyof Overlays;

export interface PlayOptions {
  speed?: Speed;
  /** The state after the events. New combatants, Zones, and terrain come from it, and the board ends exactly there. */
  after?: State;
}

export interface Board {
  /** Shows a state. Pass the view of the side that is looking. During play() it waits until the events are done. */
  setState(view: State): void;
  /** Shows events one after the other. Resolves when the last has been shown, also after skip(). Calls line up. */
  play(events: readonly Ev[], how?: Speed | PlayOptions): Promise<void>;
  /** Ends everything that is playing at once. */
  skip(): void;
  readonly playing: boolean;
  /** Changes the speed, also while playing. */
  setSpeed(speed: Speed): void;

  setOverlay<K extends OverlayName>(name: K, data: Overlays[K] | null): void;
  clearOverlays(...names: OverlayName[]): void;

  readonly camera: CameraView;
  /** Shows the whole board. */
  fit(animate?: boolean): void;
  /** Puts a square or combatant in the middle, and zooms in to at least `px` when given. */
  center(at: Uid | { sq: Sq }, px?: number, animate?: boolean): void;
  /** Puts all these squares in view. `min`: do not go below this many CSS pixels a square (28 to choose in). `max`: nor above. */
  frame(cells: readonly Sq[], o?: { min?: number; /** Those who have to be known by their faces, should there be no room for all. */ core?: readonly Sq[]; max?: number; animate?: boolean }): void;
  /** Zooms by a factor about a point (CSS pixels), or about the middle. */
  zoom(factor: number, x?: number, y?: number): void;
  /** Lets events move the camera again after the player took it, or stops them. */
  follow(on: boolean): void;
  /** Something is chosen on the map: even a view of the whole board then keeps its place when its size or its insets change. */
  firm(on: boolean): void;
  /** Parts of the canvas that something else covers, in CSS pixels. The picture stays where it is on the screen, unless it shows the whole board, which is fitted again. */
  setInsets(i: { top?: number; right?: number; bottom?: number; left?: number }): void;

  hitTest(x: number, y: number, touch?: boolean): Tap;
  /** Rectangle of a combatant or square, in CSS pixels from the board's top left. */
  toScreen(at: Uid | { sq: Sq }): { x: number; y: number; w: number; h: number };

  setOptions(o: Partial<BoardOptions>): void;
  /** Call it if the host changes size without a ResizeObserver noticing. */
  resize(): void;
  /** Frame times in milliseconds and what is held in memory. */
  stats(): BoardStats;
  destroy(): void;
}
export interface BoardStats { frames: number; draw: number[]; tiles: number; sprites: number; canvas: [number, number]; density: number; k: number }
export type { Obj };
