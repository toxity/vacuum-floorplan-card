// The small widget: the robot, seen from above, on a strip of floor with its dock on the left.
// While it cleans, the floor behind it is clean and dust lies ahead. At rest, more dust means more days since the last clean.
import { css, html, LitElement, nothing, svg, unsafeCSS } from 'lit';
import { controlOf, type Control } from './control';
import { icon, ROBOT } from './draw';
import type { Icon } from './icons';
import { message, MOVES, readRobot, type Config, type Hass } from './robot';
import type { VacuumWindow } from './window';

// The floor and the dust are pictures that repeat, so the strip can have any width.
const picture = (width: number, inner: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="44">${inner}</svg>`)}")`;
const BOARDS = picture(260, '<path d="M0 14.5H260M0 29.5H260M58 0V14M150 0V14M232 0V14M96 15V29M196 15V29M40 30V44M132 30V44M214 30V44" stroke="#fff" stroke-opacity=".06"/>');
// Even scatter (a golden-ratio sequence), so the first few specks are spread over the whole strip too.
const SPECKS = Array.from({ length: 56 }, (_, i) => {
  const x = 6 + ((i * 0.7549 + 0.62) % 1) * 228, y = 5 + ((i * 0.5698 + 0.3) % 1) * 34, r = 0.8 + ((i * 7) % 5) * 0.22;
  return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}"/>`;
});
const dust = (count: number) => picture(240, `<g fill="#b5a896">${SPECKS.slice(0, count).join('')}</g>`);
// It hugs the robot, so an empty dock reads as the robot's place.
const DOCK = svg`<path d="M0 0H16V5.3A19 19 0 0 0 16 38.7V44H0Z" />`;
const AT_DOCK: Record<string, Icon | undefined> = { washing_the_mop: 'waves', emptying_the_bin: 'bin', charging: 'battery' };

export class VacuumFloorplanCard extends LitElement {
  private _config!: Config;
  private _hass?: Hass;
  private _control!: Control;

  static getStubConfig(hass: Hass) {
    const robots = Object.keys(hass.entities).filter((id) => id.startsWith('vacuum.'));
    return { entity: robots.find((id) => hass.entities[id].platform === 'roborock') ?? robots[0] ?? '' };
  }

  setConfig(config: Config) {
    if (!config.entity?.startsWith('vacuum.')) throw new Error('Set "entity" to a vacuum');
    if (config.map && !config.map.rooms?.every(({ points, area, name }) => (area || name) && points?.length > 2)) throw new Error('"map" needs "rooms", each with an "area" or a "name" and at least three "points"');
    this._config = config;
    this._control?.hide(this);
    this._control = controlOf(config.entity);
    this._control.tank_washed = config.tank_washed;
    this._control.vacuum_then_mop = config.vacuum_then_mop;
    if (this.isConnected) this._control.show(this, true);
    if (this._hass) this._control.update(this._hass);
    this.requestUpdate();
  }

  getCardSize() {
    return 2;
  }

  /** Home Assistant sets this on every change in the whole home. The record of the robot looks whether it matters here. */
  set hass(hass: Hass) {
    if (!this._hass) this.requestUpdate();
    this._hass = hass;
    this._control.update(hass);
  }

  connectedCallback() {
    super.connectedCallback();
    this._control.show(this, true);
    this.requestUpdate(); // it may have missed something meanwhile
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._control.hide(this);
    this.renderRoot.querySelector('vacuum-floorplan-window')?.remove();
  }

  // ---------- taps ----------

  private _click(e: Event) {
    const { ariaDisabled, dataset } = e.currentTarget as HTMLElement;
    if (ariaDisabled) return;
    if (dataset.act === 'more') this._open();
    else this._control[dataset.act as 'start' | 'pause' | 'dock']();
  }

  /** What ⋯ opens. Until then nothing of the window exists. */
  private _open() {
    if (!this._hass || this.renderRoot.querySelector('vacuum-floorplan-window')) return;
    const window = document.createElement('vacuum-floorplan-window') as VacuumWindow;
    window.config = this._config;
    window.control = this._control;
    this.renderRoot.append(window);
  }

  // ---------- drawing ----------

  protected render() {
    if (!this._hass) return nothing;
    const { _config: config, _control: control } = this;
    const { pending } = control;
    const r = readRobot(this._hass, config, control.ids, control);
    const name = config.name ?? this._hass.states[config.entity]?.attributes.friendly_name ?? config.entity;
    const m = message(r, control, name);
    const off = m.kind === 'offline';

    // The robot stands in its dock, at the edge of the clean floor, or halfway on its way back.
    // Without a percentage it stands in the middle of a floor in one even colour.
    // Without a clean it stands far from its dock, or isn't drawn when nothing tells where it is.
    const home = off || r.place === 'dock';
    const lost = !home && !r.running && !r.place;
    const back = r.vacuum === 'returning';
    const at = home ? 0 : !r.running ? 0.75 : m.share === null ? 0.5 : back ? m.share / 2 : m.share;
    const specks = r.running ? (m.share === null ? 0 : 56) : off || m.only ? 0 : r.cleaned === undefined ? 0 : Math.min(56, (r.cleaned?.days ?? 10) * 6);
    const led = m.tone === 'bad' ? '#f44336'
      : pending.start || pending.spot ? '#43a047' // a tap shows its result at once
      : m.tone === 'due' || m.kind === 'paused' || pending.pause ? '#ffc107'
      : m.going ? '#43a047' : '#8a8a8a';
    const badge = m.kind === 'problem' ? 'alert' : m.tone && (m.kind === 'tank' ? 'water' : r.part!.icon);
    const job = home && (r.running || m.kind === 'busy') && AT_DOCK[r.status];
    const note = m.only && !job && !MOVES.some((move) => pending[move]);
    const two = m.kind === 'problem' && m.title.length > 20; // a long error takes both lines
    const sent = !!(pending.start || pending.spot || pending.pause);

    return html`<ha-card
      class="${m.kind} ${m.tone}"
      style="--share:${m.share ?? 0};--at:${at};--led:${led}"
    >
      <div class="main">
        <div class="head">
          ${badge ? html`<div class="badge">${icon(badge, 24)}</div>` : nothing}
          <div class="text">
            <div class="title ${two ? 'two' : ''}">${m.big === null ? nothing : html`<b>${m.big}%</b> `}${m.title}</div>
            ${m.detail && !two ? html`<div class="detail">${m.detail}</div>` : nothing}
          </div>
        </div>
        <div class="floor">
          ${specks ? html`<div class="dust" style="background-image:${dust(specks)}"></div>` : nothing}
          ${r.running ? html`<div class="trail ${m.share === null ? 'all' : ''}"></div>` : nothing}
          ${lost ? nothing : html`<svg class="station" width="16" height="44" aria-hidden="true">${DOCK}</svg>
          <svg class="robot ${back ? 'back' : ''}" viewBox="0 0 34 34" width="34" height="34" aria-hidden="true">${ROBOT}</svg>`}
          ${job ? html`<div class="job ${r.status}">${icon(job, 18)}</div>` : nothing}
          ${note ? html`<div class="note">Next clean:<b>${m.only}</b></div>` : nothing}
        </div>
      </div>
      <div class="buttons">
        ${m.main ? this._button(m.main, html`${icon(m.main === 'pause' ? 'pause' : 'play', 26)}<span>${m.word}</span>`, m.word, off || m.mainOff || sent, sent) : nothing}
        ${r.can.dock ? this._button('dock', icon('home', 20), 'Send to dock', off || m.dockOff || !!pending.dock, !!pending.dock) : nothing}
        ${this._button('more', icon('dots', 20), 'All options')}
      </div>
    </ha-card>`;
  }

  // aria-disabled, not disabled: a button that greys out after a tap keeps the keyboard focus.
  private _button(act: string, inner: unknown, label: string, off = false, sent = false) {
    return html`<button type="button" class="${act} ${sent ? 'sent' : ''}" data-act=${act} aria-label=${label} aria-disabled=${off || nothing} @click=${this._click}>${inner}</button>`;
  }

  static styles = css`
    ha-card {
      --button: rgba(70, 70, 70, .2); --hover: rgba(115, 115, 115, .24); --press: rgba(150, 150, 150, .3);
      --grey: color-mix(in srgb, var(--primary-text-color) 82%, transparent);
      position: relative; display: flex; gap: 10px; box-sizing: border-box; height: 116px; overflow: hidden; transition: none;
      font-family: var(--ha-font-family-body, Roboto, sans-serif); user-select: none; -webkit-tap-highlight-color: transparent;
    }
    svg { display: block; fill: currentColor; flex: none; }
    .main { position: relative; flex: 1; min-width: 0; margin: 8px 0 11px 11px; }

    .head { display: flex; align-items: center; gap: 10px; height: 42px; margin-left: 5px; }
    .text { min-width: 0; }
    .title, .detail { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .title { font-size: 17px; line-height: 23px; font-weight: 500; letter-spacing: .1px; }
    .title b { font-weight: 500; font-size: 21px; margin-right: 3px; }
    .title.two { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: normal; font-size: 15px; line-height: 19px; }
    .detail { font-size: 12.5px; line-height: 17px; letter-spacing: .05px; color: var(--grey); }
    .badge { flex: none; width: 38px; height: 38px; margin-left: -5px; border-radius: 12px; display: flex; align-items: center; justify-content: center; background: #ffb300; color: #2b2000; }

    .floor {
      position: absolute; left: 0; right: 0; bottom: 0; height: 44px; border-radius: 12px; background: #252423 ${unsafeCSS(BOARDS)}; color: #e1e1e1; overflow: hidden;
      --x: calc(8px + (100% - 47px) * var(--at)); --done: calc(25px + (100% - 47px) * var(--share));
    }
    .floor > * { position: absolute; }
    .dust { left: var(--done); right: 0; top: 0; bottom: 0; background-position: right; }
    .trail { left: 0; top: 0; bottom: 0; width: var(--done); background: rgba(102, 187, 106, .2); }
    .cleaning .trail { background: rgba(102, 187, 106, .42); }
    .trail.all { width: 100%; }
    .station { left: 0; top: 0; fill: #565656; }
    .robot { left: var(--x); top: 5px; }
    .back { transform: scaleX(-1); }
    .body { fill: #dedede; }
    .bumper { fill: none; stroke: #9a9a9a; stroke-width: 1.6; }
    .led { fill: var(--led); }
    .eye { fill: #2a2a2a; }
    .job { left: 50px; top: 13px; color: #bdbdbd; }
    .washing_the_mop { color: #64b5f6; }
    .note { left: 49px; top: 7px; padding: 0 6px 0 3px; font-size: 12px; line-height: 15px; color: #bdbdbd; white-space: nowrap; background: #252423; }
    .note b { font-weight: 500; display: block; color: #e1e1e1; }

    .buttons { flex: none; margin: 11px 11px 0 0; display: grid; grid-template-rows: 42px 42px; grid-auto-flow: column; gap: 8px; }
    button {
      font: 500 13px/1 var(--ha-font-family-body, Roboto, sans-serif); color: inherit; background: var(--button); border: 0; border-radius: 12px; padding: 0; margin: 0;
      display: flex; align-items: center; justify-content: center; width: 48px; cursor: pointer; -webkit-tap-highlight-color: transparent;
    }
    .start, .pause { grid-row: 1 / 3; width: 58px; flex-direction: column; gap: 6px; }
    /* Without a dock button ⋯ takes its place too. */
    .start + .more, .pause + .more, .more:first-child { grid-row: 1 / 3; }
    button[aria-disabled] { opacity: .35; cursor: default; }
    @media (hover: hover) { button:not([aria-disabled]):hover { background: var(--hover); } }
    button:not([aria-disabled]):active { background: var(--press); }
    button.sent { background: #e1e1e1; color: #1c1c1c; opacity: 1; }

    .due .title { color: #ffc107; }
    .bad { --button: rgba(255, 255, 255, .07); --hover: rgba(255, 255, 255, .13); background: linear-gradient(rgba(239, 83, 80, .2), rgba(239, 83, 80, .2)), var(--ha-card-background, var(--card-background-color)); }
    .bad .badge { background: #d9433b; color: #fff; }
    .offline .title { color: #9e9e9e; }
    .offline .body { fill: none; stroke: #9e9e9e; stroke-width: 1.4; stroke-dasharray: 4 3; }
    .offline .bumper, .offline .led, .offline .eye { display: none; }

    /* On a phone ⋯ takes the place of a Dock that can't be used. By the screen, not the card: on a wall tablet the card can be as narrow. */
    @media (max-width: 599px) {
      .dock[aria-disabled]:not(.sent) { display: none; }
      .dock[aria-disabled]:not(.sent) + .more { grid-row: 1 / 3; }
    }
    /* So that "Wash the water tank" fits on the narrowest phones. */
    @media (max-width: 374px) { .badge + .text { zoom: .88; } }
  `;
}
