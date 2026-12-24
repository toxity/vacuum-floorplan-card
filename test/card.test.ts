// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import '../src/index';
import type { VacuumFloorplanCard } from '../src/card';
import type { Hass } from '../src/robot';
import { config, home, sample, STATES, type Sample } from '../demo/samples';

const calls = vi.fn<Hass['callService']>();
const opened = vi.fn();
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
const text = () => $('.text').textContent!.replace(/\s+/g, ' ').trim();
const tap = async (selector: string) => {
  $(selector).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(2026, 5, 10, 15) });
  calls.mockReset().mockResolvedValue(undefined);
  opened.mockReset();
  hass = undefined!;
  card = document.createElement('vacuum-floorplan-card') as VacuumFloorplanCard;
  card.setConfig(config('rover'));
  card.addEventListener('hass-more-info', (e) => opened((e as CustomEvent).detail.entityId));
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
  expect(opened).not.toHaveBeenCalled();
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

test('no answer within a minute, then the next tap works', async () => {
  await tap('.start');
  await vi.advanceTimersByTimeAsync(59_000);
  expect(text()).toBe('Starting… Whole home');
  await vi.advanceTimersByTimeAsync(1_000);
  expect(text()).toBe('The robot didn’t react Try again');
  await tap('.start');
  expect(calls).toHaveBeenCalledTimes(2);
});

test('a command Home Assistant refuses fails at once', async () => {
  calls.mockRejectedValue(new Error('no'));
  await tap('.start');
  expect(text()).toBe('The robot didn’t react Try again');
});

test('dock cancels a start: the robot that never left is not a failure', async () => {
  await tap('.start');
  await tap('.dock');
  expect(text()).toBe('Sending home…');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(text()).toBe('Cleaned today');
  await report(STATES.washing.s); // at the dock too, but in the middle of a clean
  await tap('.dock');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(text()).toBe('The robot didn’t react Try again');
});

test('⋯ and the card open the details, a greyed button swallows the tap', async () => {
  await tap('.dock'); // already home
  expect(opened).not.toHaveBeenCalled();
  await tap('.more');
  await tap('.title');
  expect(opened.mock.calls).toEqual([['vacuum.rover'], ['vacuum.rover']]);
  expect(calls).not.toHaveBeenCalled();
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

test('a robot with nothing but its state: no buttons, only the details', async () => {
  card.setConfig(config('basic'));
  card.hass = home('basic', sample(), calls);
  await card.updateComplete;
  expect(card.shadowRoot!.querySelectorAll('button')).toHaveLength(1);
  expect(text()).toBe('Docked');
  await tap('.more');
  expect(opened).toHaveBeenCalledWith('vacuum.basic');
});

test('needs a vacuum', () => expect(() => card.setConfig({ type: '', entity: 'light.lamp' })).toThrow('vacuum'));
