// The big window: what the robot is doing, where and how to clean, and care. It's built when it opens and gone when it closes.
// The frame with the top band is there in the first frame, the rest follows in places that are already reserved.
import { html, LitElement, nothing, svg, type TemplateResult } from 'lit';
import type { Control } from './control';
import { icon, ROBOT } from './draw';
import type { Icon } from './icons';
import { inkOn, layOut, type Plan, type Room, type Shape } from './map';
import {
  amount, dayText, isDue, isPreset, jobText, leftText, message, modeOf, MODES, nameOfRoom, paceOf, percentLeft, plan,
  readDetails, readRobot, timeText, washedText, whenDue, words,
  type Config, type Details, type DockJob, type Part, type Robot,
} from './robot';
import { styles } from './window-css';

/** One column, as on a phone. The same in the styles. */
const NARROW = '(max-width: 1119px)';

// ---------- words and choices ----------

interface Setting {
  key: string; name: string; icon: Icon;
  /** Its everyday options, from least to most. What else the robot has goes behind ⋯. */
  everyday: string[];
  notes?: Record<string, string>;
  /** An option that works in one mode only. */
  onlyIn?: Record<string, string>;
  /** What the row says in a mode where the setting does nothing. "Off" isn't an option: suction off is Mop only, water off is Vacuum only. */
  unused: Record<string, string>;
  mopless?: string;
}
const SETTINGS: Setting[] = [
  {
    key: 'fan_speed', name: 'Suction', icon: 'fan', everyday: ['gentle', 'quiet', 'balanced', 'turbo', 'max', 'max_plus'],
    onlyIn: { max_plus: 'vacuum' }, // with the mop, the robot would turn the water off
    unused: { mop: 'Off: this clean only mops' },
  },
  {
    key: 'mop_intensity', name: 'Water', icon: 'drop', everyday: ['low', 'medium', 'high'],
    notes: { slight: 'Less than Low', gentle: 'Between Low and Medium', moderate: 'Between Medium and High', extreme: 'More than High' },
    unused: { vacuum: 'Off: this clean only vacuums' }, mopless: 'No mop on the robot',
  },
  { key: 'mop_mode', name: 'Route', icon: 'route', everyday: ['fast', 'standard', 'deep_plus'], unused: { vacuum: 'Only used with the mop' } },
];
/** Shorter names than the robot's own ids. */
const NAMES: Record<string, string> = { max_plus: 'Max+', deep_plus: 'Deep+', smart_mode: 'Smart', custom: 'Per room' };
const nameOf = (id: string) => NAMES[id] ?? words(id);

const PRESET: Record<string, { note: string; passes: string; text: string }> = {
  smart_mode: { note: 'The robot decides', passes: 'Smart decides', text: 'The robot decides these by itself.' },
  custom: { note: 'As set in the Roborock app', passes: 'Set per room', text: 'Every room is cleaned the way it’s set in the Roborock app.' },
};
const JOBS: Record<DockJob, { icon: Icon; name: string; on: string }> = {
  mop_washing: { icon: 'wash', name: 'Wash mop', on: 'Washing' },
  mop_drying: { icon: 'dry', name: 'Dry mop', on: 'Drying' },
  dust_emptying: { icon: 'bin', name: 'Empty bin', on: 'Emptying' },
};
/** What the start button says while the dock has a problem. */
const FIRST: Record<string, string> = { water_empty: 'Refill the clean water first', waste_water_tank_full: 'Empty the dirty water first', cleaning_tank_full_or_blocked: 'Rinse the dock tray first' };
const DONE: Record<string, string> = { Wipe: 'wiped', Rinse: 'rinsed', Replace: 'replaced' }; // the first word of a part's task

const cls = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');
const say = (value: number | null, unit: string) => (value === null ? '–' : value + unit); // what Home Assistant doesn't know
const many = (n: number, word: string) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`;

/** One tile of Care. */
interface Thing {
  id: string; name: string; text: string; due: boolean;
  /** What's left in percent. `null`: nothing to show. */
  bar: number | null;
  sent?: boolean;
  /** Without a question it can't be marked now. */
  ask?: { question: string; note: string; done: string; yes(): Promise<unknown> };
}

export class VacuumWindow extends LitElement {
  config!: Config;
  control!: Control;

  private _rooms: Room[] = [];
  private _plan: Plan | null = null;
  private _size = '';
  /** False in the first frame. */
  private _full = false;
  private _editor = false;
  private _menu: { name: string; button: HTMLElement; draw: () => unknown } | null = null;
  /** The open question: "stop" or a tile in Care. One at a time. */
  private _asking: { what: string; at: number } | null = null;
  /** What a Yes in Care has done, for 5 seconds. */
  private _marked = '';
  private _markedTimer = 0;
  private _startedAt = -1000;
  private _watcher?: ResizeObserver;

  private _find = <T extends HTMLElement = HTMLElement>(selector: string) => this.renderRoot.querySelector<T>(selector);

  // ---------- opening and closing ----------

  connectedCallback() {
    super.connectedCallback();
    const { config, control } = this;
    this._rooms = (config.map?.rooms ?? []).map((room) => ({
      name: nameOfRoom(control.hass, room),
      icon: room.icon ?? control.hass.areas?.[room.area ?? '']?.icon ?? 'mdi:floor-plan',
      color: room.color ?? '#9e9e9e',
      segment: control.robot().can.send ? room.segment : undefined, // rooms go out by the robot's own numbers
      points: room.points,
    }));
    control.open(this);
    // An entry of its own in the browser's history: the phone's Back closes the window, as with Home Assistant's own dialogs.
    if (!history.state?.vacuumWindow) history.pushState({ vacuumWindow: true }, '');
    window.addEventListener('popstate', this._popped);
  }

  protected firstUpdated() {
    const dialog = this._find<HTMLDialogElement>('dialog')!;
    dialog.showModal();
    dialog.focus();
    requestAnimationFrame(() => setTimeout(() => {
      this._full = true;
      this.requestUpdate();
    }));
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('popstate', this._popped);
    this._watcher?.disconnect();
    clearTimeout(this._markedTimer);
    this.control.close(this);
  }

  private _popped = () => {
    if (!history.state?.vacuumWindow) this._gone();
  };

  private _gone() {
    this._find<HTMLDialogElement>('dialog')?.close(); // gives the focus back to the button that opened it
    this.remove();
  }

  private _close = () => {
    if (!this.isConnected) return;
    this._gone();
    if (history.state?.vacuumWindow) history.back();
  };

  /** Escape, or Back in a browser that treats it the same: first the menu, then the editor's page, then the window. */
  private _cancel = (event: Event) => {
    event.preventDefault();
    if (this._menu) this._closeMenu();
    else if (this._editor) this._closeEditor();
    else this._close();
  };

  /** Before the tapped button's own handler. A tap outside closes the window, and one beside a question is a No. */
  private _anywhere = {
    capture: true,
    handleEvent: (event: Event) => {
      const [target] = event.composedPath() as Element[];
      if (target.localName === 'dialog') this._close();
      else if (this._asking && !target.closest('.question')) this._ask('');
    },
  };

  // ---------- the map: worked out when the window opens and when its size changes ----------

  protected willUpdate() {
    if (this._full && !this._watcher && this._rooms.length) this._layOut();
  }

  private _layOut() {
    const board = this._find('.board');
    if (!board?.clientWidth) return;
    this._size = `${board.clientWidth} ${board.clientHeight}`;
    const small = matchMedia(NARROW).matches;
    const pen = document.createElement('canvas').getContext('2d');
    if (pen) pen.font = `500 ${small ? 13 : 15}px ${getComputedStyle(board).fontFamily}`;
    const measure = (text: string) => pen?.measureText(text).width ?? text.length * 8;
    this._plan = layOut(this._rooms, this.config.map!.dock, board.clientWidth, board.clientHeight,
      small ? { padding: 8, line: 16, tab: [40, 34], measure } : { padding: 10, line: 18, tab: [48, 40], measure });
  }

  protected updated() {
    if (this._menu && (this._menu.button as HTMLButtonElement).disabled) this._closeMenu();
    if (this._full && this._rooms.length && !this._watcher) {
      const again = () => {
        this._layOut();
        this.requestUpdate();
      };
      const board = this._find('.board')!;
      this._watcher = new ResizeObserver(() => { if (`${board.clientWidth} ${board.clientHeight}` !== this._size) again(); });
      this._watcher.observe(board);
      if (document.fonts?.status === 'loading') document.fonts.ready.then(again); // names are measured
    }
    // What Yes does stands right above the asked tile.
    const note = this._find('.care-head p');
    const tile = this._asking && this._find('.tile .question')?.parentElement;
    note?.style.setProperty('--at', tile ? `${Math.max(0, tile.offsetLeft - note.offsetLeft)}px` : '0px');
  }

  // ---------- taps ----------

  // "To dock" and "Stop" appear right after a start, some of it under the finger. So for a second they don't take it back.
  private _start = (run: () => void) => {
    this._startedAt = performance.now();
    run();
  };
  private _late = () => performance.now() - this._startedAt > 1000;

  private _ask(what: string) {
    this._asking = what ? { what, at: performance.now() } : null;
    this.requestUpdate();
  }

  /** Yes sleeps for its first second, so that a double tap can't answer. */
  private _question = (question: string, yes: () => void) => html`<small>${question}</small>
    <button class="no" @click=${() => this._ask('')}>No</button>
    <button class="yes" @click=${() => {
      if (performance.now() - this._asking!.at < 1000) return;
      this._ask('');
      yes();
    }}>Yes</button>`;

  private _tell(text: string) {
    clearTimeout(this._markedTimer);
    this._marked = text;
    this._markedTimer = window.setTimeout(() => { this._marked = ''; this.requestUpdate(); }, 5000);
    this.requestUpdate();
  }

  // ---------- drawing ----------

  protected render() {
    const { config, control } = this;
    const r = readRobot(control.hass, config, control.ids, control);
    const d = readDetails(control.hass, config.entity, control.ids, control);
    const name = config.name ?? control.hass.states[config.entity]?.attributes.friendly_name ?? config.entity;
    const things = this._things(r, d);
    const map = this._rooms.length > 0, rooms = map || !!control.list?.length;
    const how = d.modes.length > 0 || SETTINGS.some(({ key }) => d.set(key).options.length);
    // The clean has ended by itself, or the thing can't be marked any more.
    const { _asking: asked } = this;
    if (asked && (asked.what === 'stop' ? !r.running || r.homeward || r.offline || control.pending.stop : !things.find(({ id }) => id === asked.what)?.ask)) this._asking = null;

    return html`<dialog class=${cls(!rooms && !config.tank_washed && 'narrow')} aria-label=${name} tabindex="-1" @cancel=${this._cancel} @close=${this._close}
      @click=${this._anywhere}>
      <div class="phone-bar">${name}</div>
      <div class="body" ?inert=${this._editor}>
        <div class=${cls('win', !rooms && 'no-zone', !d.jobs.length && 'no-dock', r.offline && 'offline')}>
          ${this._drawNow(r, d, name)}
          ${rooms ? this._drawWhere(r, map) : nothing}
          ${how ? this._drawHow(r, d) : nothing}
          ${d.jobs.length ? this._drawDock(r, d) : nothing}
          ${this._drawCare(things)}
          ${this._drawGo(r)}
          ${this._menu ? html`<div class="menu-catch" @click=${this._closeMenu}></div>
            <div class="menu" role="dialog" aria-label=${this._menu.name} tabindex="-1">${this._menu.draw()}</div>` : nothing}
        </div>
      </div>
      ${this._editor ? html`<section class="editor" aria-label="Map editor">
        <button class="back" @click=${this._closeEditor}>${icon('back')}Back</button>
        <div class="no-map">${icon('plan', 40)}<b>The map editor is still in the works</b>Until it’s ready, the map is written in the card’s settings.</div>
      </section>` : nothing}
      <button class="close" aria-label="Close" @click=${this._close}>${icon('close')}</button>
    </dialog>`;
  }

  // ---------- now ----------

  private _drawNow(r: Robot, d: Details, name: string) {
    const { control: c } = this;
    const { kind, title, detail, tone } = message(r, c, name, d);
    const still = r.vacuum === 'paused' || !!c.pending.pause;
    const nothing_ = r.homeward && !r.percent; // the percentage falls to 0 on the way home
    const old = r.status === 'detaching_the_mop'; // area and time are still those of the last clean
    const led = tone === 'bad' ? '#f44336' : c.pending.start || c.pending.spot ? '#43a047' : tone === 'due' || still ? '#ffc107' : r.running ? '#43a047' : '#8a8a8a';
    const badge = kind === 'problem' ? 'alert' : tone && (kind === 'tank' ? 'water' : r.part!.icon);
    const has = (key: string) => !!c.ids[key];
    const facts = ([
      r.running ? r.percent !== null && !nothing_ && ['Done', `${r.percent}%`]
        : r.cleaned !== undefined && ['Last clean', r.offline || !r.cleaned ? '–' : words(dayText(r.cleaned))],
      has('cleaning_area') && !old && ['Area', say(r.area, ' m²')],
      has('cleaning_time') && !old && ['Time spent', say(r.minutes, ' min')],
      has('battery') && ['Battery', say(r.battery, '%')],
    ] as ([string, string] | false)[]).filter((fact) => !!fact);
    return html`<section class=${cls('now', r.running && 'run', still && 'still', tone, (r.percent === null || nothing_) && 'flat')} aria-label="Now"
      style="--led:${led};--progress:${r.percent ?? 0}%">
      <div class="now-icon">${badge ? html`<div class="badge">${icon(badge, 30)}</div>` : ROBOT_FROM_ABOVE}</div>
      <div class="now-words"><div class="now-title" aria-live="polite">${title}</div><div class="now-second">${detail}</div></div>
      ${tone === 'due' ? html`<button class="to-care" @click=${() => { this._find('.body')!.scrollTop = this._find('.care')!.offsetTop; }}>Care${icon('down', 20)}</button>` : nothing}
      ${r.problemAt === 'dock' && d.canFix ? html`<button class="act ${c.pending.fixed ? 'sent' : c.failed === 'fixed' ? 'amber' : 'red'}" ?disabled=${!!c.pending.fixed}
        @click=${() => c.fixed()}>${c.pending.fixed ? 'Checking…' : c.failed === 'fixed' ? 'Try again' : 'It’s fixed'}</button>` : nothing}
      ${facts.length ? html`<div class="facts">${facts.map((fact) => html`<div class="fact ${fact[0] === 'Battery' && (r.battery ?? 100) < 20 ? 'low' : ''}">
        <span>${fact[0]}</span><b>${fact[1]}</b></div>`)}</div>` : nothing}
    </section>`;
  }

  // ---------- where ----------

  /** The row above the map, the map, and the hint under it. During a clean the row shows what it covers, as far as that's known. */
  private _drawWhere(r: Robot, map: boolean) {
    const { control: c, _full: full } = this;
    const { what, rooms, passes, going } = plan(r, c);
    const locked = r.offline || going;
    const own = PRESET[r.mode]?.passes; // a preset brings its own
    const waits = r.can.send && !going && !own && !c.numbers(); // the robot's room numbers aren't here yet
    const missing = this._missing();
    const hint = r.offline ? '' : waits ? '×2 and ×3 wait for the robot’s list of rooms' : !map ? '' : [
      what === 'rooms' ? 'Only the current room is known'
        : what === 'zone' ? 'Only that area, not whole rooms'
        : what === null ? 'You can pick rooms once it’s home'
        : going ? 'You can pick rooms again after this clean'
        : rooms.length ? 'Tap a room again to leave it out'
        : 'Tap rooms to clean only those',
      missing === 1 ? '1 room isn’t on the map yet' : missing > 1 && `${missing} rooms aren’t on the map yet`,
    ].filter(Boolean).join(' · ');

    return html`<section class="where" aria-label="Where to clean">
      <div class="tools">${full ? html`
        <button class="whole ${what === 'home' && !r.offline ? 'on' : ''}" ?disabled=${locked} aria-pressed=${what === 'home'} @click=${() => c.pickWhole()}>${icon('house')}Whole ${r.whole}</button>
        ${r.can.send ? html`<div>
          <span>Passes</span>
          ${own ? html`<div class="not-used passes-off">${own}</div>` : html`<div class="choice passes" role="group" aria-label="Passes">
            ${[1, 2, 3].map((n) => html`<button class=${n === passes && !r.offline ? 'on' : ''} ?disabled=${locked || (waits && n > 1)} aria-pressed=${n === passes} @click=${() => c.setPasses(n)}>×${n}</button>`)}
          </div>`}
        </div>` : nothing}` : nothing}
      </div>
      <div class="zone">
        ${map ? html`<div class="board">${this._plan ? this._drawMap(r, this._plan) : nothing}</div><p class="hint">${hint}</p>` : html`<div class="no-map">
          ${icon('plan', 40)}<b>No map yet</b>Once rooms are drawn, they can be picked here.
          <button @click=${this._openEditor}>Open the map editor</button>
        </div>${hint ? html`<p class="hint">${hint}</p>` : nothing}`}
      </div>
    </section>`;
  }

  /** Rooms the robot knows and the map doesn't, by their numbers. */
  private _missing = () => (this.control.list ?? []).filter(({ segment }) => !this._rooms.some((room) => room.segment === segment)).length;

  /**
   * Home Assistant tells the current room and the total progress, not which rooms are done or still to come. Which rooms
   * were picked is known only on the screen that started the clean.
   */
  private _drawMap(r: Robot, { x, y, width, height, shapes, dock }: Plan) {
    const { what, rooms, going } = plan(r, this.control);
    const part = what === 'zone' || what === 'spot'; // only a part of a room
    // Not on its way home, nor at the dock in the middle of a clean, to wash the mop or to charge.
    const inRoom = r.running && !part && !r.homeward && !['returning', 'docked'].includes(r.vacuum);
    const isHere = ({ room }: Shape) => room.segment !== undefined && room.segment === r.segment;
    const look = (s: Shape) => {
      const picked = rooms.includes(s.room.segment!);
      return r.offline ? 'out' : (inRoom && isHere(s)) || (picked && !going) ? 'flood' : picked ? 'picked' : what === 'rooms' ? 'unknown' : rooms.length || part ? 'out' : '';
    };
    const atDock = r.place === 'dock', at = atDock ? undefined : shapes.find(isHere);
    const spot = r.offline ? null : atDock ? dock : at?.spot; // the room is known, not the spot in it
    const colors = ({ room }: Shape) => `--color:${room.color};--ink:${inkOn(room.color)}`;

    return html`<div class="drawing" style="left:${x}px;top:${y}px;width:${width}px;height:${height}px">
      <svg class="map" width=${width} height=${height}>${shapes.map((s) => {
        const { segment, name } = s.room;
        const fixed = going || r.offline || segment === undefined;
        const pick = (event: Event) => {
          if (fixed || (event instanceof KeyboardEvent && ![' ', 'Enter'].includes(event.key))) return;
          event.preventDefault();
          this.control.pickRoom(segment!);
        };
        return svg`<g class="room ${look(s)} ${fixed ? 'fixed' : ''}" style="--color:${s.room.color};--tint:${segment === undefined ? 12 : 20}%" role="button" aria-label=${name}
          aria-pressed=${rooms.includes(segment!)} aria-disabled=${fixed} tabindex=${fixed ? -1 : 0} @click=${pick} @keydown=${pick}>
          <path class="floor" d=${s.path} />
          ${s.reach ? svg`<rect class="reach" x=${s.reach.x} y=${s.reach.y} width=${s.reach.right - s.reach.x} height=${s.reach.bottom - s.reach.y} />` : nothing}
        </g>`;
      })}</svg>
      ${dock && !(at?.overDock && spot) ? html`<div class="marker parking" style="left:${dock.x}px;top:${dock.y}px;width:${dock.size - 4}px;height:${dock.size - 4}px">${icon('home')}</div>` : nothing}
      ${shapes.map((s) => {
        const here = s === at; // the robot stands there now, so what's in its way goes
        const { name: n, tab: t } = s;
        return html`<div class="label ${s.look} ${look(s)}" style=${colors(s)}>
          ${s.look === 'bare' || (here && s.hushed) ? nothing : html`<div class="name" style="left:${n.x}px;top:${n.y}px;width:${n.right - n.x}px;height:${n.bottom - n.y}px">${s.room.name}</div>`}
          ${!t || (here && s.crowded) ? nothing : html`<div class="tab ${s.left ? 'left' : ''}" style="left:${t.x}px;top:${t.y}px;width:${t.right - t.x}px;height:${t.bottom - t.y}px"><ha-icon icon=${s.room.icon}></ha-icon></div>`}
        </div>`;
      })}
      ${spot ? html`<div class="marker vacuum" style="left:${spot.x}px;top:${spot.y}px;width:${spot.size}px;height:${spot.size}px">${ROBOT_FROM_ABOVE}</div>` : nothing}
    </div>`;
  }

  // ---------- how ----------

  /** The mode can't change during a clean: the robot may have left its mop at the dock. Suction, water and route can. */
  private _drawHow(r: Robot, d: Details) {
    const { control: c, _full: full } = this;
    const mode = modeOf(r), preset = isPreset(mode);
    const locked = r.locked ? (r.homeward ? 'Once it’s home' : 'After this clean') : '';
    const settings = SETTINGS.map((s) => {
      const { now, options } = d.set(s.key);
      const known = s.everyday.filter((id) => options.includes(id));
      const everyday = known.length ? known : options.slice(0, 5); // a robot with names of its own
      return { ...s, now, everyday, rare: options.filter((id) => !everyday.includes(id)) };
    }).filter((s) => s.everyday.length);

    return html`<section class="how" aria-label="How to clean">
      ${d.modes.length ? html`<div class="modes ${d.modes.length + (d.presets.length ? 1 : 0) < 3 ? 'two' : ''}" role="group" aria-label="Mode">${full ? html`
        ${d.modes.map((id) => {
          const on = id === mode, why = on || r.offline ? '' : locked || (r.mopless ? 'No mop on it' : '');
          return html`<button class=${on && !r.offline ? 'on' : ''} ?disabled=${r.offline || !!locked || !!why} aria-pressed=${on} @click=${() => c.setMode(id)}>
            ${icon(id as Icon)}<span>${MODES[id]}${why ? html`<small>${why}</small>` : nothing}</span></button>`;
        })}
        ${d.presets.length ? this._more(d.presets.map(nameOf).join(', or '), preset ? mode : '', r.offline || !!locked,
          () => this._choices(d.presets, () => c.robot().mode, (id) => PRESET[id].note, (id) => c.setMode(id))) : nothing}` : nothing}
      </div>` : nothing}
      ${preset ? html`<div class="row unused preset" style="grid-row:span ${settings.length}">
        <div class="row-names">${settings.map((s) => html`<div class="row-name">${icon(s.icon, 20)}${s.name}</div>`)}</div>
        <div class="not-used"><b>${nameOf(mode)} is on</b><span>${PRESET[mode].text}<br>${locked ? `${locked} you can pick a mode and set them here.` : 'Pick a mode above to set them here.'}</span></div>
      </div>` : settings.map((s) => {
        const unused = (r.mopless && s.mopless) || s.unused[mode];
        return html`<div class=${cls('row', unused && 'unused', s.key !== 'fan_speed' && 'even')}>
          <div class="row-name">${icon(s.icon, 20)}${s.name}</div>
          ${unused ? html`<div class="not-used">${unused}</div>` : html`<div class="choice" role="group" aria-label=${s.name}>${full ? html`
            ${s.everyday.map((id) => {
              const only = s.onlyIn?.[id], blocked = !!only && only !== mode, on = id === s.now && !blocked;
              return html`<button class=${on && !r.offline ? 'on' : ''} ?disabled=${r.offline || blocked} aria-pressed=${on} @click=${() => c.set(s.key, id)}>
                ${nameOf(id)}${blocked ? html`<small>${MODES[only]}</small>` : nothing}</button>`;
            })}
            ${s.rare.length ? this._more(`More ${s.name.toLowerCase()} options`, s.rare.includes(s.now) ? s.now : '', r.offline,
              () => this._choices(s.rare, () => c.now(s.key), (id) => s.notes?.[id], (id) => c.set(s.key, id))) : nothing}` : nothing}
          </div>`}
        </div>`;
      })}
    </section>`;
  }

  /** ⋯ shows the name of a rare option while it's the one in use. */
  private _more(label: string, now: string, off: boolean, draw: () => unknown) {
    return html`<button class=${cls('more', now && !off && 'on')} ?disabled=${off} aria-haspopup="menu" aria-label=${label} aria-expanded=${this._menu?.name === label}
      @click=${(e: Event) => this._openMenu(e, label, draw)}>${now ? html`${nameOf(now)}${icon('down', 20)}` : icon('dots', 20)}</button>`;
  }

  // ---------- go ----------

  private _drawGo(r: Robot) {
    const { control: c } = this;
    const { pending, failed, picked, passes } = c;
    if (!this._full) return html`<section class="go"></section>`;
    const problem = !!r.error, mode = modeOf(r);
    const pause = r.going && r.can.pause;
    const starting = r.homeward ? 'Sending home…' : r.running ? 'Resuming…' : 'Starting…';
    const far = amount(r), done = far && `${far} done`;
    // Whether a dock problem matters to the next clean: one with the water doesn't, without the mop.
    const fixFirst = r.problemAt === 'dock' && !(mode === 'vacuum' && FIRST[r.problem]);

    // The settings the next clean goes out with, also those somebody else has left: "Balanced", "High water".
    const suction = mode !== 'mop' && c.now('fan_speed'), water = mode !== 'vacuum' && c.now('mop_intensity');
    const how = isPreset(mode) ? [PRESET[mode].note] : [suction && nameOf(suction) + (water ? '' : ' suction'), water && `${nameOf(water)} water`].filter(Boolean) as string[];
    // Which rooms by name, if there's space for them; the map shows them anyway.
    const names = this._rooms.filter((room) => picked.includes(room.segment!)).map((room) => room.name).join(', ');
    const where = picked.length === 1 ? 'Only this room' : picked.length ? [names, ...how].join(' · ').length < 72 && names
      : (this._rooms.length > 0 || !!c.list?.length) && `Every room${this._rooms.length && this._missing() ? ', also those not on the map' : ''}`;

    // Green is a start. With a problem the band is what counts, so it's plain. `told`: the phone shows the second line too.
    let look = problem ? '' : 'start', told = false, first = jobText(r, { rooms: picked, passes }), second = [where, ...how].filter(Boolean).join(' · ');
    if (r.waiting) [first, second] = r.homeward ? ['Go on home', ''] : ['Resume', done]; // a start wouldn't clean on
    // The way out of a problem. The start isn't locked: whether the robot refuses it isn't known.
    const way = r.problemAt === 'robot' ? 'Tap once the robot is free' : fixFirst && !r.homeward ? FIRST[r.problem] ?? 'Fix the dock first' : '';
    if (way) [second, told] = [way, true];
    if (pause) [first, second, look, told] = ['Pause', '', '', false];
    if (pending.pause) [first, second, look] = ['Pausing…', '', 'sent'];
    if (pending.spot) [first, second, look] = ['Starting…', 'A small area around the robot', 'sent'];
    if (pending.start) [first, second, look, told] = [starting, r.running || !c.started ? '' : jobText(r, c.started), 'sent', false];
    if (failed === 'start' || failed === 'pause') {
      const what = failed === 'pause' ? 'Didn’t pause.' : r.running ? 'Didn’t go on.' : 'Didn’t start.';
      [look, second, told] = [problem ? '' : 'amber', `${what} ${(failed === 'start' && way) || 'Tap to try again'}`, true];
    }
    // It waits for the answer to a stop, or to a start that was taken back. A robot that can't pause has nothing to tap meanwhile.
    const waits = !!pending.stop || (r.locked && !r.running) || (r.going && !pause);
    if (r.offline || (waits && look !== 'sent')) look = '';
    const off = r.offline || look === 'sent' || waits;

    // Only what makes sense now: a robot in its dock needs neither "To dock" nor a spot clean. Stop and Spot clean share a
    // place, Find is always the last. While a start waits, "To dock" and "Stop" take it back.
    const away = !r.offline && r.place !== 'dock', ending = this._asking?.what === 'stop';
    const working = !away && r.running && !pending.start && r.status !== 'detaching_the_mop';
    const sides = ([
      ['dock', 'dock', away || r.locked, 'home', 'To dock', 'Sending…', r.homeward || working, () => this._late() && c.dock()],
      // A clean that runs is ended only after a question.
      ['stop', 'stop', r.locked, 'stop', 'Stop', 'Stopping…', false, () => (r.running && !r.homeward ? this._ask('stop') : this._late() && c.stop())],
      ['spot', 'spot', away && !r.locked, 'spot', html`Spot<i class="wide"> clean</i>`, 'Starting…', false, () => this._start(() => c.spot())],
      ['locate', 'locate', true, 'find', 'Find', 'Calling…', false, () => c.locate()],
    ] as [keyof Robot['can'], string, boolean, Icon, unknown, string, boolean, () => void][]).filter(([can, , show]) => show && r.can[can]);

    return html`<section class="go" aria-label="Commands">
      ${r.can.start || pause ? html`<button class=${cls('main', look, (told || sides.length < 2) && 'told')} ?disabled=${off} @click=${() => (pause ? c.pause() : this._start(() => c.start()))}>
        ${icon(pause || pending.pause ? 'pause' : 'play', 32)}<span><b>${first}</b>${second && !r.offline ? html`<small>${second}</small>` : nothing}</span></button>` : nothing}
      ${ending ? html`<div class="question" style="--n:${sides.length}">${this._question(`End this clean? ${done}`, () => c.stop())}</div>`
        : sides.map(([, command, , sign, word, sent, disabled, tap]) => html`<button class=${cls('side', pending[command] && 'sent', failed === command && 'amber')}
          ?disabled=${r.offline || !!pending[command] || disabled} @click=${tap}>${icon(sign)}<span>${pending[command] ? sent : failed === command ? 'Try again' : word}</span></button>`)}
    </section>`;
  }

  // ---------- dock ----------

  /** One job at a time. While the dock washes or empties, the others wait. Drying takes hours, so it doesn't block them. */
  private _drawDock(r: Robot, d: Details) {
    const { control: c } = this;
    const away = r.place !== 'dock' || r.locked || r.offline;
    const busy = d.jobs.find((job) => c.pending[job] || (job !== 'mop_drying' && d.job(job)));
    return html`<section class="dock row" aria-label="Dock">
      <div class="row-name">${icon('home', 20)}Dock</div>
      <div class="dock-buttons">${this._full ? d.jobs.map((job) => {
        const { icon: sign, name, on: doing } = JOBS[job];
        const on = d.job(job), sent = !!c.pending[job], again = c.failed === job;
        const left = job === 'mop_drying' && d.drying ? `${timeText(d.drying)} left` : '';
        const text = sent ? (on ? 'Stopping…' : 'Starting…') : again ? 'Try again' : on && away ? doing
          : on ? html`Stop ${doing.toLowerCase()}${left ? html`<small>${left}</small>` : nothing}` : name;
        return html`<button class=${sent ? 'sent' : again ? 'amber' : on ? 'job' : ''} ?disabled=${away || sent || (!!busy && busy !== job)} aria-pressed=${on}
          @click=${() => c.toggleJob(job)}>${icon(on && !away && !sent && !again ? 'stop' : sign, 20)}<span>${text}</span></button>`;
      }) : nothing}</div>
    </section>`;
  }

  // ---------- care ----------

  /** The tank's wash and the parts' counters, all in one form. This is the only place to mark something. */
  private _things(r: Robot, d: Details): Thing[] {
    const { control: c, config } = this;
    const state = (id: string, text: string) => (c.pending[id] ? 'Working…' : c.failed === id ? 'Didn’t work. Try again' : text);
    const parts = r.parts.map((part: Part): Thing => {
      const known = !r.offline && part.left !== null, when = known ? whenDue(part, paceOf(part, d)) : null;
      const done = DONE[part.task.split(' ')[0]];
      return {
        id: part.key, name: part.name, due: known && isDue(part), bar: known ? percentLeft(part) : null, sent: !!c.pending[part.key],
        text: state(part.key, !known ? 'Not known' : when ? `${part.task.split(' ')[0]} ${when}` : leftText(part)),
        ask: d.canReset(part.key) && !r.offline && !c.pending[part.key] ? {
          question: `${part.name} ${done}?`, note: 'Its counter starts again. This can’t be undone.', done: `${part.name}: counting from 100% again`, yes: () => c.resetPart(part.key),
        } : undefined,
      };
    });
    if (!config.tank_washed) return parts;
    // The reminder is Home Assistant's own, so it can be marked while the robot is offline too.
    return [{
      id: 'tank', name: 'Dirty water tank', due: r.tank !== null && r.tank >= 7, bar: null, text: state('tank', washedText(r.washed)), sent: !!c.pending.tank,
      ask: c.pending.tank ? undefined : { question: 'Dirty water tank washed?', note: 'Its 7 days start again.', done: 'Dirty water tank: counting 7 days again', yes: () => c.tankWashed() },
    }, ...parts];
  }

  private _drawCare(things: Thing[]) {
    const { _asking: asking, _marked: marked, _full: full } = this;
    const asked = things.find(({ id }) => id === asking?.what)?.ask;
    // A part's reset button is missing in Home Assistant.
    const noReset = things.some((thing) => thing.due && !thing.ask && !thing.sent);
    const note = asked ? asked.note : marked || (noReset ? 'Reset parts in the Roborock app' : things.some((thing) => thing.ask) ? 'Tap what you’ve cleaned or replaced' : '');
    return html`<section class="care ${things.length ? '' : 'none'}" aria-label="Care">
      <div class="care-head">
        ${things.length ? html`<div class="row-name">${icon('care', 20)}Care</div>` : nothing}
        <p class=${asked || marked ? 'asking' : ''} aria-live="polite">${note}</p>
        <button class="settings" aria-haspopup="dialog" aria-expanded=${this._menu?.name === 'Robot settings'}
          @click=${(e: Event) => this._openMenu(e, 'Robot settings', this._robotSettings)}>${icon('settings', 20)}Robot settings</button>
      </div>
      <div class="care-tiles">${full ? things.map((thing) => {
        const { id, name, text, bar, due, sent, ask } = thing;
        const face = html`<span>${name}</span><span class="bar ${bar === null ? 'none' : ''}"><i style="width:${bar ?? 0}%"></i></span><small>${text}</small>`;
        return html`<div class=${cls('tile', due && 'due', !ask && !sent && 'plain')}>${ask && ask === asked
          ? html`<div class="question">${this._question(ask.question, () => void ask.yes().then(() => this.control.failed !== id && this._tell(ask.done)))}</div>`
          : ask ? html`<button class="face" @click=${() => this._ask(id)}>${face}</button>`
          : sent ? html`<button class="face sent" disabled>${face}</button>` : html`<div class="face">${face}</div>`}</div>`;
      }) : nothing}</div>
    </section>`;
  }

  // ---------- menu: under its button, or over it. Also holds the robot's settings. ----------

  private async _openMenu(event: Event, name: string, draw: () => unknown) {
    const button = event.currentTarget as HTMLElement;
    this._menu = { name, button, draw };
    this.requestUpdate();
    await this.updateComplete;
    // Under the button if there's space, else over it. On a phone neither may be enough: then the page scrolls a little.
    // There the start bar lies over the page's end, so the menu has to stop above it.
    const menu = this._find('.menu'), body = this._find('.body')!, bar = this._find('.go')!, win = this._find('.win')!;
    if (!menu) return;
    const box = (el: Element) => el.getBoundingClientRect();
    const height = menu.offsetHeight, need = height + 14;
    const end = getComputedStyle(bar).position === 'sticky' ? box(bar).top : box(body).bottom;
    const above = box(button).top - box(body).top, below = end - box(button).bottom;
    const more = body.scrollHeight - body.clientHeight - body.scrollTop; // how far it can still scroll down
    const under = below >= need || (above < need && below + more >= need);
    if (under && below < need) body.scrollTop += need - below;
    if (!under && above < need) body.scrollTop -= need - above;
    const frame = box(win), at = box(button), side = parseFloat(getComputedStyle(this).getPropertyValue('--side'));
    menu.style.left = `${Math.max(side, Math.min(at.right - frame.left, frame.width - side) - menu.offsetWidth)}px`;
    menu.style.top = `${Math.max(box(body).top + 8, under ? at.bottom + 6 : at.top - height - 6) - frame.top}px`;
    menu.focus({ preventScroll: true });
  }

  private _closeMenu = () => {
    const button = this._menu?.button;
    this._menu = null;
    this.requestUpdate();
    button?.focus({ preventScroll: true });
  };

  /** A list of options to choose from. */
  private _choices = (ids: string[], now: () => string, note: (id: string) => string | undefined, choose: (id: string) => void) => {
    const current = now();
    return ids.map((id) => html`<button class=${id === current ? 'on' : ''} aria-pressed=${id === current} @click=${() => { this._closeMenu(); choose(id); }}>
      <span>${nameOf(id)}${note(id) ? html`<small>${note(id)}</small>` : nothing}</span>${id === current ? icon('check') : nothing}</button>`);
  };

  /** What is set once and forgotten, the totals, and the way to Home Assistant's own dialog. */
  private _robotSettings = () => {
    const { control: c, config } = this;
    const { hass, ids } = c;
    const off = c.robot().offline;
    const { volume, dnd, quiet, lock, lockAt, totals, set } = readDetails(hass, config.entity, ids, c);
    const empty = set('dust_collection_mode');
    const toggle = (key: string, value: string, name: string, note: string) => html`<button role="switch" aria-checked=${value === 'on'} ?disabled=${off || !value}
      @click=${() => c.set(key, value === 'on' ? 'off' : 'on')}><span>${name}<small>${note}</small></span><i class="switch"></i></button>`;
    const louder = (sign: Icon, label: string, next: number) => html`<button aria-label=${label} ?disabled=${off || volume === null} @click=${() => c.set('volume', String(Math.min(100, Math.max(0, next))))}>${icon(sign, 20)}</button>`;
    return html`
      ${volume !== undefined ? html`<div class="item">Voice volume<div class="volume">
        ${louder('minus', 'Quieter', Math.ceil(volume! / 10) * 10 - 10)}<b>${say(volume, '%')}</b>${louder('plus', 'Louder', Math.floor(volume! / 10) * 10 + 10)}
      </div></div>` : nothing}
      ${dnd !== undefined ? toggle('dnd_switch', dnd, 'Do not disturb', quiet[0] && quiet[1] ? `${quiet[0]} to ${quiet[1]}` : 'Not known') : nothing}
      ${lock !== undefined ? toggle('child_lock', lock, 'Child lock', `Locks the buttons on the ${lockAt}`) : nothing}
      ${empty.options.length ? html`<div class="item"><span>Emptying the bin<small>How strongly the dock does it</small></span></div>
        <div class="choice" role="group" aria-label="Emptying the bin">${empty.options.map((id) => html`<button class=${id === empty.now && !off ? 'on' : ''} aria-pressed=${id === empty.now} ?disabled=${off}
          @click=${() => c.set('dust_collection_mode', id)}>${nameOf(id)}</button>`)}</div>` : nothing}
      ${volume !== undefined || dnd !== undefined ? html`<hr>` : nothing}
      ${totals ? html`<div class="item"><span>${many(totals.count, 'clean')}<small>${Math.round(totals.area).toLocaleString('en')} m² in ${many(Math.round(totals.time), 'hour')}, all together</small></span></div>` : nothing}
      ${this._rooms.length || c.list?.length ? html`<button class="arrow" @click=${this._openEditor}><span>Edit map<small>${this._rooms.length ? 'Rooms, their shapes and the dock' : 'No map yet'}</small></span>${icon('right')}</button>` : nothing}
      <button class="arrow" @click=${this._details}><span>Home Assistant details<small>Everything the robot offers</small></span>${icon('right')}</button>`;
  };

  private _details = () => {
    this._closeMenu();
    this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: this.config.entity } }));
  };

  // ---------- map editor: its place is ready, the editor itself isn't ----------

  private _openEditor = async () => {
    this._menu = null;
    this._editor = true;
    this.requestUpdate();
    await this.updateComplete;
    this._find('.editor .back')?.focus({ preventScroll: true });
  };
  private _closeEditor = () => {
    this._editor = false;
    this.requestUpdate();
  };

  static styles = styles;
}

const ROBOT_FROM_ABOVE: TemplateResult = html`<svg class="robot" viewBox="0 0 34 34" aria-hidden="true">${ROBOT}</svg>`;
