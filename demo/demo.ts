// The demo page: npm start, then http://127.0.0.1:8770. It isn't part of the built card and sends nothing anywhere.
// Every choice is a link and lives in the page's address, so it stays after a reload and can be shared.
import './style.css';
import '../src/index';
import { VacuumFloorplanCard } from '../src/card';
import type { Hass } from '../src/robot';
import { config, home, ROBOTS, sample, STATES, statesOf, type RobotName, type Sample } from './samples';

// Reloads after every saved change.
new EventSource('/esbuild').addEventListener('change', () => location.reload());

// What the page can show. The window will be the second entry; its maps belong to the robots in samples.ts.
const SHOW = { widget: 'vacuum-floorplan-card' };

// ---------- the choice, from the address ----------
const address = new URLSearchParams(location.search);
const choice = <T extends string>(key: string, options: T[]) => options.find((o) => o === address.get(key)) ?? options[0];
const show = choice('show', Object.keys(SHOW) as (keyof typeof SHOW)[]);
const robot = choice('robot', Object.keys(ROBOTS) as RobotName[]);
const view = choice('view', ['one', 'all']);
const state = choice('state', statesOf(robot));
const answer = choice('answer', ['late', 'now', 'never']);
const width = Number(address.get('width')) || 384;
const link = (change: object) => `?${new URLSearchParams({ show, robot, view, state, answer, width: String(width), ...change })}`;

function row(title: string, key: string, options: Record<string, string>, now: string) {
  const links = Object.entries(options).map(([value, text]) =>
    Object.assign(document.createElement('a'), { href: link({ [key]: value }), textContent: text, className: value === now ? 'on' : '' }));
  const nav = document.createElement('nav'), box = document.createElement('div');
  box.append(...links);
  nav.append(Object.assign(document.createElement('b'), { textContent: title }), box);
  document.body.append(nav);
  return box;
}
const names = (list: Record<string, { name: string }>, ids: string[]) => Object.fromEntries(ids.map((id) => [id, list[id].name]));

if (Object.keys(SHOW).length > 1) row('Show', 'show', Object.fromEntries(Object.keys(SHOW).map((id) => [id, id])), show);
row('Robot', 'robot', names(ROBOTS, Object.keys(ROBOTS)), robot);
row('View', 'view', { one: 'One state', all: 'All states' }, view);
const widths = row('Width', 'width', { 384: '384 wall tablet', 361: '361 phone' }, String(width));
const slider = Object.assign(document.createElement('input'), { type: 'range', min: '280', max: '640', value: String(width) });
const size = Object.assign(document.createElement('span'), { textContent: `${width} px` });
slider.oninput = () => {
  size.textContent = `${slider.value} px`;
  main.style.setProperty('--width', size.textContent.replace(' ', ''));
};
slider.onchange = () => location.replace(link({ width: slider.value }));
widths.append(slider, size);

// ---------- the cards ----------
/** The look of Home Assistant's own ha-card. */
customElements.define('ha-card', class extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `<style>:host { display: block; background: var(--card-background-color); border: 1px solid rgba(225, 225, 225, .12); border-radius: 12px; color: var(--primary-text-color); }</style><slot></slot>`;
  }
});

const main = document.createElement('main');
main.style.setProperty('--width', `${width}px`);

/** One card in a state. `callService` gets the taps, except the one that belongs to the state itself. */
function add(id: string, callService: Hass['callService']) {
  const { name, s, tap, fail } = STATES[id];
  let mine = true;
  const card = document.createElement(SHOW[show]) as VacuumFloorplanCard;
  card.setConfig(config(robot));
  card.hass = home(robot, s, async (...call) => {
    if (!mine) return callService(...call);
    if (fail) throw new Error('refused');
  });
  const cell = document.createElement('div');
  cell.append(Object.assign(document.createElement('a'), { href: link({ view: 'one', state: id }), textContent: name }), card);
  main.append(cell);
  card.updateComplete.then(() => {
    if (tap) card.shadowRoot!.querySelector<HTMLElement>(`button.${tap}`)!.click();
    mine = false;
  });
  return card;
}

if (view === 'all') {
  VacuumFloorplanCard.answerMs = 2 ** 31 - 1; // "Starting…" stays
  document.body.append(main);
  statesOf(robot).forEach((id) => add(id, async () => {}));
} else {
  row('State', 'state', names(STATES, statesOf(robot)), state);
  if (ROBOTS[robot].has.length) row('Answers', 'answer', { late: 'After 3 s', now: 'At once', never: 'Never: the card gives up after 6 s, for real after a minute' }, answer);
  if (answer === 'never') VacuumFloorplanCard.answerMs = 6000;

  const log = document.createElement('pre');
  const write = (text: string) => log.prepend(`${new Date().toLocaleTimeString('en-GB')}  ${text}\n`);
  log.append('Tap the card: what it would send to Home Assistant is written here.');

  let s = STATES[state].s, timer = 0;
  const later = (change: Partial<Sample>, then?: () => void) => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      s = { ...s, ...change };
      card.hass = home(robot, s, act);
      then?.();
    }, answer === 'now' ? 50 : 3000);
  };
  const act: Hass['callService'] = async (domain, service, data) => {
    write(`${domain}.${service} ${JSON.stringify(data)}`);
    if (answer === 'never') return;
    if (service === 'start') later({ ...(!s.cleaning && { progress: 1, minutes: 1, area: 1 }), vacuum: 'cleaning', status: 'cleaning', cleaning: true, dockError: 'ok', error: 'none' });
    if (service === 'pause') later({ vacuum: 'paused', status: 'paused' });
    if (service === 'return_to_base') later({ vacuum: 'returning', status: 'returning_home', cleaning: false }, () => later(sample({ mode: s.mode })));
  };
  const card = add(state, act);
  card.addEventListener('hass-more-info', (e) => write(`opens the details of ${(e as CustomEvent).detail.entityId}`));
  document.body.append(main, log);
}
