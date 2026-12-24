// What the demo page shows. Every choice lives in the page's address, so it stays after a reload and can be shared.
// The page around it (demo.ts) and the screen inside it (frame.ts) read the same address.
import { HOMES, ROBOTS, statesOf, type HomeName, type RobotName } from './samples';

export const SHOW = { widget: 'Widget', window: 'Window' };
export const SCREENS = {
  tablet: { name: 'Wall tablet', size: [1280, 800] },
  phone: { name: 'Phone 385', size: [385, 800] },
  small: { name: 'Phone 360', size: [360, 700] },
};

const address = new URLSearchParams(location.search);
const choice = <T extends string>(key: string, options: T[]) => options.find((o) => o === address.get(key)) ?? options[0];
export const show = choice('show', Object.keys(SHOW) as (keyof typeof SHOW)[]);
export const screen = choice('screen', Object.keys(SCREENS) as (keyof typeof SCREENS)[]);
export const robot = choice('robot', Object.keys(ROBOTS) as RobotName[]);
export const house = choice('home', Object.keys(HOMES) as HomeName[]);
export const state = choice('state', statesOf(robot, show === 'window'));
export const view = show === 'widget' ? choice('view', ['one', 'all']) : 'one';
export const answer = choice('answer', ['late', 'now', 'never']);
export const width = Number(address.get('width')) || 384;
export const link = (change: object, page = '') => `${page}?${new URLSearchParams({ show, screen, robot, home: house, view, state, answer, width: String(width), ...change })}`;
