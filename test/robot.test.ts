import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { findEntities, message, NOTHING, placeOf, readRobot, type Memory, type Place } from '../src/robot';
import { config, home, sample, STATES, type RobotName, type Sample } from '../demo/samples';

beforeEach(() => void vi.useFakeTimers({ now: new Date(2026, 5, 10, 15) })); // a Wednesday
afterEach(() => void vi.useRealTimers());

type Tap = '' | 'start' | 'pause' | 'dock' | 'failed';
const memory = (tap: Tap, place: Place = null): Memory => ({ ...NOTHING, place, pending: tap && tap !== 'failed' ? { [tap]: {} } : {}, failed: tap === 'failed' ? 'start' : '' });
const says = (over: Partial<Sample>, tap: Tap = '', robot: RobotName = 'rover', place: Place = null) => {
  const hass = home(robot, sample(over)), c = config(robot), known = memory(tap, place);
  const m = message(readRobot(hass, c, findEntities(hass, c.entity), known), known, c.name ?? 'Robot');
  return { ...m, text: `${m.big === null ? '' : `${m.big}% `}${m.title}${m.detail && ` | ${m.detail}`}` };
};
const run = STATES.cleaning.s;

describe('finding the entities', () => {
  test('by translation key, on the robot and its dock only', () => {
    const ids = findEntities(home('rover', sample()), 'vacuum.rover');
    expect(ids).toMatchObject({ status: 'sensor.a1', battery: 'sensor.a7', dock_error: 'sensor.c2', strainer_time_left: 'sensor.c3', main_brush_time_left: 'sensor.b4' });
  });
  test('a robot without a dock or a percentage', () => {
    const ids = findEntities(home('scout', sample()), 'vacuum.scout');
    expect(ids.status).toBe('sensor.a1');
    expect(ids).not.toHaveProperty('dock_error');
    expect(ids).not.toHaveProperty('clean_percent');
  });
  test('a vacuum Home Assistant doesn’t know', () => expect(findEntities(home('rover', sample()), 'vacuum.typo')).toEqual({}));
});

describe('which message wins', () => {
  const all = { dockError: 'water_empty', tankDays: 9, status: 'emptying_the_bin', sideBrush: 5 };
  test.each<[string, Partial<Sample>]>([
    ['Rover is offline | No data from the robot', { ...all, vacuum: 'unavailable' }],
    ['Refill clean water | Cleaned today', all],
    ['62% Kitchen | 57 min · 54 m² · battery 71%', { ...all, ...run, dockError: 'ok' }],
    ['Wash the water tank | Washed 9 days ago', { ...all, dockError: 'ok' }],
    ['Emptying the bin | Cleaned today', { ...all, dockError: 'ok', tankDays: 6 }],
    ['Replace side brush | 5% left · Cleaned today', { ...all, dockError: 'ok', tankDays: 6, status: 'charging' }],
    ['Cleaned today', {}],
  ])('%s', (text, over) => expect(says(over).text).toBe(text));
});

describe('texts', () => {
  test.each<[string, Partial<Sample>]>([
    ['Cleaned yesterday', { cleanedDays: 1 }],
    ['Cleaned Monday', { cleanedDays: 2 }],
    ['Cleaned Thursday', { cleanedDays: 6 }],
    ['Cleaned 7 days ago', { cleanedDays: 7 }],
    ['No clean yet', { cleanedDays: null }],
    ['62% Paused | Kitchen · battery 71%', STATES.paused.s],
    ['Washing the mop | 62% done · 54 m² · battery 71%', STATES.washing.s],
    ['Going home | 96% done · 54 m² · battery 71%', STATES.home.s],
    ['Going home | 54 m² · battery 71%', STATES.homezero.s],
    ['62% Kitchen | 57 min · 54 m² · battery 71%', { ...run, status: 'segment_cleaning' }],
    ['0% Kitchen | 57 min · 54 m² · battery 71%', { ...run, progress: 0 }],
    ['Main brush jammed | 100% done · battery 100%', STATES.error.s],
    ['Cleaning carousel error | Cleaned Thursday', STATES.longerror.s],
    ['Error | 62% done · battery 71%', { ...run, vacuum: 'error', status: 'error' }],
  ])('%s', (text, over) => expect(says(over).text).toBe(text));

  test('a clean is noticed at the dock, before the first percent', () => {
    expect(says({ ...run, vacuum: 'docked', status: 'washing_the_mop', progress: 0 }).text).toBe('Washing the mop | 54 m² · battery 71%');
  });
  test('between vacuuming and mopping the clean goes on at the dock', () => {
    const half = { ...run, status: 'segment_cleaning', progress: 53, area: 8, minutes: 6 };
    const at = (vacuum: string, status: string) => says({ ...half, vacuum, status });
    expect([at('returning', 'going_to_wash_the_mop'), at('docked', 'emptying_the_bin'), at('docked', 'attaching_the_mop')].map((m) => [m.title, m.word, m.share])).toEqual([
      ['Going to wash the mop', 'Pause', 0.53], ['Emptying the bin', 'Pause', 0.53], ['Attaching the mop', 'Pause', 0.53],
    ]);
  });
  test('the mop coming off is a clean that has begun, before the cleaning sensor knows', () => {
    const m = says(STATES.detaching.s);
    expect(m.text).toBe('Detaching the mop | battery 100%'); // no area: it's still that of the last clean
    expect([m.word, m.mainOff, m.dockOff, m.share]).toEqual(['Pause', false, false, 0]);
    expect(says({ ...STATES.detaching.s, tankDays: 9 }).title).toBe('Detaching the mop');
  });
});

describe('the start of a clean', () => {
  test('until the cleaning sensor is on, area and time are those of the last clean', () => {
    expect(says(STATES.leaving.s).text).toBe('Cleaning | battery 100%');
    expect(says(STATES.leaving.s, '', 'scout').text).toBe('Cleaning | battery 100%');
    expect(says({ ...run, progress: 0, cleaning: false, vacuum: 'returning', status: 'returning_home' }).text).toBe('Going home | 54 m² · battery 71%'); // off again at the end
  });
  test('no room before the first bit of floor is done: the robot only drives through', () => {
    const way = { ...run, progress: 0, minutes: 0, area: 0.2, room: 'Hallway' };
    expect(says(way).text).toBe('Cleaning | 0 min · 0 m² · battery 71%');
    expect(says({ ...way, progress: 3, area: 0.8 }).text).toBe('3% Hallway | 0 min · 1 m² · battery 71%');
  });
});

describe('where the robot is', () => {
  test('idle and an error come in the dock and in a room, so the last known place counts', () => {
    const last = (...states: string[]) => states.reduce<Place>((place, vacuum) => placeOf(vacuum, place), null);
    expect(last('docked')).toBe('dock');
    expect(last('docked', 'idle')).toBe('dock');
    expect(last('cleaning', 'idle')).toBe('away');
    expect(last('docked', 'cleaning', 'paused', 'idle', 'error')).toBe('away');
    expect(last('docked', 'paused')).toBe('dock'); // in the middle of a clean, while it washes the mop
    expect(last('paused')).toBe('away');
    expect(last('cleaning', 'unavailable', 'idle')).toBe('away');
    expect(last('returning', 'docked', 'idle')).toBe('dock');
    expect(last('idle')).toBeNull();
    expect(last('unavailable', 'error')).toBeNull();
  });
  test.each<[string, Place, RobotName, Partial<Sample>?]>([
    ['Stopped | Not in its dock · battery 100%', 'away', 'rover'],
    ['Stopped | Not in its dock · battery 100%', 'away', 'rover', { tankDays: 9, sideBrush: 5 }],
    ['Stopped | Not in its dock', 'away', 'basic'],
    ['Cleaned today', 'dock', 'rover'],
    ['Wash the water tank | Washed 9 days ago', 'dock', 'rover', { tankDays: 9 }],
    ['Idle | Cleaned today', null, 'rover'],
    ['Idle', null, 'basic'],
  ])('idle: %s (%s, %s)', (text, place, robot, over) => {
    const s = { ...over, vacuum: 'idle', status: 'idle' };
    expect(says(s, '', robot, place).text).toBe(text);
    if (robot !== 'basic') expect(says(s, '', robot, place)).toMatchObject({ word: 'Start', mainOff: false, dockOff: false });
  });
});

describe('care', () => {
  test('the tank after 7 days, only when the robot has cleaned since', () => {
    expect(says({ tankDays: 6 }).kind).toBe('idle');
    expect(says({ tankDays: 7 }).kind).toBe('tank');
    expect(says({ tankDays: 12, cleanedDays: 12 }).kind).toBe('tank'); // cleaned right after the wash
    expect(says({ tankDays: 12, cleanedDays: 13 }).kind).toBe('idle');
    expect(says({ tankDays: null }).kind).toBe('idle');
  });
  test('without the helper nothing is said about the tank', () => {
    const hass = home('rover', sample({ tankDays: 30 })), c = { ...config('rover'), tank_washed: undefined };
    expect(message(readRobot(hass, c, findEntities(hass, c.entity)), NOTHING, 'Rover').kind).toBe('idle');
  });
  test('a part under 10%, the lowest one first', () => {
    expect(says({ filter: 10 }).kind).toBe('idle');
    expect(says({ filter: 9.6 }).text).toBe('Replace filter | 9% left · Cleaned today');
    expect(says({ filter: 8, mainBrush: 3 }).title).toBe('Replace main brush');
    expect(says({ tray: 5 }).title).toBe('Rinse cleaning tray');
    expect(says({ sensors: -4 }).text).toBe('Wipe sensors | 0% left · Cleaned today');
  });
});

describe('a robot without a percentage, in seconds', () => {
  test.each<[string, Partial<Sample>]>([
    ['Cleaning | 57 min · 54 m² · battery 71%', run],
    ['Paused | battery 71%', STATES.paused.s],
    ['Going home | 54 m² · battery 71%', STATES.home.s],
    ['Robot trapped | battery 71%', { ...run, vacuum: 'error', status: 'error', error: 'robot_trapped' }],
    ['Replace side brush | 6% left · Cleaned yesterday', STATES.part.s],
    ['Cleaned today', {}],
  ])('%s', (text, over) => expect(says(over, '', 'scout').text).toBe(text));
  test('says so to the drawing', () => {
    expect(says(run, '', 'scout').share).toBeNull();
    expect(says({}, '', 'scout').share).toBe(0);
    expect(says(run).share).toBe(0.62);
  });
});

describe('a robot with nothing but its state', () => {
  test.each<[string, Partial<Sample>]>([
    ['Docked', {}],
    ['Cleaning', run],
    ['Paused', STATES.paused.s],
    ['Going home', STATES.home.s],
    ['Idle', STATES.idle.s],
    ['Error', STATES.error.s],
    ['Robot is offline | No data from the robot', STATES.unavailable.s],
  ])('%s', (text, over) => expect(says(over, '', 'basic').text).toBe(text));
  test('offers no buttons', () => expect(says({}, '', 'basic').main).toBe(false));
});

describe('only what the robot supports', () => {
  const START = 8192, PAUSE = 4;
  test.each<[string, number, Partial<Sample>, string | false, string, boolean]>([
    ['both, at rest', START + PAUSE, {}, 'start', 'Start', false],
    ['both, cleaning', START + PAUSE, run, 'pause', 'Pause', false],
    ['no pause, at rest', START, {}, 'start', 'Start', false],
    ['no pause, cleaning', START, run, 'start', 'Start', true],
    ['no start, at rest', PAUSE, {}, 'pause', 'Pause', true],
    ['no start, cleaning', PAUSE, run, 'pause', 'Pause', false],
    ['neither', 16, run, false, 'Start', true],
  ])('%s', (_, features, over, main, word, off) => {
    const hass = home('rover', sample(over));
    hass.states['vacuum.rover']!.attributes.supported_features = features;
    const m = message(readRobot(hass, config('rover'), findEntities(hass, 'vacuum.rover')), NOTHING, 'Rover');
    expect(m.main).toBe(main);
    if (main) expect([m.word, m.mainOff]).toEqual([word, off]);
  });

  test('any single entity may be missing, and nothing is made up for it', () => {
    for (const over of [{}, run, STATES.washing.s, STATES.home.s, STATES.part.s]) {
      const hass = home('rover', sample(over)), ids = findEntities(hass, 'vacuum.rover');
      for (const key of Object.keys(ids)) {
        const m = message(readRobot(hass, config('rover'), { ...ids, [key]: undefined }), NOTHING, 'Rover');
        expect(m.title, key).not.toBe('');
        expect(`${m.title}${m.detail}`, key).not.toMatch(/null|undefined|NaN|· ·|^ ·|· $/);
      }
    }
  });
});

describe('after a tap', () => {
  test.each<[string, Tap, Partial<Sample>]>([
    ['Starting… | Whole home', 'start', {}],
    ['Starting… | Whole home, vacuum only', 'start', { mode: 'vacuum' }],
    ['62% Resuming… | Kitchen · battery 71%', 'start', STATES.paused.s],
    ['62% Pausing… | 57 min · 54 m² · battery 71%', 'pause', run],
    ['62% Sending home… | 57 min · 54 m² · battery 71%', 'dock', run],
    ['Refill clean water | Starting…', 'start', { dockError: 'water_empty' }],
    ['The robot didn’t react | Try again', 'failed', {}],
    ['The robot didn’t react | Try again', 'failed', run],
    ['Starting… | Whole home', 'start', { sideBrush: 5 }],
  ])('%s', (text, tap, over) => expect(says(over, tap).text).toBe(text));
});

describe('buttons', () => {
  test('the word and whether Dock makes sense', () => {
    const buttons = (over: Partial<Sample>, tap: Tap = '') => { const m = says(over, tap); return [m.word, m.dockOff]; };
    expect(buttons({})).toEqual(['Start', true]);
    expect(buttons({}, 'start')).toEqual(['Start', false]); // Dock cancels it
    expect(buttons({ vacuum: 'idle', status: 'idle' })).toEqual(['Start', false]);
    expect(buttons(run)).toEqual(['Pause', false]);
    expect(buttons(STATES.washing.s)).toEqual(['Pause', false]);
    expect(buttons(STATES.paused.s)).toEqual(['Resume', false]);
    expect(buttons(STATES.error.s)).toEqual(['Resume', false]);
    expect(buttons(STATES.errorhome.s)).toEqual(['Start', false]); // a tap would clean the whole home
    expect(buttons({ vacuum: 'error', status: 'error', progress: 40 })).toEqual(['Resume', false]);
    expect(buttons({ ...run, dockError: 'waste_water_tank_full' })).toEqual(['Pause', false]); // still cleaning
  });
});
