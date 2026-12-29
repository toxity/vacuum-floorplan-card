// @vitest-environment jsdom
// What goes out to the robot, in which order, and what counts as its answer.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Control, controls } from '../src/control';
import type { Hass } from '../src/robot';
import { config, home, maps, sample, STATES, type RobotName, type Sample } from '../demo/samples';

const viewer = { requestUpdate: vi.fn() };
let sent: { call: string; back(): void; refuse(): void }[];
let c: Control;
let robot: RobotName;
let hass: Hass;

/** Like the real one: a call comes back when the test says so. The list of rooms is there at once. */
const callService: Hass['callService'] = (domain, service, { entity_id, ...data }) => service === 'get_maps' ? Promise.resolve(maps(robot))
  : new Promise<void>((back, refuse) => sent.push({ call: [`${domain}.${service}`, hass.entities[entity_id]?.translation_key ?? entity_id, ...Object.values(data).map((v) => JSON.stringify(v))].join(' '), back, refuse: () => refuse(new Error('no')) }));
const settle = () => vi.advanceTimersByTimeAsync(0);
const report = async (over: Partial<Sample> = {}) => {
  hass = home(robot, sample(over), callService);
  c.update(hass);
  await settle();
};
const calls = () => sent.map(({ call }) => call.replace(' roborock', ''));
/** The last call returns. */
const back = async () => { sent[sent.length - 1].back(); await settle(); };
const allBack = async () => { await settle(); for (let i = 0; i < sent.length; i++) { sent[i].back(); await settle(); } };
/** The page is loaded anew. */
const load = async (which: RobotName = 'rover', over: Partial<Sample> = {}) => {
  robot = which;
  c = new Control(`vacuum.${which}`);
  c.tank_washed = config(which).tank_washed;
  await report(over);
};
const run = STATES.cleaning.s, vac = { mode: 'vacuum', water: 'off' };

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(2026, 5, 10, 15) });
  viewer.requestUpdate.mockReset();
  sent = [];
  controls.clear();
  localStorage.clear();
  await load();
  c.open(viewer);
  await settle();
});
afterEach(() => void vi.useRealTimers());

describe('what a start sends', () => {
  const START = 'vacuum.start', CLEAN = 'vacuum.send_command "app_segment_clean" ';
  test.each<[string, number[], number, string]>([
    ['the whole home', [], 1, START],
    ['picked rooms, by the robot’s own numbers', [5, 2], 1, `${CLEAN}[{"segments":[2,5]}]`],
    ['picked rooms, twice', [5, 2], 2, `${CLEAN}[{"segments":[2,5],"repeat":2,"clean_order_mode":0}]`],
    ['the whole home three times is every room, also one that isn’t on the map', [], 3, `${CLEAN}[{"segments":[1,2,3,4,5,6],"repeat":3,"clean_order_mode":0}]`],
  ])('%s', async (_, rooms, passes, call) => {
    rooms.forEach((room) => c.pickRoom(room));
    c.setPasses(passes);
    c.start();
    await settle();
    expect(calls()).toEqual([call]);
    expect(c.started).toMatchObject({ rooms, passes });
  });
  test('×2 waits for the robot’s list of rooms, unless rooms are picked', async () => {
    await load();
    c.setPasses(2);
    expect(c.passes).toBe(1);
    c.pickRoom(3);
    c.setPasses(2);
    expect(c.passes).toBe(2);
    c.pickWhole();
    expect(c.passes).toBe(1);
  });
  test('a paused clean goes on, whatever is picked', async () => {
    c.pickRoom(2);
    await report(STATES.paused.s);
    c.start();
    await settle();
    expect(calls()).toEqual([START]);
    expect(c.started).toBeNull(); // it was started elsewhere
  });
  test('while it cleans there’s nothing to start', async () => {
    await report(run);
    c.start();
    await settle();
    expect(calls()).toEqual([]);
  });
});

describe('the order', () => {
  test('a start goes out after the settings tapped before it', async () => {
    c.set('fan_speed', 'max');
    c.set('mop_intensity', 'high');
    c.start();
    await settle();
    expect(calls()).toEqual(['vacuum.set_fan_speed "max"']);
    await back();
    expect(calls()).toHaveLength(2);
    await back();
    expect(calls()).toEqual(['vacuum.set_fan_speed "max"', 'select.select_option mop_intensity "high"', 'vacuum.start']);
  });
  test('of quick taps on one setting only the last one that waits is sent', async () => {
    c.set('fan_speed', 'turbo');
    await settle();
    c.set('fan_speed', 'max');
    c.set('fan_speed', 'quiet');
    await allBack();
    expect(calls()).toEqual(['vacuum.set_fan_speed "turbo"', 'vacuum.set_fan_speed "quiet"']);
  });
  test('a start that still waits and is taken back never goes out', async () => {
    c.set('fan_speed', 'max');
    c.start();
    c.dock();
    await allBack();
    expect(calls()).toEqual(['vacuum.set_fan_speed "max"', 'vacuum.return_to_base']);
    expect(c.pending).toEqual({});
    expect(c.started).toBeNull();
  });
  test('no start with settings the robot has refused', async () => {
    c.pickRoom(2);
    c.set('fan_speed', 'max');
    c.start();
    await settle();
    sent[0].refuse();
    await settle();
    expect(calls()).toEqual(['vacuum.set_fan_speed "max"']);
    expect([c.failed, c.picked, c.now('fan_speed')]).toEqual(['start', [2], 'balanced']);
    c.start(); // knowing that
    await settle();
    expect(calls()).toHaveLength(2);
  });
});

describe('the answer', () => {
  test('a start: the robot moves, not that the call is back', async () => {
    c.pickRoom(2);
    c.start();
    await settle();
    await back();
    await report({ battery: 99 });
    expect(c.pending).toHaveProperty('start');
    await report(run);
    expect(c.pending).toEqual({});
    expect(c.picked).toEqual([]); // the next clean is the whole home again
    expect(c.started).toMatchObject({ rooms: [2] });
  });
  test('it can come before the call is back', async () => {
    await report(run);
    c.pause();
    await report(STATES.paused.s);
    expect(c.pending).toEqual({});
  });
  test('Dock right after Start: “in its dock” is old news until the call is back', async () => {
    c.start();
    c.dock();
    await settle();
    await report({ battery: 99 });
    expect(Object.keys(c.pending)).toEqual(['dock']);
    await allBack();
    expect(c.pending).toEqual({});
  });
  test.each(['dock', 'stop'] as const)('%s while the mop comes off: the robot leaves all the same, so it’s told again', async (name) => {
    const told = { dock: 'vacuum.return_to_base', stop: 'vacuum.stop' }[name];
    c.start();
    await allBack();
    await report(STATES.detaching.s);
    c[name]();
    await allBack();
    await report({ ...STATES.detaching.s, battery: 99 });
    expect(calls()).toEqual(['vacuum.start', told]);
    await report(STATES.leaving.s);
    await allBack();
    await report(run);
    expect(calls()).toEqual(['vacuum.start', told, told]); // once more, not on every report
    expect(Object.keys(c.pending)).toEqual([name]);
    await report(name === 'dock' ? STATES.home.s : STATES.idle.s);
    expect(c.pending).toEqual({});
  });
  test('Pause while it washes its mop before it leaves: the robot ends the clean, which is an answer too', async () => {
    c.pickRoom(2);
    c.start();
    await allBack();
    await report({ ...STATES.washing.s, progress: 0, area: 0.2 });
    c.pause();
    await allBack();
    expect(Object.keys(c.pending)).toEqual(['pause']);
    await report();
    expect([c.pending, c.started, c.picked]).toEqual([{}, null, [2]]); // so that the next Start isn't the whole home
    await vi.advanceTimersByTimeAsync(60_000);
    expect(c.failed).toBe('');
  });
  test('Dock during a clean goes out once', async () => {
    await report(run);
    c.dock();
    await allBack();
    await report({ ...run, battery: 70 });
    expect(calls()).toEqual(['vacuum.return_to_base']);
  });
  test('Dock during a clean: it turns home', async () => {
    await report(run);
    c.dock();
    await settle();
    await back();
    expect([Object.keys(c.pending), c.ended]).toEqual([['dock'], '62%']);
    await report({ ...run, vacuum: 'returning', status: 'going_to_wash_the_mop' });
    expect(c.pending).toHaveProperty('dock'); // to wash its mop, not for good
    await report(STATES.home.s);
    expect([c.pending, c.homeward, c.ended]).toEqual([{}, true, '62%']);
    await report();
    expect(c.ended).toBeNull();
  });
  test('Find has no other answer than the call’s return', async () => {
    c.locate();
    await settle();
    expect(c.pending).toHaveProperty('locate');
    await back();
    expect(c.pending).toEqual({});
  });
  test('none in a minute: it failed, and for another minute that’s said', async () => {
    c.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(c.failed).toBe('start');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(c.failed).toBe('');
  });
  test('the word about a failure goes as soon as the robot does something', async () => {
    c.start();
    await vi.advanceTimersByTimeAsync(60_000);
    await report({ battery: 99 });
    expect(c.failed).toBe('start');
    await report(run);
    expect(c.failed).toBe('');
  });
  test('one answer doesn’t end another wait', async () => {
    c.locate();
    c.toggleJob('mop_drying');
    await settle();
    await report(STATES.drying.s);
    expect(Object.keys(c.pending)).toEqual(['locate']);
  });
  test('the dock’s jobs are switches', async () => {
    c.toggleJob('mop_drying');
    await allBack();
    expect(c.pending).toHaveProperty('mop_drying');
    await report(STATES.drying.s);
    expect(c.pending).toEqual({});
    c.toggleJob('mop_drying');
    await settle();
    expect(calls()).toEqual(['switch.turn_on mop_drying', 'switch.turn_off mop_drying']);
  });
});

describe('settings', () => {
  test('a tapped one shows at once, also while Home Assistant still reads the old one or “unknown”', async () => {
    c.set('fan_speed', 'max');
    expect(c.now('fan_speed')).toBe('max');
    await allBack();
    await report({ suction: 'balanced' });
    await report({ suction: 'unknown' });
    expect(c.now('fan_speed')).toBe('max');
    await report({ suction: 'max' });
    expect(c.held).toEqual({});
    await report({ suction: 'quiet' }); // somebody else
    expect(c.now('fan_speed')).toBe('quiet');
  });
  test('after a minute Home Assistant’s word counts', async () => {
    c.set('fan_speed', 'max');
    await allBack();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(c.now('fan_speed')).toBe('balanced');
  });
  test('“unknown” shows what was known last', async () => {
    await report({ water: 'unknown', unknown: ['mop_intensity'] });
    expect(c.now('mop_intensity')).toBe('low');
  });
  test('a refused one goes back at once', async () => {
    c.set('volume', '80');
    await settle();
    sent[0].refuse();
    await settle();
    expect([c.now('volume'), c.failed]).toEqual(['75.0', 'setting']);
  });
  test('what’s chosen already isn’t sent', async () => {
    c.set('fan_speed', 'balanced');
    await settle();
    expect(calls()).toEqual([]);
  });
  test('a volume of 80 reads “80.0”', async () => {
    c.set('volume', '80');
    await allBack();
    await report({ volume: 80 });
    expect(c.held).toEqual({});
    expect(calls()).toEqual(['number.set_value volume 80']);
  });
});

describe('a change of the mode', () => {
  const WATER = 'select.select_option mop_intensity ', FAN = 'vacuum.set_fan_speed ', MODE = 'select.select_option cleaning_mode ', ROUTE = 'select.select_option mop_mode ';
  test('to vacuum only and back goes through the water, and brings the water back', async () => {
    await report({ water: 'high' });
    c.setMode('vacuum');
    await allBack();
    expect(c.robot().mode).toBe('vacuum');
    await report({ ...vac });
    c.setMode('vac_and_mop');
    await allBack();
    expect(calls()).toEqual([`${WATER}"off"`, `${WATER}"high"`]);
  });
  test('to mop only goes through the mode, which resets the rest', async () => {
    await report({ water: 'high', route: 'deep_plus' });
    c.setMode('mop');
    await allBack();
    expect(calls()).toEqual([`${MODE}"mop"`, `${WATER}"high"`, `${ROUTE}"deep_plus"`]);
    await report({ mode: 'mop', suction: 'off', water: 'high', route: 'deep_plus' });
    c.setMode('vac_and_mop');
    await allBack();
    expect(calls().slice(3)).toEqual([`${MODE}"vac_and_mop"`, `${WATER}"high"`, `${ROUTE}"deep_plus"`]);
  });
  test('Max+ stays with vacuum only', async () => {
    await report({ ...vac, suction: 'max_plus' });
    c.setMode('vac_and_mop');
    await allBack();
    expect(c.now('fan_speed')).toBe('balanced'); // the robot does this by itself
    await report({ suction: 'balanced', water: 'low' });
    c.setMode('vacuum');
    await allBack();
    expect(calls()).toEqual([`${WATER}"low"`, `${WATER}"off"`, `${FAN}"max_plus"`]);
  });
  test('Smart and Per room are for the whole robot, and bring their own passes', async () => {
    c.setPasses(3);
    c.setMode('smart_mode');
    await allBack();
    expect([calls(), c.robot().mode, c.passes]).toEqual([[`${FAN}"smart_mode"`], 'smart_mode', 1]);
    await report(STATES.smart.s);
    c.setMode('vac_and_mop');
    await allBack();
    expect(calls().slice(1)).toEqual([`${MODE}"vac_and_mop"`, `${WATER}"low"`]);
  });
  test('a robot without a route isn’t asked for one', async () => {
    await load('scout', { mopOn: true });
    c.setMode('vacuum');
    await allBack();
    expect(calls()).toEqual([`${WATER}"off"`]);
  });
});

describe('what the clean was started with', () => {
  const start = async () => {
    c.pickRoom(2);
    c.setPasses(2);
    c.start();
    await allBack();
    await report(run);
  };
  test('is still known after the page is loaded again, until the clean is over', async () => {
    await start();
    await load('rover', STATES.paused.s);
    expect(c.started).toMatchObject({ rooms: [2], passes: 2 });
    await report();
    expect(c.started).toBeNull();
    await load();
    expect(c.started).toBeNull();
  });
  test('isn’t taken for a later clean', async () => {
    await start();
    vi.setSystemTime(new Date(2026, 5, 13, 15)); // the page was closed for three days
    await load('rover', { ...run, cleanedDays: 1 });
    expect(c.started).toBeNull();
  });
  test('after a stop the rooms are picked again, if the window is still open', async () => {
    await start();
    c.stop();
    await allBack();
    await report(STATES.idle.s);
    expect([c.picked, c.passes, c.started]).toEqual([[2], 2, null]);
    c.close(viewer);
    expect(c.picked).toEqual([]);
  });
  test('Try again after a failed start means the same rooms, also with the window closed', async () => {
    c.pickRoom(2);
    c.start();
    c.close(viewer);
    await settle();
    sent[0].refuse();
    await settle();
    expect([c.failed, c.picked]).toEqual(['start', [2]]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect([c.failed, c.picked]).toEqual(['', []]); // nobody sees the pick any more
  });
});

describe('closing in the middle', () => {
  test('a pick that wasn’t started is forgotten', () => {
    c.pickRoom(2);
    c.close(viewer);
    expect(c.picked).toEqual([]);
  });
  test('a command still gets its answer', async () => {
    c.start();
    c.close(viewer);
    await allBack();
    await report(run);
    expect(c.pending).toEqual({});
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('care', () => {
  test('a reset part starts again before its counter tells', async () => {
    const left = () => c.robot().parts.find(({ key }) => key === 'side_brush_time_left')!.left;
    await report(STATES.part.s);
    void c.resetPart('side_brush_time_left');
    await settle();
    expect(left()).toBeCloseTo(0.06);
    await allBack();
    expect([calls(), left()]).toEqual([['button.press reset_side_brush_consumable'], 1]);
    await report({ sideBrush: 100 });
    expect(c.held).toEqual({});
  });
  test('the tank', async () => {
    void c.tankWashed();
    await allBack();
    expect(calls()).toEqual(['input_button.press input_button.tank']);
  });
  test('a fixed dock problem ends when the dock says so', async () => {
    await report(STATES.problem.s);
    c.fixed();
    await allBack();
    expect(c.pending).toHaveProperty('fixed');
    await report();
    expect(c.pending).toEqual({});
  });
});

describe('who draws again', () => {
  test('nobody, when something else in the home changes', async () => {
    viewer.requestUpdate.mockReset();
    c.update({ ...hass, states: { ...hass.states, 'light.lamp': { state: 'off', attributes: {} } } });
    expect(viewer.requestUpdate).not.toHaveBeenCalled();
  });
  test('the small widget not for what only the window shows', () => {
    const small = { requestUpdate: vi.fn() };
    c.show(small, true);
    viewer.requestUpdate.mockReset();
    const change = (id: string) => c.update(hass = { ...hass, states: { ...hass.states, [id]: { ...hass.states[id]!, state: '7' } } });
    change('number.b7'); // the volume
    expect([viewer.requestUpdate.mock.calls.length, small.requestUpdate.mock.calls.length]).toEqual([1, 0]);
    change('sensor.a7'); // the battery
    expect([viewer.requestUpdate.mock.calls.length, small.requestUpdate.mock.calls.length]).toEqual([2, 1]);
  });
});

describe('Vacuum, then mop', () => {
  const sequence = (type: number) => `vacuum.send_command "app_set_clean_sequence_type" {"type":${type}}`;
  const START = 'vacuum.start';
  /** A robot that has the mode, on a page that is loaded anew. */
  const known = async (over: Partial<Sample> = {}) => {
    await load('rover', over);
    c.vacuum_then_mop = true;
    c.open(viewer);
    await settle();
  };
  const mode = () => c.robot().mode;
  beforeEach(() => known());

  test('it’s what "vacuum and mop" is taken for, until that is picked here', async () => {
    expect(mode()).toBe('vac_then_mop');
    c.setMode('vac_and_mop');
    expect(mode()).toBe('vac_and_mop');
    await known(); // also on the next day
    expect(mode()).toBe('vac_and_mop');
    c.setMode('vac_then_mop');
    await known();
    expect(mode()).toBe('vac_then_mop');
  });
  test('the robot is told at once, though for Home Assistant nothing changes', async () => {
    c.setMode('vac_and_mop');
    await allBack();
    c.setMode('vac_then_mop');
    await allBack();
    expect(calls()).toEqual([sequence(0), sequence(1)]);
  });
  test('it’s left before the water goes off, else the robot turns it on again', async () => {
    c.setMode('vacuum');
    await allBack();
    expect([calls(), mode()]).toEqual([[sequence(0), 'select.select_option mop_intensity "off"'], 'vacuum']);
    sent = [];
    c.start(); // right after the pick
    await allBack();
    expect(calls()).toEqual([sequence(0), START]);
  });
  test('when the robot refuses to leave it, the window says so', async () => {
    c.setMode('vac_and_mop');
    await settle();
    sent[0].refuse();
    await settle();
    expect(c.failed).toBe('setting');
  });
  test('the robot is told before every start, also that it’s off', async () => {
    c.pickRoom(2);
    c.start();
    await allBack();
    expect(calls()).toEqual([sequence(1), 'vacuum.send_command "app_segment_clean" [{"segments":[2]}]']);
    await known();
    sent = [];
    c.setMode('vac_and_mop');
    await allBack();
    sent = [];
    c.start();
    await allBack();
    expect(calls()).toEqual([sequence(0), START]);
    await known({ ...vac });
    sent = [];
    c.start();
    await allBack();
    expect(calls()).toEqual([sequence(0), START]);
  });
  test('without that word it doesn’t start', async () => {
    c.start();
    await settle();
    sent[0].refuse();
    await settle();
    expect([calls(), c.failed]).toEqual([[sequence(1)], 'start']);
  });
  test('a paused clean goes on without it', async () => {
    await report(STATES.paused.s);
    c.start();
    await allBack();
    expect(calls()).toEqual([START]);
  });
  test('only one pass, however it came to be the mode', async () => {
    c.setPasses(2);
    expect(c.passes).toBe(1);
    c.setMode('vac_and_mop');
    c.setPasses(3);
    c.setMode('vac_then_mop');
    expect(c.passes).toBe(1);
    await report({ ...vac });
    c.setPasses(2);
    expect(c.passes).toBe(2);
    await report(); // somebody else set it
    expect([mode(), c.passes]).toEqual(['vac_then_mop', 1]);
  });
  test('from vacuum only it goes through the water, as to vacuum and mop', async () => {
    await report({ ...vac });
    c.setMode('vac_then_mop');
    await allBack();
    expect([calls(), mode()]).toEqual([[sequence(1), 'select.select_option mop_intensity "low"'], 'vac_then_mop']);
  });
  test('a robot without it is never asked', async () => {
    c.vacuum_then_mop = false;
    c.start();
    await allBack();
    expect([calls(), mode()]).toEqual([[START], 'vac_and_mop']);
  });
});
