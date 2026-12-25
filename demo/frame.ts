// The screen inside the demo page: a dashboard with the card on it, in a frame as wide as the real screen. So card and
// window look as they do there.
import './screen.css';
import '../src/index';
import type { VacuumFloorplanCard } from '../src/card';
import { Control, controlOf, controls } from '../src/control';
import { answer, house, link, robot, show, state, view, width } from './choice';
import { ICONS } from './icons';
import { DemoRobot } from './robot';
import { config, GROUPS, home, maps, sample, STATES, statesOf } from './samples';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: object = {}, ...inside: (Node | string)[]) => {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...inside);
  return element;
};
/** Writes under the card what it sends. */
const log = (text: string) => parent.dispatchEvent(new CustomEvent('card-log', { detail: text }));

// ---------- stand-ins for Home Assistant's own elements ----------
customElements.define('ha-card', class extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `<style>:host { display: block; background: var(--card-background-color); border: 1px solid rgba(225, 225, 225, .12); border-radius: 12px; color: var(--primary-text-color); }</style><slot></slot>`;
  }
});
customElements.define('ha-icon', class extends HTMLElement {
  static observedAttributes = ['icon'];
  attributeChangedCallback(_: string, __: string, name: string) {
    this.attachShadow({ mode: 'open' }).innerHTML = `<style>:host, svg { display: block; width: var(--mdc-icon-size, 24px); height: var(--mdc-icon-size, 24px); fill: currentColor; }</style><svg viewBox="0 0 24 24"><path d="${ICONS[name] ?? ICONS['mdi:floor-plan']}" /></svg>`;
  }
});

/** One card in a state. Its commands go nowhere until the state is reached, then to `robot`. */
function add(id: string, live: boolean) {
  const { name, s, before, past, tap, fail } = STATES[id];
  for (const kept of ['', '/at-once']) localStorage.removeItem(`vacuum-floorplan-card/${config(robot).entity}${kept}`); // what the last state started and picked
  controls.clear(); // side by side, every card needs a record of its own
  const card = document.createElement('vacuum-floorplan-card') as VacuumFloorplanCard;
  const settings = config(robot, house);
  card.setConfig(settings);
  const control = controlOf(settings.entity);
  const silent = async (_: string, service: string) => {
    if (service === 'get_maps') return maps(robot);
    if (fail) throw new Error('refused');
    // The return of these calls is an answer by itself, so they hang.
    if (service === 'locate' || service === 'return_to_base') await new Promise(() => {});
  };
  const news = (over: object) => { card.hass = home(robot, sample(over), silent); };
  if (before) news({ ...s, vacuum: before });
  if (past) {
    news({});
    // As if the window were open, because only there rooms are picked.
    const window = { requestUpdate() {} };
    control.open(window);
    past(control, news);
    news(s);
    control.close(window);
  }
  news(s);
  if (tap) {
    const window = { requestUpdate() {} };
    control.open(window);
    tap(control);
    control.close(window);
  }
  if (live) {
    const demo = new DemoRobot(robot, s, { late: 3000, now: 50, never: Infinity }[answer]!, (hass) => { card.hass = hass; }, log, { late: id === 'late', more: id === 'unmapped' });
    setTimeout(() => { card.hass = demo.hass(); });
  }
  document.body.append(el('div', {}, ...(view === 'all' ? [el('a', { href: link({ view: 'one', state: id }, 'index.html'), target: '_top' }, name)] : []), card));
  return card;
}

document.body.className = view;
document.body.style.setProperty('--width', `${width}px`);
if (view === 'all') {
  Control.answerMs = 2 ** 31 - 1; // "Starting…" stays
  for (const title of GROUPS) {
    const ids = statesOf(robot).filter((id) => STATES[id].group === title);
    if (ids.length) document.body.append(el('h2', {}, title));
    ids.forEach((id) => add(id, false));
  }
  const fit = () => { (frameElement as HTMLElement | null)?.style.setProperty('height', `${document.body.offsetHeight}px`); };
  new ResizeObserver(fit).observe(document.body);
} else {
  if (answer === 'never') Control.answerMs = 6000;
  const card = add(state, true);
  card.addEventListener('hass-more-info', (e) => log(`opens Home Assistant's own dialog for ${(e as CustomEvent).detail.entityId}`));
  if (show === 'window') card.updateComplete.then(() => card.shadowRoot!.querySelector<HTMLElement>('.more')!.click());
}
