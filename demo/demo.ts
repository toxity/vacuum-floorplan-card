// The demo page: npm start, then http://127.0.0.1:8770. It isn't part of the built card and sends nothing anywhere.
// Here are only the choices; the card itself is in a frame of the chosen screen's size (frame.ts).
import './style.css';
import { answer, house, link, robot, screen, SCREENS, show, SHOW, state, view, width } from './choice';
import { GROUPS, HOMES, ROBOTS, STATES, statesOf } from './samples';

// Reloads after every saved change. The browser keeps pages you left, and allows six connections at once: without closing
// them, the page would hang after a few choices.
const changes = new EventSource('/esbuild');
changes.addEventListener('change', () => location.reload());
addEventListener('pagehide', () => changes.close());
addEventListener('pageshow', ({ persisted }) => persisted && location.reload());

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: object = {}, ...inside: (Node | string)[]) => {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...inside);
  return element;
};
const [tools, side, main, footer] = ['.tools', 'aside', 'main', 'footer'].map((place) => document.querySelector<HTMLElement>(place)!);

/** A titled set of links; `now` is the chosen one. Each says what it changes in the address. */
const choices = (title: string, links: { text: string; change: object; now: boolean }[]) => el('nav', { ariaLabel: title || 'States' },
  ...(title ? [el('h2', {}, title)] : []),
  ...links.map(({ text, change, now }) => el('a', { href: link(change), ariaCurrent: now ? 'true' : null }, text)));
const options = (key: string, texts: Record<string, string>, now: string) =>
  Object.entries(texts).map(([value, text]) => ({ text, change: { [key]: value }, now: value === now }));
const names = (things: Record<string, { name: string }>) => Object.fromEntries(Object.entries(things).map(([id, { name }]) => [id, name]));

// ---------- the side: robots and states ----------
side.append(
  choices('Robot', options('robot', names(ROBOTS), robot)),
  ...(show === 'widget' ? [choices('', [{ text: 'All states', change: { view: 'all' }, now: view === 'all' }])] : []),
  ...GROUPS.map((title) => ({ title, ids: statesOf(robot, show === 'window').filter((id) => STATES[id].group === title) })).filter(({ ids }) => ids.length)
    .map(({ title, ids }) => choices(title, ids.map((id) => ({ text: STATES[id].name, change: { view: 'one', state: id }, now: view === 'one' && id === state })))),
);
// Every choice loads the page anew: the list stays where it was, with the chosen state in sight.
side.scrollTop = Number(sessionStorage.scroll ?? 0);
side.querySelector('nav + nav [aria-current]')?.scrollIntoView({ block: 'nearest' });
side.onscroll = () => (sessionStorage.scroll = side.scrollTop);

// ---------- the bar: how to show it ----------
tools.append(choices('Show', options('show', SHOW, show)), choices('Screen', options('screen', names(SCREENS), screen)));
if (robot === 'rover' && show === 'window') tools.append(choices('Home', options('home', names(HOMES), house)));
if (show === 'widget' && screen === 'tablet') {
  const slider = el('input', { type: 'range', min: '280', max: '640', value: String(width), ariaLabel: 'Width of the widget' });
  const size = el('span', {}, `${width} px`);
  slider.oninput = () => {
    size.textContent = `${slider.value} px`;
    frame.contentDocument!.body.style.setProperty('--width', `${slider.value}px`);
  };
  slider.onchange = () => location.replace(link({ width: slider.value }));
  tools.append(el('nav', {}, el('h2', {}, 'Width'), slider, size));
}

// ---------- the screen, smaller if the page has no space for it ----------
const [wide, high] = SCREENS[screen].size;
const frame = el('iframe', { src: link({}, 'frame.html'), title: SCREENS[screen].name });
const place = el('div', {}, frame);
main.append(place);
frame.style.cssText = `width:${wide}px;height:${high}px`;
const fit = () => {
  const scale = Math.min(1, (main.clientWidth - 48) / wide);
  frame.style.transform = `scale(${scale})`;
  place.style.cssText = `width:${wide * scale}px;height:${frame.offsetHeight * scale}px`;
};
new ResizeObserver(fit).observe(main);
new ResizeObserver(fit).observe(frame);

// ---------- under it: what the card sends ----------
if (view === 'one') {
  const log = el('pre', {}, 'Tap a button: what it would send to Home Assistant is written here.');
  addEventListener('card-log', (e) => log.prepend(`${new Date().toLocaleTimeString('en-GB')}  ${(e as CustomEvent).detail}\n`));
  if (ROBOTS[robot].features) {
    footer.append(choices('Robot answers', options('answer', { late: 'After 3 s', now: 'At once', never: 'Never' }, answer)));
    if (answer === 'never') log.append('\nThe robot never answers: the card gives up after 6 s, for real after a minute.');
  }
  footer.append(log);
}
