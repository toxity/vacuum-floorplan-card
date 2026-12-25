// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import './dialog';
import '../src/index';
import type { VacuumFloorplanCard } from '../src/card';
import { controls } from '../src/control';
import type { Hass } from '../src/robot';
import { config, home, sample, STATES, type Sample } from '../demo/samples';

const calls = vi.fn<Hass['callService']>();
let card: VacuumFloorplanCard;
let hass: Hass;

const report = async (over: Partial<Sample>) => {
  // Like Home Assistant: a new object each time, the same parts where nothing changed.
  const next = home('rover', sample(over), calls);
  for (const [id, e] of Object.entries(next.states)) if (e!.state === hass?.states[id]?.state) next.states[id] = hass.states[id];
  hass = hass ? { ...next, entities: hass.entities, devices: hass.devices } : next;
  card.hass = hass;
  await card.updateComplete;
};
const $ = (selector: string) => card.shadowRoot!.querySelector<HTMLElement>(selector)!;
const at = () => $('ha-card').style.getPropertyValue('--at');
const text = () => $('.text').textContent!.replace(/\s+/g, ' ').trim();
const tap = async (selector: string) => {
  $(selector).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(2026, 5, 10, 15) });
  calls.mockReset().mockResolvedValue(undefined);
  controls.clear();
  localStorage.clear();
  hass = undefined!;
  card = document.createElement('vacuum-floorplan-card') as VacuumFloorplanCard;
  card.setConfig({ ...config('rover'), vacuum_then_mop: undefined });
  document.body.append(card);
  await report({});
});
afterEach(() => {
  card.remove();
  vi.useRealTimers();
});

test('start: sent once, answered at once, until the robot reports', async () => {
  await tap('.start');
  await tap('.start');
  expect(calls.mock.calls).toEqual([['vacuum', 'start', { entity_id: 'vacuum.rover' }]]);
  expect(text()).toBe('Starting… Whole home');
  await report({ battery: 99 }); // not an answer
  expect(text()).toBe('Starting… Whole home');
  await report(STATES.cleaning.s);
  expect(text()).toBe('62% Kitchen 57 min · 54 m² · battery 71%');
  await vi.advanceTimersByTimeAsync(120_000);
  expect(text()).toBe('62% Kitchen 57 min · 54 m² · battery 71%');
});

test('pause and dock', async () => {
  await report(STATES.cleaning.s);
  await tap('.pause');
  await tap('.dock');
  expect(calls.mock.calls.map((c) => c[1])).toEqual(['pause', 'return_to_base']);
  expect(text()).toContain('Sending home…');
});

test('no answer within a minute: says so for a minute, and the next tap works', async () => {
  await tap('.start');
  await vi.advanceTimersByTimeAsync(59_000);
  expect(text()).toBe('Starting… Whole home');
  await vi.advanceTimersByTimeAsync(1_000);
  expect(text()).toBe('The robot didn’t react Try again');
  await tap('.start');
  expect(calls).toHaveBeenCalledTimes(2);
  expect(text()).toBe('Starting… Whole home');
  await vi.advanceTimersByTimeAsync(60_000 + 59_000);
  expect(text()).toBe('The robot didn’t react Try again');
  await vi.advanceTimersByTimeAsync(1_000);
  expect(text()).toBe('Cleaned today');
  expect(vi.getTimerCount()).toBe(0);
});

test('a pause that got no answer: back to the clean after a minute, though nothing changed', async () => {
  await report(STATES.cleaning.s);
  await tap('.pause');
  await vi.advanceTimersByTimeAsync(120_000);
  expect(text()).toBe('62% Kitchen 57 min · 54 m² · battery 71%');
});

test('start, the mop comes off, then pause: as the robot reported it', async () => {
  await tap('.start');
  await report(STATES.detaching.s);
  expect(text()).toBe('Detaching the mop battery 100%');
  expect($('.dock').ariaDisabled).toBeNull();
  expect(at()).toBe('0');
  await tap('.pause');
  expect(calls.mock.calls.map((c) => c[1])).toEqual(['start', 'pause']);
});

test('idle: drawn where it was seen last, or not at all', async () => {
  const idle = { vacuum: 'idle', status: 'idle' };
  await report(idle); // after docked
  expect([text(), at()]).toEqual(['Cleaned today', '0']);
  await report(STATES.cleaning.s);
  await report(idle);
  expect([text(), at()]).toEqual(['Stopped Not in its dock · battery 100%', '0.75']);
  expect($('.robot')).not.toBeNull();

  // The connection drops: it may have gone anywhere meanwhile.
  card.hass = { ...hass, connected: false };
  await report({ ...idle, battery: 99 });
  expect(text()).toBe('Idle Cleaned today');
  expect($('.robot')).toBeNull();
  await report({});
  expect([text(), at()]).toEqual(['Cleaned today', '0']);
});

test('a command Home Assistant refuses fails at once', async () => {
  calls.mockRejectedValue(new Error('no'));
  await tap('.start');
  expect(text()).toBe('The robot didn’t react Try again');
});

test('dock cancels a start: the robot that never left is done once the call is back', async () => {
  let back = () => {};
  await tap('.start');
  calls.mockReturnValueOnce(new Promise<void>((done) => { back = done; }));
  await tap('.dock');
  expect(text()).toBe('Sending home…');
  back();
  await vi.advanceTimersByTimeAsync(0);
  expect(text()).toBe('Cleaned today');
  await report(STATES.washing.s); // at the dock too, but in the middle of a clean
  await tap('.dock');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(text()).toBe('The robot didn’t react Try again');
});

test('only ⋯ opens the window', async () => {
  const window = () => card.shadowRoot!.querySelector('vacuum-floorplan-window');
  for (const nothing of ['ha-card', '.main', '.title', '.floor', '.robot', '.buttons', '.dock' /* already home */]) await tap(nothing);
  expect(window()).toBeNull();
  await tap('.more');
  await tap('.more');
  expect(card.shadowRoot!.querySelectorAll('vacuum-floorplan-window')).toHaveLength(1);
  card.remove(); // Home Assistant shows another page
  expect(window()).toBeNull();
});

test('draws again only when one of its entities changes, or the day', async () => {
  const drawn = vi.spyOn(card as unknown as { render(): unknown }, 'render');
  const lamp = (state: string) => { card.hass = hass = { ...hass, states: { ...hass.states, 'light.lamp': { state, attributes: {} } } }; };
  for (let i = 0; i < 100; i++) lamp(i % 2 ? 'on' : 'off');
  await card.updateComplete;
  expect(drawn).not.toHaveBeenCalled();
  await report({ battery: 99 });
  expect(drawn).toHaveBeenCalledTimes(1);
  vi.setSystemTime(new Date(2026, 5, 11, 0, 1));
  lamp('off');
  await card.updateComplete;
  expect(text()).toBe('Cleaned yesterday');
  expect(vi.getTimerCount()).toBe(0);
});

test('a robot with nothing but its state: no buttons, only ⋯', async () => {
  card.setConfig(config('basic'));
  card.hass = home('basic', sample(), calls);
  await card.updateComplete;
  expect(card.shadowRoot!.querySelectorAll('button')).toHaveLength(1);
  expect(text()).toBe('Docked');
  await tap('.more');
  expect(calls.mock.calls.map((c) => c[1])).toEqual(['get_maps']); // the window is open
});

test('needs a vacuum', () => expect(() => card.setConfig({ type: '', entity: 'light.lamp' })).toThrow('vacuum'));
