// @vitest-environment jsdom
// The big window: opening, closing, what is left behind, and what it says for every state and robot.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import './dialog';
import '../src/index';
import type { VacuumFloorplanCard } from '../src/card';
import { Control, controlOf, controls } from '../src/control';
import type { Config, Hass } from '../src/robot';
import type { VacuumWindow } from '../src/window';
import { config, home, HOMES, maps, ROBOTS, sample, STATES, statesOf, type HomeName, type RobotName, type Sample } from '../demo/samples';

const calls = vi.fn<Hass['callService']>();
let card: VacuumFloorplanCard;
let robot: RobotName;

const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const report = async (over: Partial<Sample> = {}) => {
  card.hass = home(robot, sample(over), calls);
  await settle();
};
const show = async (which: RobotName, over: Partial<Sample> = {}, settings: Partial<Config> = {}) => {
  card?.remove();
  controls.clear();
  robot = which;
  calls.mockReset().mockImplementation(async (_, service) => (service === 'get_maps' ? maps(which) : undefined));
  card = document.createElement('vacuum-floorplan-card') as VacuumFloorplanCard;
  card.setConfig({ ...config(which), ...settings });
  document.body.append(card);
  await report(over);
};
const open_ = () => card.shadowRoot!.querySelector<VacuumWindow>('vacuum-floorplan-window');
const all = (selector: string) => [...open_()!.shadowRoot!.querySelectorAll<HTMLElement>(selector)];
const $ = (selector: string) => all(selector)[0];
const click = async (target: HTMLElement | undefined) => {
  target!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  await settle();
};
const button = (word: string) => all('button').find((b) => b.textContent!.includes(word) || b.ariaLabel === word || b.getAttribute('aria-label') === word);
const room = (name: string) => all('.room').find((r) => r.getAttribute('aria-label') === name);
/** Opens it and waits until all of it is there. */
const open = async () => {
  card.shadowRoot!.querySelector<HTMLElement>('.more')!.click();
  await settle(50);
};
const words = () => {
  const copy = $('dialog').cloneNode(true) as HTMLElement;
  const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT), texts: string[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode.nodeValue!.trim());
  return texts.filter(Boolean).join(' ');
};
const services = () => calls.mock.calls.map(([, service]) => service).filter((service) => service !== 'get_maps');

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(2026, 5, 10, 15) });
  localStorage.clear();
  history.replaceState(null, '');
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(396);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(318);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  await show('rover');
});
afterEach(() => {
  card.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('opening', () => {
  test('until the tap nothing of the window exists', async () => {
    const listen = vi.spyOn(window, 'addEventListener');
    await report(STATES.cleaning.s);
    expect(open_()).toBeNull();
    expect(calls).not.toHaveBeenCalled();
    expect(listen).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  test('the first frame has the band and the places, then the rest follows', async () => {
    card.shadowRoot!.querySelector<HTMLElement>('.more')!.click();
    await open_()!.updateComplete;
    expect($('.now-title').textContent).toBe('Ready');
    expect(all('.where, .how, .dock, .care, .go')).toHaveLength(5);
    expect(all('.board > *, .modes > *, .tile, .go > *')).toHaveLength(0);
    await settle(50);
    expect([all('.room').length, all('.modes button').length, all('.tile').length, all('.go button').length]).toEqual([5, 4, 6, 2]);
  });
  test('the rooms are asked for once, and nothing waits for them', async () => {
    await show('rover', {}, { vacuum_then_mop: undefined });
    calls.mockImplementation(() => new Promise(() => {}));
    await open();
    await report({ battery: 99 });
    expect(calls.mock.calls).toEqual([['roborock', 'get_maps', { entity_id: 'vacuum.rover' }, undefined, false, true]]);
    expect(all('.room')).toHaveLength(5);
    expect($('.hint').textContent).toBe('×2 and ×3 wait for the robot’s list of rooms');
  });
});

describe('closing', () => {
  const ways: Record<string, () => unknown> = {
    '✕': () => $('.close').click(),
    'Escape': () => $('dialog').dispatchEvent(new Event('cancel', { cancelable: true })),
    'a tap outside': () => $('dialog').click(),
    'Back': () => history.back(),
  };
  test.each(Object.keys(ways))('%s, and nothing is left', async (way) => {
    await open();
    ways[way]();
    await settle(20); // jsdom goes back in its own time
    expect(open_()).toBeNull();
    expect(history.state).toBeNull();
    const draw = vi.spyOn(card, 'requestUpdate');
    card.hass = home('rover', sample({ volume: 10 }), calls);
    expect(draw).toHaveBeenCalledTimes(1); // the entities are new objects; only the card still listens
  });
  test('Back from Home Assistant’s own dialog over it leaves it open', async () => {
    await open();
    history.replaceState({ ...history.state, opensDialog: true }, ''); // as Home Assistant does it
    history.pushState({ dialog: 'ha-more-info-dialog' }, '');
    history.back();
    await settle(20);
    expect(open_()).not.toBeNull();
    history.back();
    await settle(20);
    expect(open_()).toBeNull();
  });
  test('Escape goes back one step: the menu, the window', async () => {
    const escape = async () => { ways.Escape(); await settle(); };
    await open();
    await click(button('Robot settings'));
    await escape();
    expect(all('.menu')).toHaveLength(0);
    expect(open_()).not.toBeNull();
    await escape();
    expect(open_()).toBeNull();
  });
  test('in the middle of a start: the widget says how it goes', async () => {
    calls.mockImplementation(() => new Promise(() => {}));
    await open();
    await click($('.main'));
    ways['✕']();
    await settle(20);
    expect(card.shadowRoot!.querySelector('.title')!.textContent).toBe('Starting…');
    await report(STATES.cleaning.s);
    expect(vi.getTimerCount()).toBe(0);
  });
  test('while the first frame is on its way', async () => {
    card.shadowRoot!.querySelector<HTMLElement>('.more')!.click();
    card.remove();
    await settle(100);
    expect(controlOf('vacuum.rover')).toBeInstanceOf(Control);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('drawing again', () => {
  test('only for this robot', async () => {
    await open();
    const drawn = vi.spyOn(open_() as unknown as { render(): unknown }, 'render');
    const { hass } = controlOf('vacuum.rover');
    for (let i = 0; i < 100; i++) card.hass = { ...hass, states: { ...hass.states, 'light.lamp': { state: String(i), attributes: {} } } };
    await settle();
    expect(drawn).not.toHaveBeenCalled();
  });
});

describe('commands', () => {
  test('a running clean ends only after a question, whose Yes sleeps for a second', async () => {
    await show('rover', STATES.cleaning.s);
    await open();
    await click(button('Stop'));
    expect(words()).toContain('End this clean? 62% done');
    await click(button('Yes'));
    expect(services()).toEqual([]);
    await settle(1000);
    await click(button('Yes'));
    expect(services()).toEqual(['stop']);
  });
  test('a tap beside the question is a No', async () => {
    await show('rover', STATES.cleaning.s);
    await open();
    await click(button('Stop'));
    await click($('.now'));
    expect(words()).not.toContain('End this clean?');
  });
  test('To dock and Stop appear under the finger, so they sleep for a second after a start', async () => {
    await show('rover', {}, { vacuum_then_mop: undefined });
    calls.mockImplementation(() => new Promise(() => {}));
    await open();
    await click($('.main'));
    await click(button('To dock'));
    expect(services()).toEqual(['start']);
    await settle(1100);
    await click(button('To dock'));
    expect($('.now-title').textContent).toBe('Sending home…');
  });
  test('rooms picked on the map, twice', async () => {
    await show('rover', {}, { vacuum_then_mop: undefined });
    await open();
    await click(room('Bedroom'));
    await click(room('Living Room'));
    await click(button('×2'));
    expect($('.main').textContent!.replace(/\s+/g, ' ').trim()).toBe('Vacuum and mop 2 rooms twiceLiving Room, Bedroom · Balanced · Low water');
    await click($('.main'));
    expect(calls.mock.calls[calls.mock.calls.length - 1][2]).toEqual({ entity_id: 'vacuum.rover', command: 'app_segment_clean', params: [{ segments: [2, 3], repeat: 2, clean_order_mode: 0 }] });
  });
  test('a room without a number can’t be picked', async () => {
    await show('rover', {}, { map: HOMES.small.map });
    await open();
    await click(room('Study'));
    expect(controlOf('vacuum.rover').picked).toEqual([]);
    expect(all('.room.off').map((r) => r.getAttribute('aria-label'))).toEqual(['Study']);
  });
  test('a robot that takes no rooms doesn’t show them all as left out', async () => {
    await show('simple', {}, { map: HOMES.map.map });
    await open();
    expect([all('.room.fixed').length, all('.room.off').length]).toEqual([5, 0]);
  });
  test.each(['map', 'none'] as const)('nothing leads to an editor: %s', async (house) => {
    await show('rover', {}, { map: HOMES[house].map });
    await open();
    await click(button('Robot settings'));
    expect(words()).toContain('Home Assistant details');
    expect(words()).not.toMatch(/edit/i);
  });
  test('a part starts again only after a Yes', async () => {
    await open();
    await click(all('.tile button')[3]);
    expect(words()).toContain('Side brush replaced?');
    await settle(1000);
    await click(button('Yes'));
    expect(services()).toEqual(['press']);
    expect($('.care-head p').textContent).toBe('Side brush: counting from 100% again');
    await settle(5000);
    expect($('.care-head p').textContent).toBe('Tap what you’ve cleaned or replaced');
  });
  test('Home Assistant’s own dialog', async () => {
    const more = vi.fn();
    card.addEventListener('hass-more-info', (e) => more((e as CustomEvent).detail.entityId));
    await open();
    await click(button('Robot settings'));
    await click(button('Home Assistant details'));
    expect(more).toHaveBeenCalledWith('vacuum.rover');
  });
});

describe('which room it cleans', () => {
  const lit = () => all('.room.flood').map((r) => r.getAttribute('aria-label'));
  const title = () => $('.now-title').textContent;
  test('one that was picked here, not the ones it drives through', async () => {
    await open();
    await click(room('Living Room'));
    await click($('.main'));
    await report({ ...STATES.leaving.s, status: 'segment_cleaning', room: 'Hallway' });
    expect([title(), lit()]).toEqual(['On its way', []]);
    expect(words()).not.toMatch(/71 m²|68 min/); // of the last clean
    await report(STATES.way.s);
    expect([title(), lit()]).toEqual(['On its way', []]);
    await report(STATES.rooms.s);
    expect([title(), lit()]).toEqual(['Cleaning Living Room', ['Living Room']]);
    await report({ ...STATES.rooms.s, room: 'Hallway' }); // along the edge of a room the robot counts as next door
    expect([title(), lit()]).toEqual(['Cleaning', []]);
    expect(card.shadowRoot!.querySelector('.title')!.textContent).toBe('45% Cleaning');
  });
  test('rooms started elsewhere: the one it’s in, once the floor there is begun', async () => {
    await open();
    await report(STATES.way.s);
    expect([title(), lit()]).toEqual(['On its way', []]);
    expect(card.shadowRoot!.querySelector('.title')!.textContent).toBe('On its way');
    await report(STATES.elsewhere.s);
    expect([title(), lit()]).toEqual(['Cleaning Living Room', ['Living Room']]);
  });
});

describe('what a robot doesn’t offer isn’t there', () => {
  test('without a dock that works, rooms and a route', async () => {
    await show('scout');
    await open();
    expect(all('.where, .dock')).toHaveLength(0);
    expect(words()).not.toMatch(/Route|Passes|Mop only|Dirty water|Cleaning tray|Emptying|undefined/);
    expect(words()).toContain('Vacuum the whole basement');
    await click(button('Robot settings'));
    expect(words()).toContain('Locks the buttons on the robot');
  });
  test('with three commands and its state', async () => {
    await show('simple');
    await open();
    expect(all('.how, .dock, .where, .tile, .fact')).toHaveLength(0);
    expect(all('.go button').map((b) => b.textContent!.trim())).toEqual(['Clean the whole home']);
    await click(button('Robot settings'));
    expect(all('.menu button')).toHaveLength(1);
  });
  test('the reset buttons: the parts are plain, and one that’s due says where to reset it', async () => {
    await show('rover', STATES.noreset.s);
    await open();
    expect(all('.tile button')).toHaveLength(1); // the tank
    expect($('.care-head p').textContent).toBe('Reset parts in the Roborock app');
  });
  test('no tank tile without its reminder', async () => {
    await show('rover', {}, { tank_washed: undefined });
    await open();
    expect(words()).not.toContain('Dirty water tank');
  });
});

describe('Vacuum, then mop', () => {
  const modes = () => all('.modes button').map((b) => b.textContent!.trim());
  const passes = () => all('.passes button').map((b) => (b as HTMLButtonElement).disabled);
  test('is the first mode, with one pass only', async () => {
    await show('rover');
    await open();
    expect(modes()).toEqual(['Vacuum, then mop', 'Vacuum only', 'Mop only', '']);
    expect(passes()).toEqual([false, true, true]);
    expect(words()).toContain('Vacuum, then mop the whole home');
  });
  test('then both at once is one of the rare modes, with all passes', async () => {
    await show('rover');
    await open();
    await click($('.modes .more'));
    await click(all('.menu button').find((b) => b.textContent!.includes('Vacuum and mop')));
    expect(modes()[3]).toBe('Vacuum and mop');
    expect(passes()).toEqual([false, false, false]);
    expect(words()).toContain('Vacuum and mop the whole home');
  });
  test('a robot without it has both at once as the first', async () => {
    await show('rover', {}, { vacuum_then_mop: undefined });
    await open();
    expect(modes()).toEqual(['Vacuum and mop', 'Vacuum only', 'Mop only', '']);
  });
});

describe.each(Object.keys(ROBOTS) as RobotName[])('every state of %s', (which) => {
  test.each(statesOf(which, true))('%s: no holes in the texts', async (id) => {
    for (const house of which === 'rover' ? Object.keys(HOMES) as HomeName[] : ['none' as const]) {
      const { s, before, past, tap } = STATES[id];
      await show(which, before ? { ...s, vacuum: before } : {}, { map: HOMES[house].map });
      calls.mockImplementation((_, service) => (service === 'get_maps' ? Promise.resolve(maps(which)) : new Promise(() => {})));
      const control = controlOf(config(which).entity);
      await open();
      past?.(control, (over) => { card.hass = home(which, sample(over), calls); });
      await report(s);
      tap?.(control);
      await settle(50);
      for (const menu of ['', 'Robot settings']) {
        if (menu) await click(button(menu));
        expect(words()).not.toMatch(/undefined|null|NaN|false|true|\[object|· ·|\s·$/);
        expect(all('button').filter((b) => !b.textContent!.trim() && !b.getAttribute('aria-label'))).toEqual([]);
      }
    }
  });
});
