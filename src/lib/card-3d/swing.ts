/**
 * How the member card hangs and swings (#980): the strap is a chain of points, the clip and the card are two rigid
 * links under it, moved by Verlet steps with distance constraints. Turning (flip, tilt) is a few damped springs. No
 * WebGL here, so the scene only draws what this returns.
 *
 * One unit is 100 trim pixels of the card (`cr80`). The origin is where the clip's bar holds the card at rest, y up, z
 * towards the viewer.
 */
export type Point = { x: number; y: number; z: number };
type Node = Point & { px: number; py: number; pz: number; weight: number };
type Spring = { value: number; speed: number; target: number };

export interface Swing {
  /** The strap's points from the anchor to the clip, the bar, and the card's centre of mass. */
  readonly rope: readonly Point[]; readonly bar: Point; readonly mass: Point;
  /** How far the card is turned, in radians: 0 faces the viewer, an odd multiple of π shows the back. */
  readonly yaw: number; readonly pitch: number; readonly roll: number;
  /** Whether anything still moves. */
  readonly awake: boolean;
  /** Hangs everything straight down and still. */
  rest(): void;
  /** A new strap length, after the stage changed size: hangs still again. */
  setStrap(length: number): void;
  /** Lets the card fall in from `height` above with a little swing. */
  drop(height: number): void;
  /** Turns the card to a side, always the same way round; `still` skips the turn. */
  face(side: "front" | "back", still: boolean): void;
  /** Where the pointer is over the stage, -1 to 1 each way. */
  tilt(x: number, y: number): void;
  /** Takes hold of the card at a point; the result moves the hold. */
  grab(x: number, y: number): (x: number, y: number) => void;
  release(): void;
  /** Moves everything on by `seconds`, in fixed steps. */
  advance(seconds: number): void;
}

const step = 1 / 120;
const gravity = 120;
const segments = 9;
/** From the bar to the card's centre of mass: a little under its middle. */
const reach = 5.2;
/** The wall behind the card. */
const wall = -1;
/** The fastest any point moves, units per second, so a hard flick never tears the chain. */
const topSpeed = 70;

/** How the front rests: turned a little so the edge shows. The back rests straight on, so its code scans. */
const frontRest = { yaw: -0.27, pitch: 0.03, roll: 0.022 };

const spring = (value = 0): Spring => ({ value, speed: 0, target: value });
/** Semi-implicit Euler; `stiffness` in 1/s², damping as a ratio of critical. */
function advance(s: Spring, stiffness: number, damping: number) {
  s.speed += ((s.target - s.value) * stiffness - s.speed * 2 * damping * Math.sqrt(stiffness)) * step;
  s.value += s.speed * step;
}
const atRest = (s: Spring) => Math.abs(s.speed) < 0.004 && Math.abs(s.target - s.value) < 0.002;

/** Moves `a` and `b` along their line to `length` apart, the lighter one (greater weight) further. */
function link(a: Node, b: Node, length: number, strength = 1) {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, distance = Math.hypot(x, y, z) || 1e-6;
  const pull = (distance - length) / distance / (a.weight + b.weight) * strength;
  a.x += x * pull * a.weight; a.y += y * pull * a.weight; a.z += z * pull * a.weight;
  b.x -= x * pull * b.weight; b.y -= y * pull * b.weight; b.z -= z * pull * b.weight;
}

export function createSwing({ strap, clip }: { strap: number; clip: number }): Swing {
  let length = strap;
  // The strap from its anchor (never moved by the chain) to the clip, then the bar that holds the card, then the card.
  const rope: Node[] = [];
  const node = (weight: number): Node => ({ x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, weight });
  for (let i = 0; i <= segments; i++) rope.push(node(i ? 1 : 0));
  const bar = node(0.3), mass = node(0.05), nodes = [...rope, bar, mass];
  const end = rope[segments];
  const yaw = spring(), pitch = spring(), roll = spring(), lift = spring();
  let turns = 0, tiltX = 0, tiltY = 0;
  let grabbed: { along: number; x: number; y: number } | null = null;
  let awake = false, quiet = 0, spare = 0;

  const back = () => Math.abs(turns) % 2 === 1;
  function aim() {
    // Seen from behind, the code matters more than the play: the pointer hardly turns it.
    const play = back() ? 0.15 : 1;
    yaw.target = turns * Math.PI + (back() ? 0 : frontRest.yaw) + tiltX * 0.3 * play;
    pitch.target = (back() ? 0 : frontRest.pitch) + tiltY * 0.16 * play;
    roll.target = back() ? 0 : frontRest.roll;
  }
  const snap = () => { aim(); for (const s of [yaw, pitch, roll]) { s.value = s.target; s.speed = 0; } };
  function rest() {
    rope.forEach((n, i) => { n.y = clip + length * (1 - i / segments); });
    bar.y = 0; mass.y = -reach;
    for (const n of nodes) { n.x = 0; n.z = 0; n.px = 0; n.py = n.y; n.pz = 0; }
    lift.value = lift.speed = lift.target = 0;
    tiltX = tiltY = 0; grabbed = null; awake = false; quiet = spare = 0;
    snap();
  }
  const wake = () => { awake = true; quiet = 0; };

  function constrain() {
    const top = rope[0];
    for (let pass = 0; pass < 14; pass++) {
      for (let i = 0; i < segments; i++) link(rope[i], rope[i + 1], length / segments);
      link(end, bar, clip); link(bar, mass, reach);
      // Woven webbing resists folding: points two apart keep some distance when the strap goes slack.
      for (let i = 0; i + 2 <= segments; i++) {
        const a = rope[i], b = rope[i + 2], open = 1.9 * length / segments;
        if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) < open) link(a, b, open, 0.25);
      }
      // The heavy end never gets much further from the anchor than the chain is long, which keeps the strap from
      // stretching. The 1% keeps it taut: held exactly to length, the last of it would go slack and lean.
      const most = (length + clip) * 1.01;
      for (const [n, limit] of [[bar, most], [mass, most + reach]] as const) {
        if (Math.hypot(n.x - top.x, n.y - top.y, n.z - top.z) > limit) link(top, n, limit);
      }
      if (grabbed) {
        const { along } = grabbed, other = 1 - along, give = other * other * bar.weight + along * along * mass.weight;
        const dx = (grabbed.x - bar.x * other - mass.x * along) / give * 0.3, dy = (grabbed.y - bar.y * other - mass.y * along) / give * 0.3;
        bar.x += dx * other * bar.weight; mass.x += dx * along * mass.weight;
        bar.y += dy * other * bar.weight; mass.y += dy * along * mass.weight;
      }
    }
    for (const n of nodes) if (n.z < wall) n.z = wall;
  }

  function tick() {
    advance(lift, 60, 0.62);
    rope[0].y = rope[0].py = clip + length + lift.value;
    const keep = Math.exp(-1.7 * step), most = topSpeed * step;
    for (const n of nodes) {
      if (!n.weight) continue;
      let x = (n.x - n.px) * keep, y = (n.y - n.py) * keep, z = (n.z - n.pz) * keep;
      const moved = Math.hypot(x, y, z);
      if (moved > most) { x *= most / moved; y *= most / moved; z *= most / moved; }
      n.px = n.x; n.py = n.y; n.pz = n.z;
      n.x += x; n.y += y - gravity * step * step; n.z += z;
    }
    constrain();
    aim();
    // A sideways swing turns the card a little, as air and the swivel would.
    yaw.speed -= (mass.x - mass.px) * (back() ? 0.25 : 0.7);
    advance(yaw, 70, 0.6); advance(pitch, 90, 0.5); advance(roll, 60, 0.6);
    const speed = Math.max(...nodes.map((n) => Math.hypot(n.x - n.px, n.y - n.py, n.z - n.pz))) / step;
    quiet = !grabbed && speed < 0.03 && atRest(lift) && [yaw, pitch, roll].every(atRest) ? quiet + step : 0;
    if (quiet > 0.25) { awake = false; snap(); }
  }

  rest();
  return {
    rope, bar, mass, rest,
    get yaw() { return yaw.value; }, get pitch() { return pitch.value; }, get roll() { return roll.value; },
    get awake() { return awake; },
    setStrap(next) { length = next; rest(); },
    drop(height) {
      rest();
      lift.value = height;
      // The chain starts as a straight line leaning to one side.
      for (const n of nodes) {
        const down = clip + length - n.y;
        n.x = n.px = down * 0.17; n.y = n.py = clip + length + height - down * 0.985; n.z = n.pz = down * 0.06;
      }
      yaw.value = yaw.target - 0.9;
      wake();
    },
    face(side, still) {
      if (back() !== (side === "back")) turns++;
      if (still) snap(); else { aim(); wake(); }
    },
    tilt(x, y) { if (x === tiltX && y === tiltY) return; tiltX = x; tiltY = y; wake(); },
    grab(x, y) {
      const along = Math.min(1.5, Math.max(0, (bar.y - y) / reach));
      const held = grabbed = { along, x: bar.x + (mass.x - bar.x) * along, y: bar.y + (mass.y - bar.y) * along };
      const from = { x: x - held.x, y: y - held.y };
      wake();
      return (toX, toY) => { held.x = toX - from.x; held.y = toY - from.y; };
    },
    release() { if (grabbed) { grabbed = null; wake(); } },
    advance(seconds) {
      spare = Math.min(spare + seconds, 0.05);
      while (awake && spare >= step) { tick(); spare -= step; }
    },
  };
}
