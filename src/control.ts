// What was tapped, started, failed and last set: one record per robot. The small widget and the window share it, and it
// stays when either is gone. Everything sent to the robot goes out from here, one call after the other.
import {
  amount, CARD_KEYS, findEntities, homewardOf, isPreset, MOVES, PARTS, placeOf, reader, readRobot, THEN_MOP,
  type DockJob, type Hass, type Ids, type Job, type Memory, type Move, type Place,
} from './robot';

/** Something on the page that shows a robot. */
export interface Viewer { requestUpdate(): void }

interface Wait {
  timer: number;
  /** Whether the robot did it. Without this the call's return is the answer. */
  done?: () => boolean;
  /** It looked done before it was sent (Dock right after a Start), so that counts only once the call is back. */
  early: boolean;
  back: boolean;
}
interface Held { value: string; timer: number; back: boolean }
type Call = [domain: string, service: string, data: { entity_id: string; [key: string]: unknown }];

const COMMANDS: Record<Move, string> = { start: 'start', pause: 'pause', stop: 'stop', dock: 'return_to_base', spot: 'clean_spot' };
const KIND: [string, Memory['covers']][] = [['segment', 'rooms'], ['zoned', 'zone'], ['spot', 'spot'], ['cleaning', 'home'], ['robot_status_mopping', 'home'], ['clean_mop', 'home']];

/** Every robot this page has shown. */
export const controls = new Map<string, Control>();
/** The one record of this robot. */
export function controlOf(entity: string) {
  if (!controls.has(entity)) controls.set(entity, new Control(entity));
  return controls.get(entity)!;
}

export class Control implements Memory {
  /** How long to wait for the robot after a tap, and then to say that it didn't react. Home Assistant asks it every 30 s. */
  static answerMs = 60_000;

  hass!: Hass;
  ids: Ids = {};
  private _all: string[] = [];
  /** From the card's settings, because a wash changes what is due. */
  tank_washed?: string;
  vacuum_then_mop?: boolean;
  place: Place = null;
  homeward = false;
  covers: Memory['covers'] = null;
  pending: Record<string, Wait> = {};
  failed = '';
  picked: number[] = [];
  passes = 1;
  thenMop: boolean;
  started: Job | null;
  ended: string | null = null;
  held: Record<string, Held> = {};
  last: Record<string, string> = {};
  list: Memory['list'] = null;

  /** Who draws again, and on a change of which values. No keys: of any. */
  private _viewers = new Map<Viewer, string[] | undefined>();
  private _windows = 0;
  private _day = 0;
  /** What the robot said when a command failed. */
  private _failedAt = '';
  private _failedTimer = 0;
  private _queue: Promise<unknown> = Promise.resolve();
  /** A setting was refused since the last Start was tapped. */
  private _refused = false;
  /** The last command that moves the robot, and the last call for each setting: an older one that still waits isn't sent. */
  private _latest: Record<string, object> = {};
  /** The last value of each setting that means something in every mode, and what each mode was left with. */
  private _usual: Record<string, string> = {};
  private _kept: Record<string, Record<string, string>> = {};
  private _store: string;

  constructor(readonly entity: string) {
    // In the browser's storage, because a phone loads the page again in the middle of a clean.
    this._store = `vacuum-floorplan-card/${entity}`;
    this.started = JSON.parse(localStorage.getItem(this._store) ?? 'null');
    this.thenMop = localStorage.getItem(`${this._store}/at-once`) === null;
  }

  // ---------- news from Home Assistant ----------

  /** Home Assistant hands over a new `hass` on every change in the whole home, so this has to stay cheap. */
  update(hass: Hass) {
    const old = this.hass, day = new Date().getDate();
    if (hass === old) return;
    this.hass = hass;
    // While the connection is down nobody sees where the robot goes.
    if (hass.connected === false) this.place = null;
    const all = hass.entities !== old?.entities || hass.devices !== old.devices || day !== this._day; // "Cleaned today" has to change at midnight, when the robot sleeps
    if (hass.entities !== old?.entities || hass.devices !== old.devices) {
      this.ids = findEntities(hass, this.entity);
      this._all = Object.values(this.ids) as string[];
    }
    this._day = day;
    const changed = (id?: string) => id !== undefined && hass.states[id] !== old.states[id];
    const always = all || changed(this.entity) || changed(this.tank_washed);
    if (!always && !this._all.some(changed)) return;
    this._news(old?.states[this.entity]?.state);
    for (const [viewer, keys] of this._viewers) if (always || !keys || keys.some((key) => changed(this.ids[key]))) viewer.requestUpdate();
  }

  /** Remembers what the robot won't say later, and looks for answers. */
  private _news(before?: string) {
    const state = this.hass.states[this.entity]?.state;
    this.place = placeOf(state, this.place);
    if (!state || state === 'unavailable') return;
    const status = this._read('status');
    this.homeward = homewardOf(state, status, this.homeward);
    if (!this.homeward && !this.pending.dock) this.ended = null;

    for (const key of ['fan_speed', 'mop_intensity', 'mop_mode', 'cleaning_mode', 'dust_collection_mode', 'mop_attached']) {
      const value = this._read(key);
      if (!value) continue;
      this.last[key] = value;
      if (!['off', 'max_plus'].includes(value) && !isPreset(value)) this._usual[key] = value;
    }
    for (const key of Object.keys(this.held)) this._check(key);

    for (const name of Object.keys(this.pending)) this._answer(name);
    if (this.failed && this._report() !== this._failedAt) this._forgive();
    // A robot whose mop comes off for a start doesn't hear Dock or Stop. It does once it drives.
    if (state === 'cleaning' && before !== 'cleaning') for (const name of ['dock', 'stop'] as const) if (this.pending[name]) this[name]();

    // What the clean was started with is forgotten when it's over, also one that ended while nobody looked. The end can
    // also change right after a start, so there's a minute of slack.
    const { running, locked, mode } = this.robot();
    if (mode === THEN_MOP) this.passes = 1; // it has no more
    if (!running) this.covers = null;
    else this.covers = KIND.find(([start]) => status.startsWith(start))?.[1] ?? this.covers;
    if (this.started && (!locked || Date.parse(this._read('last_clean_end')) > (this.started.at ?? 0) + 60_000)) this._setStarted(null);
  }

  private _reader = () => reader(this.hass, this.entity, this.ids, this);
  private _read = (key: string) => this._reader().read(key);
  /** What a setting is on now, as far as it's known. */
  now = (key: string) => this._reader().setting(key);
  robot = () => readRobot(this.hass, this, this.ids, this);

  /** When this changes, the robot has done something. */
  private _report = () => [this.hass.states[this.entity]?.state, ...['status', 'in_cleaning', 'vacuum_error', 'dock_error'].map(this._read)].join();

  // ---------- who shows it ----------

  show(viewer: Viewer, small = false) {
    this._viewers.set(viewer, small ? CARD_KEYS : undefined);
  }

  hide(viewer: Viewer) {
    this._viewers.delete(viewer);
  }

  private _draw() {
    for (const viewer of this._viewers.keys()) viewer.requestUpdate();
  }

  /** The window opens. It asks once for the robot's own rooms, and doesn't wait for them. */
  open(window: Viewer) {
    this.show(window);
    this._windows++;
    if (this.hass.entities[this.entity]?.platform !== 'roborock') return;
    this.hass.callService('roborock', 'get_maps', { entity_id: this.entity }, undefined, false, true).then((answer) => {
      const { maps = [] } = (answer as { response?: Record<string, { maps?: { name: string; rooms: Record<string, string> }[] }> })?.response?.[this.entity] ?? {};
      const map = maps.find(({ name }) => name === this._read('selected_map')) ?? maps[0];
      this.list = Object.entries(map?.rooms ?? {}).map(([segment, name]) => ({ segment: Number(segment), name }));
      this._draw();
    }, () => {}); // then the list isn't known, and the window says so
  }

  /** What was picked but not started is forgotten: a pick nobody sees must not change a later start. Not what just failed to start. */
  close(window: Viewer) {
    this.hide(window);
    this._windows--;
    if (this.failed !== 'start') this._forget();
    this._draw();
  }

  // ---------- sending ----------

  /** One call after the other, so that a start goes out with the settings tapped before it. `latest`: only the newest of these. */
  private _send(call: Call, latest = '', allowed = () => true): Promise<unknown> {
    const mine = {};
    if (latest) this._latest[latest] = mine;
    const sent = this._queue.then(() => {
      if (latest && this._latest[latest] !== mine) return;
      if (!allowed()) throw new Error('A setting before it was refused');
      return this.hass.callService(...call);
    });
    this._queue = sent.catch(() => {});
    return sent;
  }

  /** Sends a command and waits for its answer. */
  private _command(name: string, call: Call, done?: () => boolean, latest = '', allowed?: () => boolean): Promise<void> {
    if (this.failed) this._forgive();
    const wait: Wait = { done, early: !!done?.(), back: false, timer: window.setTimeout(() => (done?.() ? this._finish(name) : this._fail(name)), Control.answerMs) };
    this.pending[name] = wait;
    this._draw();
    return this._send(call, latest, allowed).then(() => {
      wait.back = true;
      if (this.pending[name] === wait) this._answer(name);
    }, () => {
      if (this.pending[name] === wait) this._fail(name);
    });
  }

  private _answer(name: string) {
    const { done, early, back } = this.pending[name];
    if (done ? done() && (back || !early) : back) this._finish(name);
  }

  private _drop(name: string) {
    clearTimeout(this.pending[name]?.timer);
    delete this.pending[name];
  }

  private _finish(name: string) {
    this._drop(name);
    if (name === 'start') this._forget();
    const over = name === 'stop' || ((name === 'pause' || name === 'dock') && !this.robot().running);
    // The rooms of a clean that was stopped are picked again, as long as the window is open.
    if (over && name !== 'dock' && this.started && this._windows) this._pick(this.started);
    if (over) this._setStarted(null);
    // The counter may still read the old hours for a while.
    if (PARTS[name]) {
      const { life, reserve = 0 } = PARTS[name];
      this._hold(name, String(Math.round((life + reserve) / this._reader().unit(name))), true);
    }
    this._draw();
  }

  private _fail(name: string) {
    this._drop(name);
    // "Try again" means the same clean, also with the window closed.
    if (name === 'start' && !this.robot().running) {
      if (this.started) this._pick(this.started);
      this._setStarted(null);
    }
    this.failed = name;
    this._failedAt = this._report();
    clearTimeout(this._failedTimer);
    this._failedTimer = window.setTimeout(() => { this._forgive(); this._draw(); }, Control.answerMs);
    this._draw();
  }

  /** The word about a failure goes. What it kept picked goes with it if nobody sees it. */
  private _forgive() {
    clearTimeout(this._failedTimer);
    this.failed = '';
    if (!this._windows) this._forget();
  }

  private _pick({ rooms, passes }: Job) {
    this.picked = rooms;
    this.passes = passes;
  }
  private _forget = () => this._pick({ rooms: [], passes: 1 });

  private _setThenMop(on: boolean) {
    this.thenMop = on;
    if (on) localStorage.removeItem(`${this._store}/at-once`);
    else localStorage.setItem(`${this._store}/at-once`, '');
  }
  /** Only the robot's own command tells "vacuum, then mop" from both at once. */
  private _sequence = (mode: string) => this._send(this._vacuum('send_command', { command: 'app_set_clean_sequence_type', params: { type: mode === THEN_MOP ? 1 : 0 } }));

  private _setStarted(job: Job | null) {
    this.started = job;
    if (job) localStorage.setItem(this._store, JSON.stringify(job));
    else localStorage.removeItem(this._store);
  }

  // ---------- commands ----------

  /** Of the commands that move the robot the last one counts: it takes the place of one that still waits. */
  private _move(name: Move, done: () => boolean, call = this._vacuum(COMMANDS[name]), allowed?: () => boolean) {
    MOVES.forEach((move) => this._drop(move));
    this._command(name, call, done, 'move', allowed);
  }

  private _vacuum = (service: string, data = {}): Call => ['vacuum', service, { entity_id: this.entity, ...data }];

  /** Resumes a clean that waits, sends a robot on home that was paused on its way there, else starts what is picked. */
  start() {
    const r = this.robot();
    if (this.pending.start || r.going) return;
    if (r.waiting) return this._move('start', () => this.robot().going);
    const { picked: rooms, passes } = this;
    const segments = this.numbers(rooms);
    // Rooms and repeats need the robot's own command, with its room numbers. All in one object, else it ignores the repeats.
    const call = segments && (rooms.length || passes > 1)
      ? this._vacuum('send_command', { command: 'app_segment_clean', params: [{ segments, ...(passes > 1 && { repeat: passes, clean_order_mode: 0 }) }] })
      : undefined;
    this._refused = false;
    // Before every start: the robot may forget it after a clean, and the app may have left it on.
    if (this.vacuum_then_mop) this._sequence(r.mode).catch(() => { this._refused = true; });
    this._move('start', () => this.robot().running, call, () => !this._refused);
    this._setStarted({ rooms, passes, at: Date.now() });
  }

  /** While the robot washes its mop before it leaves, a pause ends the clean. */
  pause() {
    this._move('pause', () => { const { vacuum, running } = this.robot(); return vacuum === 'paused' || !running; });
  }

  /** Ends the clean, the robot stays where it is. Also takes back a start that still waits. */
  stop() {
    this._move('stop', () => !this.robot().running);
  }

  /** Ends the clean too, and the robot drives home. */
  dock() {
    const r = this.robot();
    if (r.running && !r.homeward) this.ended = amount(r);
    this._move('dock', () => { const { homeward, running, place } = this.robot(); return homeward || (place === 'dock' && !running); });
  }

  /** Cleans around the place where the robot stands. */
  spot() {
    this._move('spot', () => this.robot().running);
  }

  locate() {
    this._command('locate', this._vacuum('locate'));
  }

  /** The dock keeps a problem until someone confirms that it's fixed. */
  fixed() {
    this._command('fixed', this._press('resolve_dock_error'), () => this.robot().problemAt !== 'dock');
  }

  toggleJob(job: DockJob) {
    const next = this._read(job) === 'on' ? 'off' : 'on';
    this._command(job, ['switch', `turn_${next}`, { entity_id: this.ids[job]! }], () => this._read(job) === next);
  }

  /** After a part was cleaned or replaced its counter starts again. This can't be undone. */
  resetPart(part: string) {
    return this._command(part, this._press(PARTS[part].reset));
  }

  tankWashed() {
    return this._command('tank', ['input_button', 'press', { entity_id: this.tank_washed! }]);
  }

  private _press = (key: string): Call => ['button', 'press', { entity_id: this.ids[key]! }];

  // ---------- rooms and passes: only the card's own, nothing is sent before Start ----------

  /** The robot's numbers of these rooms, none = every room it knows. `null`: not known yet. */
  numbers(rooms = this.picked) {
    const all = rooms.length ? rooms : (this.list ?? []).map((r) => r.segment);
    return all.length ? [...all].sort((a, b) => a - b) : null;
  }

  pickRoom(segment: number) {
    this._pickNow(this.picked.includes(segment) ? this.picked.filter((s) => s !== segment) : [...this.picked, segment], this.passes);
  }
  pickWhole() {
    this._pickNow([], this.passes);
  }
  setPasses(passes: number) {
    this._pickNow(this.picked, passes);
  }
  private _pickNow(rooms: number[], passes: number) {
    this._pick({ rooms, passes: this.numbers(rooms) && this.robot().mode !== THEN_MOP ? passes : 1 });
    this._draw();
  }

  // ---------- settings: a tapped value shows at once, until Home Assistant reads the same ----------

  private _hold(key: string, value: string, back = false) {
    clearTimeout(this.held[key]?.timer);
    const held = { value, back, timer: window.setTimeout(() => this._release(key), Control.answerMs) };
    return (this.held[key] = held);
  }
  private _release(key: string) {
    clearTimeout(this.held[key]?.timer);
    delete this.held[key];
    this._draw();
  }
  private _check(key: string) {
    const { value, back } = this.held[key];
    const now = this._read(key);
    if (back && (value === now || Number(value) === Number(now))) this._release(key); // a volume of 70 reads "70.0"
  }

  /** What's already chosen isn't sent again, unless a change of the mode is about to reset it. */
  set(key: string, value: string, reset = false) {
    if (!reset && value === (this.held[key]?.value ?? this._read(key))) return;
    if (this.failed) this._forgive();
    const id = this.ids[key]!, domain = id?.split('.')[0];
    const call: Call = key === 'fan_speed' ? this._vacuum('set_fan_speed', { fan_speed: value })
      : domain === 'select' ? ['select', 'select_option', { entity_id: id, option: value }]
      : domain === 'number' ? ['number', 'set_value', { entity_id: id, value: Number(value) }]
      : ['switch', `turn_${value}`, { entity_id: id }];
    const held = this._hold(key, value);
    this._send(call, key).then(() => {
      held.back = true;
      if (this.held[key] === held) this._check(key);
    }, this._settingRefused);
    this._draw();
  }
  /** Nobody knows what the robot has now, so what Home Assistant reads counts again. */
  private _settingRefused = () => {
    this._refused = true;
    Object.keys(this.held).forEach((name) => this._release(name));
    this._fail('setting');
  };

  /**
   * The mode comes back with the settings it was left with. Between "vacuum and mop" and "vacuum only" it goes through the
   * water, which leaves suction and route alone (but Max+ becomes Balanced with the mop). Anything else goes through the
   * mode, which resets all three. So what differs afterwards is set again.
   */
  setMode(next: string) {
    let now = this.robot().mode;
    if (next === now) return;
    // For Home Assistant both modes with vacuum and mop are the same, and so are their settings.
    if (this.vacuum_then_mop) {
      this._setThenMop(next !== 'vac_and_mop');
      // Before the settings: while it's on "vacuum, then mop", the robot turns the water back on.
      this._sequence(next).catch(this._settingRefused);
    }
    if (next === THEN_MOP) this.passes = 1;
    [next, now] = [next, now].map((mode) => (mode === THEN_MOP ? 'vac_and_mop' : mode));
    if (next === now) return this._draw();
    const [suction, water, route] = ['fan_speed', 'mop_intensity', 'mop_mode'].map(this.now);
    if (!isPreset(now)) this._kept[now] = { suction, water, route };
    if (isPreset(next)) {
      this.passes = 1; // it brings its own
      return this.set('fan_speed', next);
    }
    const kept = this._kept[next] ?? {}, usual = this._usual;
    const want = {
      suction: kept.suction || (next === 'mop' ? 'off' : usual.fan_speed ?? 'balanced'),
      water: kept.water || (next === 'vacuum' ? 'off' : usual.mop_intensity ?? 'low'),
      route: kept.route || (usual.mop_mode ?? 'standard'),
    };
    const throughWater = !this.ids.cleaning_mode
      || ([next, now].every((mode) => mode === 'vac_and_mop' || mode === 'vacuum') && this.hass.states[this.ids.mop_intensity!]?.attributes.options?.includes('off'));
    let after = { suction: next === 'mop' ? 'off' : 'balanced', water: next === 'vacuum' ? 'off' : 'medium', route: 'standard' };
    if (throughWater) {
      this.set('mop_intensity', want.water);
      after = { suction: next !== 'vacuum' && suction === 'max_plus' ? 'balanced' : suction, water: want.water, route };
    } else this.set('cleaning_mode', next);
    for (const [key, value, then] of [['fan_speed', want.suction, after.suction], ['mop_intensity', want.water, after.water], ['mop_mode', want.route, after.route]]) {
      if (key !== 'fan_speed' && !this.ids[key]) continue; // the robot has no such setting
      if (value !== then) this.set(key, value, true);
      else if (value !== this.now(key)) this._hold(key, value, true); // the robot sets it by itself
    }
    if (throughWater && this.ids.cleaning_mode) this._hold('cleaning_mode', next, true); // follows from the water
    this._draw();
  }
}
