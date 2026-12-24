// Where the rooms, their names and the robot go, on every invented map and on screens of three sizes.
import { describe, expect, test } from 'vitest';
import { inkOn, layOut, textIn, type Plan, type Room } from '../src/map';
import type { MapConfig } from '../src/robot';
import { HOMES, type HomeName } from '../demo/samples';

const measure = (text: string) => text.length * 8;
const PHONE = { size: 13, padding: 8, line: 16, measure }, TABLET = { size: 15, padding: 10, line: 18, measure };
const typeOf = (width: number) => (width > 380 ? TABLET : PHONE);
const lay = (home: HomeName, width: number, height: number) => {
  const map: MapConfig = HOMES[home].map!;
  const rooms: Room[] = map.rooms.map((room) => ({ name: room.name ?? room.area ?? '', icon: room.icon ?? '', color: room.color ?? '#9e9e9e', segment: room.segment, points: room.points }));
  return layOut(rooms, map.dock, width, height, typeOf(width));
};
type Box = { x: number; y: number; right: number; bottom: number };
/** The corners of a room as they're drawn. */
const outline = (plan: Plan, i: number): Box => {
  const numbers = plan.shapes[i].path.match(/-?[\d.]+ -?[\d.]+/g)!.map((pair) => pair.split(' ').map(Number));
  const xs = numbers.map(([x]) => x), ys = numbers.map(([, y]) => y);
  return { x: Math.min(...xs), y: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
};

describe.each<[HomeName, number, number]>((['map', 'small', 'odd'] as const).flatMap((home): [HomeName, number, number][] => [[home, 396, 318], [home, 359, 300], [home, 334, 280]]))('%s on %d × %d', (home, width, height) => {
  const plan = lay(home, width, height);
  test('fits the board, and nothing is made up', () => {
    expect(plan.x).toBeGreaterThanOrEqual(0);
    expect(plan.x + plan.width).toBeLessThanOrEqual(width);
    expect(plan.y + plan.height).toBeLessThanOrEqual(height);
    expect(JSON.stringify(plan)).not.toMatch(/null,"y"|NaN|Infinity/);
  });
  test('every room has its name, or its icon if it is too small, inside its walls', () => {
    plan.shapes.forEach((shape, i) => {
      const room = outline(plan, i), { icon } = shape, type = typeOf(width);
      const box = icon ? { x: icon.x - 12, y: icon.y - 12, right: icon.x + 12, bottom: icon.y + 12 } : textIn(shape.room.name, shape.name, type, shape.letters);
      expect(box.x, shape.room.name).toBeGreaterThanOrEqual(room.x - 1);
      expect(box.right, shape.room.name).toBeLessThanOrEqual(room.right + 1);
      expect(box.y, shape.room.name).toBeGreaterThanOrEqual(room.y - 1);
      expect(box.bottom, shape.room.name).toBeLessThanOrEqual(room.bottom + 1);
      expect(shape.letters ?? type.size, shape.room.name).toBeGreaterThanOrEqual(11);
    });
  });
  test('the dock is in the drawing', () => {
    expect(plan.dock!.x).toBeGreaterThan(0);
    expect(plan.dock!.x).toBeLessThan(plan.width);
    expect(plan.dock!.y).toBeLessThan(plan.height);
  });
});

test('neighbours leave a gap between their walls', () => {
  const plan = lay('map', 396, 318), of = (name: string) => outline(plan, plan.shapes.findIndex((s) => s.room.name === name));
  expect(of('kitchen').x - of('living').right).toBeCloseTo(8, 0);
});
test('a name takes smaller letters before it gives way to the icon', () => {
  const of = (name: string) => layOut([{ name, icon: 'mdi:door', color: '#fff', points: [[0, 0], [1, 0], [1, 1], [0, 1]] }], undefined, 90, 90, TABLET).shapes[0];
  expect(of('Bathroom')).toMatchObject({ letters: undefined, icon: null });
  expect(of('Conservatory')).toMatchObject({ letters: 12.5, icon: null });
  expect(of('Conservatory-and-gym').icon).not.toBeNull();
});
test('a map without a dock', () => {
  const rooms: Room[] = [{ name: 'Room', icon: '', color: '#fff', points: [[0, 0], [100, 0], [100, 100], [0, 100]] }];
  expect(layOut(rooms, undefined, 396, 318, TABLET).dock).toBeNull();
});
test('the corners can go around either way', () => {
  const points: [number, number][] = [[0, 0], [100, 0], [100, 60], [0, 60]];
  const path = (p: [number, number][]) => outline(layOut([{ name: 'Room', icon: '', color: '#fff', points: p }], undefined, 396, 318, TABLET), 0);
  expect(path([...points].reverse())).toEqual(path(points));
});
test('dark ink on light colours, light on dark ones', () => {
  expect(inkOn('#eeeeee')).not.toBe(inkOn('#5b3a8c'));
});
