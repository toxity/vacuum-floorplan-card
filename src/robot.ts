// Reads a robot from Home Assistant and decides what the card says about it. No drawing here.
// Never asks which model it is, only what Home Assistant offers for it. What isn't there isn't shown.
import type { Icon } from './icons';

/** The parts of Home Assistant's `hass` object the card uses. */
export interface Hass {
  states: Record<string, EntityState | undefined>;
  entities: Record<string, { entity_id: string; device_id?: string; platform?: string; translation_key?: string }>;
  /** `created_at`: since when Home Assistant has the device, in seconds. */
  devices: Record<string, { id: string; identifiers: string[][]; created_at?: number }>;
  areas?: Record<string, { name: string; icon?: string | null } | undefined>;
  /** `false` while Home Assistant can't be reached. */
  connected?: boolean;
  formatEntityState?(state: EntityState): string;
  callService(domain: string, service: string, data: { entity_id: string; [key: string]: unknown }, target?: undefined, notifyOnError?: boolean, returnResponse?: boolean): Promise<unknown>;
}
export interface EntityState {
  state: string;
  attributes: {
    friendly_name?: string; device_class?: string; unit_of_measurement?: string; supported_features?: number;
    fan_speed?: string; fan_speed_list?: string[]; options?: string[];
  };
}

export interface Config {
  type: string;
  entity: string;
  name?: string;
  tank_washed?: string;
  /** The robot has the app's mode "Vac followed by Mop", which Home Assistant doesn't tell. */
  vacuum_then_mop?: boolean;
  /** What the robot cleans, for "Whole home". */
  floor?: string;
  map?: MapConfig;
}
export type Point = [number, number];
/** The floor plan. A map editor will write it one day, until then it's written by hand. */
export interface MapConfig {
  /** The drawing's own size, for the editor. The window fits the rooms themselves. */
  size?: Point;
  dock?: Point;
  rooms: {
    /** A Home Assistant area gives the name and the icon. A room without one has a `name`. */
    area?: string;
    name?: string;
    /** The robot's own number of the room. Without it the room can't be picked. */
    segment?: number;
    /** Its corners, going around. Neighbours share a line, the gap between them is only drawn. */
    points: Point[];
    icon?: string;
    color?: string;
  }[];
}

// ---------- what only this screen knows ----------

/** Commands that move the robot. The last one counts. */
export const MOVES = ['start', 'pause', 'stop', 'dock', 'spot'] as const;
export type Move = (typeof MOVES)[number];
export const DOCK_JOBS = ['mop_washing', 'mop_drying', 'dust_emptying'] as const;
export type DockJob = (typeof DOCK_JOBS)[number];

/** What a clean covers: the robot's room numbers, none = the whole home. `at`: when it was started. */
export interface Job { rooms: number[]; passes: number; at?: number }

/** What Home Assistant doesn't tell, because it happened here or before now. `Control` keeps it, one per robot. */
export interface Memory {
  /** Where the robot was seen last. */
  place: Place;
  /** It drives home for good, or was paused on that way. */
  homeward: boolean;
  /** What kind of clean runs. During a mop wash the robot itself doesn't say. */
  covers: 'home' | 'rooms' | 'zone' | 'spot' | null;
  /** Commands that wait for their answer: a `Move`, a `DockJob`, "locate", "fixed", "tank", or a part's key. */
  pending: Record<string, unknown>;
  /** The one that got none, for a minute. "setting" is any setting. */
  failed: string;
  /** Picked in the window for the next clean. */
  picked: number[];
  passes: number;
  /** The mode "Vacuum, then mop" is offered, and what reads as "vacuum and mop" is taken for it. */
  vacuum_then_mop?: boolean;
  thenMop: boolean;
  /** What the running clean was started with here. `null`: started elsewhere. */
  started: Job | null;
  /** How far the clean was when Dock ended it here, "62%" or "". `null`: it wasn't ended here. */
  ended: string | null;
  /** Values set here, by translation key, until Home Assistant reads the same. */
  held: Record<string, { value: string } | undefined>;
  /** Settings as last read: they can be "unknown" for half a minute. */
  last: Record<string, string | undefined>;
  /** The robot's own rooms. `null`: not asked yet. */
  list: { segment: number; name: string }[] | null;
}
export const NOTHING: Memory = {
  place: null, homeward: false, covers: null, pending: {}, failed: '', picked: [], passes: 1, thenMop: true, started: null, ended: null, held: {}, last: {}, list: null,
};

// ---------- finding the robot's entities ----------

/** Entity ids by translation key: the same for every robot and language, unlike names. */
export type Ids = Record<string, string | undefined>;

export function findEntities(hass: Hass, vacuum: string): Ids {
  const robot = hass.entities[vacuum];
  if (!robot?.device_id) return {};
  // The dock is a device of its own. Its identifier is the robot's with "_dock" at the end.
  const docks = hass.devices[robot.device_id]?.identifiers.map(([, id]) => `${id}_dock`) ?? [];
  const dock = Object.values(hass.devices).find((d) => d.identifiers.some(([, id]) => docks.includes(id)))?.id;
  const ids: Ids = {};
  for (const e of Object.values(hass.entities)) {
    if (e.platform !== robot.platform || !e.device_id || (e.device_id !== robot.device_id && e.device_id !== dock)) continue;
    // The battery has no key of its own, only its kind.
    const battery = e.entity_id.startsWith('sensor.') && hass.states[e.entity_id]?.attributes.device_class === 'battery';
    const key = battery ? 'battery' : e.translation_key;
    if (key && KEYS.includes(key)) ids[key] ??= e.entity_id;
  }
  return ids;
}

/** Full life of each part in hours. `reset`: the button that sets its counter back. */
export const PARTS: Record<string, { name: string; task: string; icon: Icon; life: number; reserve?: number; reset: string }> = {
  sensor_time_left: { name: 'Sensors', task: 'Wipe sensors', icon: 'eye', life: 30, reset: 'reset_sensor_consumable' },
  // Counts mop washes, not hours: from 150 down. Rinsing it after about 35 is what Roborock's "once a month" comes to.
  strainer_time_left: { name: 'Cleaning tray', task: 'Rinse cleaning tray', icon: 'tray', life: 35, reserve: 115, reset: 'reset_dock_strainer_consumable' },
  side_brush_time_left: { name: 'Side brush', task: 'Replace side brush', icon: 'sideBrush', life: 200, reset: 'reset_side_brush_consumable' },
  filter_time_left: { name: 'Filter', task: 'Replace filter', icon: 'filter', life: 150, reset: 'reset_air_filter_consumable' },
  main_brush_time_left: { name: 'Main brush', task: 'Replace main brush', icon: 'mainBrush', life: 300, reset: 'reset_main_brush_consumable' },
};
/** What the small widget shows: a change of anything else doesn't draw it again. */
export const CARD_KEYS = [
  'status', 'clean_percent', 'in_cleaning', 'current_room', 'cleaning_time', 'cleaning_area', 'battery',
  'vacuum_error', 'dock_error', 'last_clean_end', 'cleaning_mode', 'mop_intensity', ...Object.keys(PARTS),
];
const KEYS = [
  ...CARD_KEYS, ...DOCK_JOBS, 'mop_drying_remaining_time', 'mop_mode', 'dust_collection_mode', 'mop_attached', 'resolve_dock_error',
  'volume', 'dnd_switch', 'dnd_start_time', 'dnd_end_time', 'child_lock', 'selected_map',
  'total_cleaning_count', 'total_cleaning_area', 'total_cleaning_time', ...Object.values(PARTS).map((p) => p.reset),
];

// ---------- reading them ----------

/** Home Assistant's `VacuumEntityFeature`. */
const FEATURES = { pause: 4, stop: 8, dock: 16, send: 256, locate: 512, spot: 1024, start: 8192 };
type Feature = keyof typeof FEATURES;
const HOURS: Record<string, number> = { s: 1 / 3600, min: 1 / 60, h: 1, d: 24 };
const DOCK_ERRORS: Record<string, string> = {
  water_empty: 'Refill clean water',
  waste_water_tank_full: 'Empty dirty water',
  cleaning_tank_full_or_blocked: 'Check the dock tray',
};

const OUT = ['cleaning', 'returning', 'paused'];
/** Where the robot is. `null`: nothing tells. */
export type Place = 'dock' | 'away' | null;
/**
 * `idle` and `error` come in the dock and in a room alike, so there the last known place counts.
 * Whoever shows the robot keeps the answer and gives it back as `last` on the next change.
 */
export const placeOf = (vacuum: string | undefined, last: Place): Place =>
  vacuum === 'docked' ? 'dock' : vacuum === 'paused' ? last ?? 'away' : vacuum && OUT.includes(vacuum) ? 'away' : last; // it can be paused at the dock too

const TO_WASH = ['going_to_wash_the_mop', 'back_to_dock_washing_duster'];
/** Whether it drives home for good, not to wash its mop. Paused or stuck on that way it still does. */
export const homewardOf = (vacuum: string, status: string, last: boolean) =>
  vacuum === 'returning' ? !TO_WASH.includes(status) : last && (vacuum === 'paused' || vacuum === 'error');

/** For the whole robot: they decide suction, water, route and passes together. */
export const PRESETS = ['smart_mode', 'custom'];
/**
 * First vacuums everything, then washes the mop and mops. Home Assistant doesn't know this mode yet, so the card keeps it
 * itself and sends the robot's own command. Once `cleaning_mode` offers it, all of that can go, and the setting
 * `vacuum_then_mop` too: https://github.com/Python-roborock/python-roborock/pull/1024
 */
export const THEN_MOP = 'vac_then_mop';
export const isPreset = (mode: string) => PRESETS.includes(mode);

/** What the robot reports. `null` is something it doesn't have or doesn't say. */
export type Robot = ReturnType<typeof readRobot>;

export interface Part { key: string; name: string; task: string; icon: Icon; /** Share of its life. */ left: number | null; /** Hours, or washes. */ amount: number; washes: boolean }

/** How to read this robot's entities: what was set here counts until Home Assistant reads the same. */
export function reader(hass: Hass, vacuum: string, ids: Ids, memory: Memory) {
  const entity = (id?: string) => {
    const e = id ? hass.states[id] : undefined;
    return e && e.state !== 'unknown' && e.state !== 'unavailable' ? e : undefined;
  };
  /** What Home Assistant itself says, "" = nothing. */
  const read = (key: string) => (key === 'fan_speed' ? hass.states[vacuum]?.attributes.fan_speed : entity(ids[key])?.state) ?? '';
  const text = (key: string) => memory.held[key]?.value ?? read(key);
  const hours = (key: string) => (text(key) === '' ? null : Number(text(key)) * unit(key));
  const unit = (key: string) => HOURS[hass.states[ids[key]!]?.attributes.unit_of_measurement ?? 'h'] ?? 1;
  return { entity, read, text, hours, unit, /** The last known value counts, because it can be "unknown" for a while. */ setting: (key: string) => text(key) || memory.last[key] || '' };
}

export function readRobot(hass: Hass, config: Pick<Config, 'entity' | 'tank_washed' | 'floor' | 'map'>, ids: Ids, memory: Memory = NOTHING, now = new Date()) {
  const { entity, text, hours, setting } = reader(hass, config.entity, ids, memory);
  const number = (key: string) => (text(key) === '' ? null : Math.round(Number(text(key))));
  const date = (id?: string) => {
    const e = entity(id);
    return e ? new Date(e.state) : null;
  };
  const vacuum = hass.states[config.entity]?.state ?? 'unavailable';
  const features = hass.states[config.entity]?.attributes.supported_features ?? 0;
  const status = text('status');

  const ended = date(ids.last_clean_end);
  const washed = date(config.tank_washed);
  // After a start the state comes at once, the numbers up to 30 s later, together with the cleaning sensor.
  const old = status === 'detaching_the_mop' || (vacuum === 'cleaning' && text('in_cleaning') === 'off');
  const minutes = old ? null : hours('cleaning_time');
  const area = text('cleaning_area');
  const begun = !old && (area === '' || Number(area) > 0);

  const parts: Part[] = Object.entries(PARTS).filter(([key]) => ids[key]).map(([key, { name, task, icon, life, reserve = 0 }]) => {
    const h = hours(key);
    return { key, name, task, icon, amount: (h ?? 0) - reserve, left: h === null ? null : (h - reserve) / life, washes: reserve > 0 };
  });

  const dockError = text('dock_error');
  const vacuumError = text('vacuum_error');
  const said = (key: string) => hass.formatEntityState?.(hass.states[ids[key]!]!) ?? words(text(key));
  const atDock = dockError !== '' && dockError !== 'ok';
  const error = atDock ? DOCK_ERRORS[dockError] ?? said('dock_error')
    : vacuumError && vacuumError !== 'none' ? said('vacuum_error')
    : vacuum === 'error' ? words(status || 'error') : '';

  // At the dock in the middle of a clean (mop wash, charging) the vacuum itself only says "docked".
  // The mop comes off only for a clean, and that's some seconds before the cleaning sensor turns on.
  const clean = text('in_cleaning') === 'on' || Number(text('clean_percent')) > 0 || status === 'detaching_the_mop';
  /** A clean is under way, also while the robot is at the dock or has a problem in the middle of it. */
  const running = OUT.includes(vacuum) || (vacuum !== 'idle' && clean);
  /** It moves or works by itself, so there is something to pause. */
  const going = vacuum === 'cleaning' || vacuum === 'returning' || (running && !error && vacuum !== 'paused');

  // A preset replaces the mode, whose entity then reads "unknown". After a change of the water it does so for a while too.
  const fan = setting('fan_speed'), water = setting('mop_intensity');
  const read = isPreset(fan) ? fan : text('cleaning_mode') || (water === 'off' ? 'vacuum' : fan === 'off' && water ? 'mop' : memory.last.cleaning_mode ?? '');

  // Home Assistant reads both as "vacuum and mop". The one with both at once is rare, so it counts only where it was picked.
  const mode = read === 'vac_and_mop' && memory.vacuum_then_mop && memory.thenMop ? THEN_MOP : read;

  // The robot has its own names for the rooms. Its list, once it's here, leads from them to the map's.
  const here = text('current_room');
  const segment = memory.list?.find((r) => r.name === here)?.segment ?? null;
  const roomName = (number: number) => {
    const room = config.map?.rooms.find((r) => r.segment === number);
    return room ? nameOfRoom(hass, room) : memory.list?.find((r) => r.segment === number)?.name ?? '';
  };

  return {
    vacuum, status, error, running, going,
    offline: vacuum === 'unavailable',
    /** Waits for someone to resume it. */
    waiting: running && !going,
    /** What a clean is started with can't change now. A start that is being taken back counts: the robot may have heard it. */
    locked: running || MOVES.some((move) => move !== 'pause' && memory.pending[move]),
    homeward: homewardOf(vacuum, status, memory.homeward),
    /** The error's code, and who has it. */
    problem: atDock ? dockError : error ? vacuumError : '',
    problemAt: atDock ? 'dock' : error ? 'robot' : '',
    place: placeOf(vacuum, memory.place),
    can: Object.fromEntries(Object.entries(FEATURES).map(([name, bit]) => [name, !!(features & bit)])) as Record<Feature, boolean>,
    percent: number('clean_percent'),
    room: (segment !== null && roomName(segment)) || here,
    segment, roomName,
    /** Area and time would still be those of the last clean. */
    old,
    /** Some floor is done. Until then the robot may still be driving to the first room. */
    begun,
    /** It cleans the room it's in, and doesn't only drive through or along its edge. */
    inside: begun && (!memory.started?.rooms.length || segment === null || memory.started.rooms.includes(segment)),
    minutes: minutes === null ? null : Math.round(minutes * 60),
    area: old ? null : number('cleaning_area'),
    battery: number('battery'),
    mode,
    /** The robot tells that its mop is off, and there's no dock that could put it on. */
    mopless: (text('mop_attached') || memory.last.mop_attached) === 'off' && !ids.mop_washing,
    only: { vacuum: 'vacuum only', mop: 'mop only' }[mode] ?? '',
    /** `undefined`: it doesn't tell when it cleaned. */
    cleaned: !ids.last_clean_end ? undefined : ended && { days: daysBetween(ended, now), weekday: WEEKDAYS[ended.getDay()] },
    /** Days since the tank was washed, when the robot has cleaned since. */
    tank: washed && ended && ended > washed ? daysBetween(washed, now) : null,
    /** The same, whether it has cleaned or not. */
    washed: washed && daysBetween(washed, now),
    parts,
    /** The one with the least life left. */
    part: parts.reduce<Part | null>((least, p) => (p.left !== null && p.left < (least?.left ?? Infinity) ? p : least), null),
    whole: config.floor ?? 'home',
  };
}

export const nameOfRoom = (hass: Hass, { name, area = '' }: MapConfig['rooms'][number]) => name ?? hass.areas?.[area]?.name ?? words(area);

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Calendar days. Rounded, because a day can have 23 or 25 hours. */
const daysBetween = (from: Date, to: Date) => Math.round((midnight(to) - midnight(from)) / 864e5);
export const words = (code: string) => (code.charAt(0).toUpperCase() + code.slice(1)).replace(/_/g, ' ');

/** What only the window shows: every setting with its options, the dock's jobs, and what is set once. */
export type Details = ReturnType<typeof readDetails>;
export function readDetails(hass: Hass, entity: string, ids: Ids, memory: Memory) {
  const { text, hours, setting } = reader(hass, entity, ids, memory);
  const options = (key: string) => (key === 'fan_speed' ? hass.states[entity]?.attributes.fan_speed_list : ids[key] ? hass.states[ids[key]!]?.attributes.options : undefined) ?? [];
  const has = (key: string) => !!ids[key];
  const count = hours('total_cleaning_count'), time = hours('total_cleaning_time'), area = hours('total_cleaning_area');
  const robot = hass.entities[entity]?.device_id;
  const since = robot ? hass.devices[robot]?.created_at : undefined;
  const modes = options('cleaning_mode');
  const water = options('mop_intensity');
  const offered = modes.length ? ['vac_and_mop', 'vacuum', 'mop'].filter((mode) => modes.includes(mode)) : water.includes('off') ? ['vac_and_mop', 'vacuum'] : [];
  return {
    modes: memory.vacuum_then_mop ? [THEN_MOP, ...offered] : offered,
    presets: PRESETS.filter((preset) => options('fan_speed').includes(preset)),
    /** By translation key: what is set, and what else there is. */
    set: (key: string) => ({ now: setting(key), options: options(key).filter((o) => o !== 'off' && o !== 'unknown' && !isPreset(o)) }),
    jobs: DOCK_JOBS.filter(has),
    job: (name: DockJob) => text(name) === 'on',
    /** Hours of mop drying left. */
    drying: hours('mop_drying_remaining_time'),
    /** `undefined`: the robot has no such thing. `null`: it doesn't say. */
    volume: has('volume') ? (text('volume') === '' ? null : Math.round(Number(text('volume')))) : undefined,
    dnd: has('dnd_switch') ? text('dnd_switch') : undefined,
    quiet: [text('dnd_start_time').slice(0, 5), text('dnd_end_time').slice(0, 5)],
    lock: has('child_lock') ? text('child_lock') : undefined,
    lockAt: hass.entities[ids.child_lock ?? '']?.device_id === robot ? 'robot' : 'dock',
    totals: count !== null && time !== null && area !== null ? { count, time, area } : null,
    weeks: since ? (Date.now() / 1000 - since) / 604800 : null,
    canReset: (part: string) => has(PARTS[part].reset),
    canFix: has('resolve_dock_error'),
  };
}

// ---------- what the card says ----------

export type Kind = 'offline' | 'problem' | 'cleaning' | 'paused' | 'trip' | 'stopped' | 'tank' | 'busy' | 'part' | 'idle';
const AT_WORK = ['washing_the_mop', 'emptying_the_bin', 'attaching_the_mop'];
const REPLIES: Record<Move, string> = { start: 'Starting…', pause: 'Pausing…', stop: 'Stopping…', dock: 'Sending home…', spot: 'Starting…' };
export const PASSES = ['', '', 'twice', 'three times'];
const VERBS: Record<string, string> = { vac_then_mop: 'Vacuum, then mop', vac_and_mop: 'Vacuum and mop', vacuum: 'Vacuum', mop: 'Mop' };
export const MODES: Record<string, string> = { vac_then_mop: 'Vacuum, then mop', vac_and_mop: 'Vacuum and mop', vacuum: 'Vacuum only', mop: 'Mop only' };
/** Without a mop on it the robot vacuums, whatever is set. */
export const modeOf = (r: Robot) => (r.mopless ? 'vacuum' : r.mode);

/** Which command got no answer. */
const FAILED: Record<string, string> = {
  start: 'It didn’t start.', resume: 'It didn’t go on.', pause: 'It didn’t pause.', stop: 'It didn’t stop.', dock: 'It isn’t going to its dock.',
  spot: 'The spot clean didn’t start.', locate: 'It didn’t answer Find.', fixed: 'The dock still reports the problem.', setting: 'The setting didn’t change.',
  mop_washing: 'The mop wash didn’t change.', mop_drying: 'The drying didn’t change.', dust_emptying: 'The bin wasn’t emptied.',
};
/** What to do about a problem. The clean water tank gets refilled, the dirty one emptied, and washed once a week. */
const HELP: Record<string, string> = {
  water_empty: 'Fill the clean water tank and put it back.',
  waste_water_tank_full: 'Empty the dirty water tank, rinse it and put it back.',
  cleaning_tank_full_or_blocked: 'Take the tray out of the dock, rinse it and put it back.',
  main_brush_jammed: 'Turn the robot over and free the main brush.',
  side_brush_jammed: 'Turn the robot over and free the side brush.',
  wheels_jammed: 'Turn the robot over and free its wheels.',
  robot_trapped: 'Carry the robot to an open spot.',
};

const list = (...parts: (string | false | null)[]) => parts.filter(Boolean).join(' · ');
/** How far a clean is: "62%", or "41 m²" from a robot without a percentage. */
export const amount = (r: Robot) => (r.percent ? `${r.percent}%` : r.area ? `${r.area} m²` : '');
/** "today", "yesterday", "Monday", "12 days ago" */
export const dayText = (c: { days: number; weekday: string }) => (c.days < 1 ? 'today' : c.days === 1 ? 'yesterday' : c.days < 7 ? c.weekday : `${c.days} days ago`);
/** Always in days, because the reminder counts to seven. */
export const washedText = (days: number | null) => (days === null ? 'Not recorded yet' : `Washed ${days < 2 ? dayText({ days, weekday: '' }) : `${days} days ago`}`);
/** Hours as "2 h 25 min", to 5 minutes: the robot doesn't tell it finer. */
export function timeText(hours: number) {
  const minutes = Math.max(5, Math.round(hours * 12) * 5), h = Math.floor(minutes / 60), min = minutes % 60;
  return [h && `${h} h`, min && `${min} min`].filter(Boolean).join(' ');
}
export const percentLeft = (part: Part) => Math.max(0, Math.floor(part.left! * 100));
export const isDue = (part: Part) => part.left !== null && part.left < 0.1;

/** "Vacuum and mop 2 rooms twice": what the next start would do, or the one that was just tapped. */
export function jobText(r: Robot, { rooms, passes }: Job) {
  const what = !rooms.length ? `the whole ${r.whole}` : rooms.length === 1 ? r.roomName(rooms[0]) || 'one room' : `${rooms.length} rooms`;
  return [VERBS[modeOf(r)] ?? 'Clean', what, PASSES[passes]].filter(Boolean).join(' ');
}

/**
 * What the rooms show: the clean that runs or was just started, as far as it's known, else what is picked.
 * `rooms` started elsewhere: nobody knows which. `null`: the robot only drives.
 */
export function plan(r: Robot, m: Memory): { what: 'home' | 'picked' | 'rooms' | 'zone' | 'spot' | null; rooms: number[]; passes: number | null; going: boolean } {
  const known = ({ rooms, passes }: Job, going: boolean) => ({ what: rooms.length ? 'picked' as const : 'home' as const, rooms, passes, going });
  if (!r.locked) return known({ rooms: m.picked, passes: m.passes }, false);
  if (m.started && !r.homeward) return known(m.started, true);
  const what = m.pending.spot ? 'spot' : r.homeward ? null : m.covers;
  return { what, rooms: [], passes: what === 'home' ? 1 : null, going: true };
}

/** "now" or "in ~4 weeks". `pace`: how much of its counter goes in a week. `null`: not known. */
export function whenDue(part: Part, pace: number | null) {
  if (isDue(part)) return 'now';
  if (!pace) return null;
  const weeks = Math.round(part.amount / pace);
  return weeks < 1 ? 'this week' : weeks < 9 ? `in ~${weeks} week${weeks === 1 ? '' : 's'}` : `in ~${Math.round(weeks / 4.35)} months`;
}
/** Per week, the same for every part: they count cleaning hours. The tray counts mop washes, about 2.8 in a clean. */
export const paceOf = (part: Part, { totals, weeks }: Details) => (totals && weeks && weeks > 0 ? (part.washes ? totals.count * 2.8 : totals.time) / weeks : null);
export const leftText = (part: Part) => `${Math.round(part.amount)} ${part.washes ? 'washes' : 'h'} left`;

/**
 * One message wins: problem, cleaning, stopped in a room, tank wash, busy at the dock, part due, then just the last clean.
 * With the window's `details` the message is a sentence, because numbers and buttons stand beside it.
 */
export function message(r: Robot, m: Memory, name: string, details?: Details) {
  const run = r.running;
  const kind: Kind = r.offline ? 'offline'
    : r.error ? 'problem'
    : run ? (r.vacuum === 'paused' ? 'paused' : r.vacuum === 'cleaning' ? 'cleaning' : 'trip') // trip: to the dock, or at it, in the middle of a clean
    : r.vacuum === 'idle' && r.place === 'away' ? 'stopped'
    : r.tank !== null && r.tank >= 7 ? 'tank'
    : AT_WORK.includes(r.status) ? 'busy'
    : r.part && isDue(r.part) ? 'part' : 'idle';

  const tap = MOVES.find((move) => m.pending[move]);
  // Home Assistant can hear from the robot up to 30 s late, so a tap is answered here until then.
  const reply = tap && (tap === 'start' && r.homeward ? REPLIES.dock : tap === 'start' && run ? 'Resuming…' : REPLIES[tap]);

  const room = r.inside ? r.room : '';
  const roomless = m.covers === 'rooms' && !r.begun ? 'On its way' : 'Cleaning';

  let title: string, detail: string, big: number | null = null, failed = false;
  if (details) [title, detail] = sentences();
  else {
    const does = r.status || r.vacuum;
    const doing = ['returning_home', 'docking', 'returning'].includes(does) ? 'Going home' : words(does);
    // The percentage falls back to 0 while the robot is still on its way home from a finished clean.
    const done = !!r.percent && `${r.percent}% done`;
    const area = r.area !== null && `${r.area} m²`;
    const battery = r.battery !== null && `battery ${r.battery}%`;
    const cleaned = r.cleaned === undefined ? '' : !r.cleaned ? 'No clean yet' : `Cleaned ${dayText(r.cleaned)}`;

    [title, detail] = ({
      offline: () => [`${name} is offline`, 'No data from the robot'],
      problem: () => [r.error, run ? list(done, battery) : cleaned],
      cleaning: () => [room || roomless, list(r.minutes !== null && `${r.minutes} min`, area, battery)],
      paused: () => ['Paused', list(r.room, battery)],
      trip: () => [doing, list(done, area, battery)],
      stopped: () => ['Stopped', list('Not in its dock', battery)],
      tank: () => ['Wash the water tank', `Washed ${r.tank} days ago`],
      busy: () => [doing, cleaned],
      part: () => [r.part!.task, list(`${percentLeft(r.part!)}% left`, cleaned)],
      idle: () => r.vacuum === 'idle' && !r.place ? ['Idle', cleaned] : [cleaned || words(r.vacuum), ''],
    } satisfies Record<Kind, () => string[]>)[kind]();

    failed = (MOVES as readonly string[]).includes(m.failed);
    const said = failed ? 'The robot didn’t react' : reply;
    if (said && kind === 'problem') detail = said; // a problem keeps the title
    else if (said) {
      title = said;
      if (failed) detail = 'Try again';
      else if (!run) detail = tap === 'start' ? covered() : '';
    }
    if ((kind === 'cleaning' || kind === 'paused') && !failed && r.begun) big = r.percent;
  }

  /** What a start from here covers: "Whole home, vacuum only". */
  function covered() {
    const { rooms, passes } = m.started ?? { rooms: m.picked, passes: m.passes };
    const what = !rooms.length ? `Whole ${r.whole}` : rooms.length === 1 ? r.roomName(rooms[0]) || 'One room' : `${rooms.length} rooms`;
    return [[what, PASSES[passes]].filter(Boolean).join(' '), r.only].filter(Boolean).join(', ');
  }

  function sentences(): string[] {
    const d = details!, far = run || r.homeward ? amount(r) : '', done = far && `${far} cleaned`;
    const later = done ? `${done}, then it goes on` : 'It goes on afterwards';
    const why = FAILED[m.failed !== 'start' || !run ? m.failed : r.homeward ? 'dock' : 'resume'];
    if (kind === 'offline') return [`${name} is offline`, 'Home Assistant can’t reach it. Check its power and the Wi-Fi.'];
    // What to do about it stays, whatever is tapped meanwhile: the tapped button answers by itself.
    if (kind === 'problem') return [r.error, [why, HELP[r.problem] ?? `Look at the ${r.problemAt}. Its app says more.`].filter(Boolean).join(' ')];
    if (why) return ['The robot didn’t react', `${why} Try again.`];
    if (reply) return [reply, tap === 'spot' ? 'A small area around the robot' : tap === 'start' && !run && m.started ? jobText(r, m.started) : done];
    if (r.homeward) return [kind === 'paused' ? 'Paused on its way home' : 'Going home', m.ended === null ? done : m.ended ? `This clean ended at ${m.ended}` : 'This clean has ended'];

    const { what, rooms, passes } = plan(r, m);
    const covers = { home: `whole ${r.whole}`, rooms: 'picked rooms', picked: rooms.length === 1 ? 'one room' : `${rooms.length} rooms`, zone: '', spot: '' }[what ?? 'zone'];
    const next = r.parts.filter((p) => p.left !== null)
      .sort((a, b) => a.amount / (paceOf(a, d) || PARTS[a.key].life) - b.amount / (paceOf(b, d) || PARTS[b.key].life))[0];
    const when = next && whenDue(next, paceOf(next, d));
    return ({
      cleaning: () => what === 'spot' ? ['Cleaning a spot', 'A small area around the robot']
        : what === 'zone' ? ['Cleaning an area', 'Picked in the Roborock app']
        : [room ? `Cleaning ${room}` : roomless, words(list(MODES[modeOf(r)] ?? { smart_mode: 'Smart', custom: 'Per room' }[r.mode] ?? '', covers, PASSES[passes ?? 1]))],
      paused: () => [r.room ? `Paused in ${r.room}` : 'Paused', r.place === 'dock' ? 'Resume, or stop the clean' : 'Resume, or send it to the dock'],
      trip: () => r.status === 'detaching_the_mop' ? ['Getting ready', 'It leaves its mop at the dock first'] : [r.status ? words(r.status) : 'At the dock', later],
      stopped: () => ['Stopped', r.room ? `In ${r.room}, away from its dock` : 'Away from its dock'],
      tank: () => ['Wash the water tank', `The dirty one, ${washedText(r.tank).toLowerCase()}`],
      busy: () => [words(r.status), 'At the dock'],
      part: () => [r.part!.task, `${percentLeft(r.part!)}% left`],
      idle: () => r.vacuum === 'idle' && !r.place ? ['Idle', 'It doesn’t say where it is']
        : r.status && !['charging', 'charging_complete', 'idle'].includes(r.status) ? [words(r.status), 'At the dock']
        // At rest it says "charging" at 100 % too.
        : [r.status === 'charging' && (r.battery ?? 100) < 100 ? 'Charging' : 'Ready',
          d.job('mop_drying') ? `The mop is drying${d.drying ? `, ${timeText(d.drying)} left` : ''}`
          : next ? `Next: ${next.task.toLowerCase()}${when ? ` ${when}` : `, ${leftText(next)}`}` : ''],
    } as Record<string, () => string[]>)[kind]();
  }

  // One button for both. A robot that has only one of them keeps that one, greyed while it makes no sense.
  const { going } = r;
  const main = going ? (r.can.pause ? 'pause' : r.can.start && 'start') : r.can.start ? 'start' : r.can.pause && 'pause';
  return {
    kind, title, detail, going, big,
    tone: kind === 'problem' ? 'bad' : (kind === 'tank' || kind === 'part') && !reply && !failed ? 'due' : '',
    /** What the big button does. `false`: the robot takes neither, so there is no button. */
    main,
    word: main === 'pause' ? 'Pause' : r.waiting ? 'Resume' : 'Start',
    /** The big button makes no sense now, or waits for the answer to a stop or to a start that is taken back. */
    mainOff: (main === 'pause') !== going || !!m.pending.stop || (!!m.pending.dock && !run),
    /** Already home, nothing to send. Dock still cancels a Start that was just tapped. */
    dockOff: r.vacuum === 'docked' && !run && tap !== 'start',
    /** How the next clean differs from the usual vacuum + mop. */
    only: run || kind === 'offline' ? '' : r.only,
    /** How much of the floor is clean, 0 to 1. `null`: the robot doesn't say, or has just finished. */
    share: !run ? 0 : r.percent === null || (!r.percent && r.vacuum === 'returning') ? null : r.percent / 100,
  };
}
