// Works out how the map is drawn: where every room, name, icon and the robot go. No drawing and no page here.
// All in pixels, so gaps, names and icons keep their size whatever the map's size. Done when the window opens or changes size.
import type { MapConfig, Point } from './robot';

export interface Room { name: string; icon: string; color: string; segment?: number; points: Point[] }
interface Box { x: number; y: number; right: number; bottom: number }
export interface Spot { x: number; y: number; size: number }
/** The plainest look is only the icon, `snug` has a smaller tab. */
type Look = '' | 'snug' | 'bare';
export interface Shape {
  room: Room;
  path: string;
  /** A small room can be hit a little outside its walls. */
  reach: Box | null;
  name: Box;
  look: Look;
  /** The tab stands in the lower left corner, because the dock has the right one. */
  left: boolean;
  tab: Box | null;
  /** Where the robot stands in this room, and what has to go meanwhile. */
  spot: Spot;
  crowded: boolean;
  hushed: boolean;
  overDock: boolean;
}
export interface Plan { x: number; y: number; width: number; height: number; shapes: Shape[]; dock: Spot | null }

/** Sizes of the texts and tabs. `measure` gives the width of a word in the window's font. */
export interface Type { padding: number; line: number; tab: Point; measure(text: string): number }

const GAP = 8; // between two rooms
const FULL = 36; // the robot
const w = (b: Box) => b.right - b.x;
const h = (b: Box) => b.bottom - b.y;
const best = <T>(items: T[], score: (item: T) => number) => items.reduce((a, b) => (score(b) > score(a) ? b : a));
const touch = (a: Box, b: Box, by = 0) => a.x < b.right + by && a.right > b.x - by && a.y < b.bottom + by && a.bottom > b.y - by;
const around = ({ x, y }: { x: number; y: number }, size: number): Box => ({ x: x - size / 2, y: y - size / 2, right: x + size / 2, bottom: y + size / 2 });

/** Whether a point is inside these corners. */
const contains = (points: Point[], x: number, y: number) => points.reduce((inside, [x1, y1], i) => {
  const [x2, y2] = points[(i + 1) % points.length];
  return (y1 > y) !== (y2 > y) && x < x1 + ((x2 - x1) * (y - y1)) / (y2 - y1) ? !inside : inside;
}, false);

/** Neighbours share a line. Moving every wall inwards leaves a gap between them. */
function shrink(corners: Point[], by: number): Point[] {
  const next = (i: number) => corners[(i + 1) % corners.length];
  const turn = Math.sign(corners.reduce((sum, [x1, y1], i) => sum + x1 * next(i)[1] - next(i)[0] * y1, 0)); // which way they go around
  const walls = corners.map(([x1, y1], i) => {
    const [x2, y2] = next(i);
    const long = Math.hypot(x2 - x1, y2 - y1) * turn;
    const a = (y2 - y1) / long, b = (x1 - x2) / long; // points out of the room
    return { a, b, c: a * x1 + b * y1 - by };
  });
  return walls.map((wall, i) => {
    const before = walls[(i || walls.length) - 1];
    const d = before.a * wall.b - wall.a * before.b;
    if (Math.abs(d) < 0.01) return [corners[i][0] - wall.a * by, corners[i][1] - wall.b * by]; // a point in the middle of a wall
    return [(before.c * wall.b - wall.c * before.b) / d, (before.a * wall.c - wall.a * before.c) / d];
  });
}

function rounded(points: Point[], radius: number) {
  const towards = ([x, y]: Point, [x2, y2]: Point) => {
    const k = Math.min(radius / Math.hypot(x2 - x, y2 - y), 0.5);
    return `${(x + (x2 - x) * k).toFixed(1)} ${(y + (y2 - y) * k).toFixed(1)}`;
  };
  return points.map((p, i) => {
    const before = points[(i || points.length) - 1], after = points[(i + 1) % points.length];
    return `${i ? 'L' : 'M'}${towards(p, before)}Q${p.map((n) => n.toFixed(1)).join(' ')} ${towards(p, after)}`;
  }).join('') + 'Z';
}

/**
 * Every upright rectangle inside a room, between the lines its corners lie on. A room can have any shape, so its name,
 * its tab and the robot each stand in the rectangle that suits them.
 */
function rectangles(points: Point[]): Box[] {
  // A slanted wall gets three lines more, else nothing would fit beside it. Not in a nearly round room: it has enough.
  const slanted = points.map((p, i) => [p, points[(i + 1) % points.length]]).filter(([p, q]) => Math.abs(p[0] - q[0]) > 1 && Math.abs(p[1] - q[1]) > 1);
  const along = slanted.length > 4 ? [] : slanted.flatMap(([p, q]) => [0.25, 0.5, 0.75].map((k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]));
  const lines = (n: number) => [...new Set([...points, ...along].map((p) => Math.round(p[n] * 10) / 10))].sort((a, b) => a - b);
  const xs = lines(0), ys = lines(1);
  const inside = (i: number, j: number) => [[0.02, 0.02], [0.98, 0.02], [0.02, 0.98], [0.98, 0.98], [0.5, 0.5]].every(([u, v]) =>
    contains(points, xs[i] + (xs[i + 1] - xs[i]) * u, ys[j] + (ys[j + 1] - ys[j]) * v));
  const found: Box[] = [];
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    let reach = ys.length; // how far down all columns so far go
    for (let i2 = i; i2 < xs.length - 1; i2++) {
      let j2 = j;
      while (j2 < reach && j2 < ys.length - 1 && inside(i2, j2)) j2++;
      reach = j2;
      if (reach === j) break;
      found.push({ x: xs[i], y: ys[j], right: xs[i2 + 1], bottom: ys[reach] });
    }
  }
  return found.length ? found : [{ x: xs[0], y: ys[0], right: xs[xs.length - 1], bottom: ys[ys.length - 1] }];
}

/** Where the name's text ends up in its box: broken between words as the browser does it. */
export function textIn(name: string, box: Box, { padding, line, measure }: Type): Box {
  const space = w(box) - 2 * padding;
  let lines = 1, row = '';
  for (const word of name.split(' ')) {
    const longer = row ? `${row} ${word}` : word;
    if (row && measure(longer) > space) { lines++; row = word; } else row = longer;
  }
  const width = Math.max(...name.split(' ').map(measure), Math.min(measure(name), space));
  return { x: box.x + padding, y: box.y + padding, right: box.x + padding + width, bottom: box.y + padding + lines * line };
}

/** As large as it fits, in the middle. Only the rooms count, not the empty edges of the drawing they were made on. */
export function layOut(rooms: Room[], dockAt: MapConfig['dock'], width: number, height: number, type: Type): Plan {
  const xs = rooms.flatMap((r) => r.points.map((p) => p[0])), ys = rooms.flatMap((r) => r.points.map((p) => p[1]));
  const left = Math.min(...xs), top = Math.min(...ys);
  const scale = Math.min((width + GAP - 1) / (Math.max(...xs) - left), (height + GAP - 1) / (Math.max(...ys) - top));
  const wide = (Math.max(...xs) - left) * scale - GAP + 1, tall = (Math.max(...ys) - top) * scale - GAP + 1;
  const toPixels = ([x, y]: Point): Point => [(x - left) * scale - GAP / 2 + 0.5, (y - top) * scale - GAP / 2 + 0.5];

  const roomy = (r: Box) => (w(r) >= 40 && h(r) >= 34 ? 1e4 : 0); // has space for a tab
  const shapes = rooms.map((room) => {
    const points = shrink(room.points.map(toPixels), GAP / 2);
    const inside = rectangles(points);
    return { room, points, inside, corner: best(inside, (r) => roomy(r) + r.right + r.bottom), left: false, largest: best(inside, (r) => w(r) * h(r)) };
  }).sort((a, b) => w(b.largest) * h(b.largest) - w(a.largest) * h(a.largest)); // small rooms last: they lie on top

  // The dock stands at a wall, or on its line, so its marker goes into the nearest room. The room's tab takes the other
  // corner if the dock stands in its own.
  const sizeIn = (r: Box) => Math.min(FULL, Math.max(22, Math.min(w(r), h(r)) - 8));
  let dock: Spot | null = null, dockShape: (typeof shapes)[number] | undefined;
  if (dockAt) {
    const [x, y] = toPixels(dockAt);
    const { shape, r } = best(shapes.flatMap((shape) => shape.inside.map((r) => ({ shape, r }))),
      ({ r }) => w(r) * h(r) / 1e7 - Math.round(Math.hypot(Math.max(r.x - x, 0, x - r.right), Math.max(r.y - y, 0, y - r.bottom))));
    const size = sizeIn(r), edge = size / 2 + 5;
    const within = (v: number, from: number, to: number) => (to - from < edge * 2 ? (from + to) / 2 : Math.min(Math.max(v, from + edge), to - edge));
    dock = { x: within(x, r.x, r.right), y: within(y, r.y, r.bottom), size };
    dockShape = shape;
    if (touch({ ...shape.corner, x: shape.corner.right - 44, y: shape.corner.bottom - 38 }, around(dock, size + 6))) {
      shape.left = true;
      shape.corner = best(shape.inside, (r) => roomy(r) - r.x + r.bottom);
    }
  }

  return {
    x: Math.round((width - wide) / 2), y: Math.round((height - tall) / 2), width: wide, height: tall, dock,
    shapes: shapes.map(({ room, points, inside, corner, left, largest: r }) => {
      const hole = dock && dockShape?.room === room ? around(dock, dock.size + 6) : null;
      const pickable = room.segment !== undefined;

      // A name goes where there's space for one, then to the upper left. The dock leaves it the space on its four sides.
      const free = inside.flatMap((b) => (!hole || !touch(b, hole) ? [b]
        : [{ ...b, right: hole.x }, { ...b, x: hole.right }, { ...b, bottom: hole.y }, { ...b, y: hole.bottom }].filter((part) => w(part) > 0 && h(part) > 0)));
      const name = best(free.length ? free : inside, (b) => Math.min(w(b), 100) * Math.min(h(b), 60) * 1000 - b.y - b.x * 1.5 + w(b) / 1000);

      // From the richest look to the plainest: the first in which the name and the tab fit, clear of each other and of the dock.
      // A room that can't be picked has no tab.
      const text = textIn(room.name, name, type);
      const tabOf = ([tw, th]: Point): Box | null => (pickable ? { x: left ? corner.x : corner.right - tw, y: corner.bottom - th, right: left ? corner.x + tw : corner.right, bottom: corner.bottom } : null);
      const fits = (tab: Box | null) => text.x >= name.x + 4 && text.right <= name.right - 4 && text.y >= name.y + 4 && text.bottom <= name.bottom - 4
        && !(tab && (tab.x < corner.x - 1 || tab.right > corner.right + 1 || touch(text, tab, 1) || (hole && touch(tab, hole)))) && !(hole && touch(text, hole));
      const looks: [Look, Point][] = [['', type.tab], ['snug', [36, 30]]];
      const found = looks.find(([, size]) => fits(tabOf(size)));
      const look: Look = found ? found[0] : 'bare';

      // The robot stands in the middle of its room, or moves aside for the name, the tab and the dock.
      const middle = { x: (r.x + r.right) / 2, y: (r.y + r.bottom) / 2 };
      let spot: Spot = { ...middle, size: sizeIn(r) };
      let tab: Box | null;
      if (look === 'bare') {
        const at = [middle, { x: r.x + 16, y: middle.y }, { x: middle.x, y: r.y + 16 }].find((p) => !hole || !touch(hole, around(p, 24)));
        tab = at ? around(at, 24) : null;
      } else {
        tab = tabOf(found![1]);
        const clear = [FULL, FULL - 6].flatMap((size) => {
          const need = size / 2 + 4;
          const spots = [middle, { x: middle.x, y: text.bottom + need }];
          if (tab) {
            const beside = left ? tab.right + need : tab.x - need;
            spots.splice(1, 0, { x: beside, y: middle.y }, { x: middle.x, y: tab.y - need });
            spots.push({ x: beside, y: r.bottom - need });
          }
          return spots.filter((p) => p.x >= r.x + need && p.x <= r.right - need && p.y >= r.y + need && p.y <= r.bottom - need
            && ![text, tab, hole].some((other) => other && touch(other, around(p, size + 6)))).map((p) => ({ ...p, size }));
        })[0];
        if (clear) spot = clear;
        else if (touch(text, around(spot, FULL + 6))) { // too small for both: a smaller robot under or over the name
          const [from, to] = r.bottom - text.bottom > text.y - r.y ? [text.bottom, r.bottom] : [r.y, text.y];
          spot = { x: spot.x, y: (from + to) / 2, size: Math.max(22, Math.min(FULL, to - from - 8)) };
        }
      }
      const robot = around(spot, spot.size - 6);
      // Under a finger's size a room gets a larger area to hit.
      const tw = Math.max(44, w(r)), th = Math.max(44, h(r));
      return {
        room, path: rounded(points, 13), name, look, left, tab, spot,
        reach: pickable && (tw > w(r) || th > h(r)) ? { x: middle.x - tw / 2, y: middle.y - th / 2, right: middle.x + tw / 2, bottom: middle.y + th / 2 } : null,
        crowded: !!tab && touch(tab, robot), hushed: look !== 'bare' && touch(text, robot), overDock: !!hole && touch(hole, robot),
      };
    }),
  };
}

/** Black or white, whichever reads better on a room's colour. */
export function inkOn(color: string) {
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(color.slice(i, i + 2), 16) / 255) ** 2.2);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? '#16191c' : '#ffffff';
}
