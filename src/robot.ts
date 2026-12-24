// Reads a robot from Home Assistant and decides what the card says about it. No drawing here.
// Never asks which model it is, only what Home Assistant offers for it. What isn't there isn't shown.
import type { Icon } from './icons';

/** The parts of Home Assistant's `hass` object the card uses. */
export interface Hass {
  states: Record<string, EntityState | undefined>;
  entities: Record<string, { entity_id: string; device_id?: string; platform?: string; translation_key?: string }>;
  devices: Record<string, { id: string; identifiers: string[][] }>;
  formatEntityState?(state: EntityState): string;
  callService(domain: string, service: string, data: { entity_id: string }): Promise<unknown>;
}
export interface EntityState {
  state: string;
  attributes: { friendly_name?: string; device_class?: string; unit_of_measurement?: string; supported_features?: number };
}

export interface Config {
  type: string;
  entity: string;
  name?: string;
  tank_washed?: string;
}

/** The command just tapped, until the robot answers. `failed`: it never did. */
export type Tap = '' | 'start' | 'pause' | 'dock' | 'failed';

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

/** Full life of each part in hours. */
const PARTS: Record<string, { task: string; icon: Icon; life: number; reserve?: number }> = {
  sensor_time_left: { task: 'Wipe sensors', icon: 'eye', life: 30 },
  // Counts mop washes, not hours: from 150 down. Rinsing it after about 35 is what Roborock's "once a month" comes to.
  strainer_time_left: { task: 'Rinse cleaning tray', icon: 'tray', life: 35, reserve: 115 },
  side_brush_time_left: { task: 'Replace side brush', icon: 'sideBrush', life: 200 },
  filter_time_left: { task: 'Replace filter', icon: 'filter', life: 150 },
  main_brush_time_left: { task: 'Replace main brush', icon: 'mainBrush', life: 300 },
};
const KEYS = [
  'status', 'clean_percent', 'in_cleaning', 'current_room', 'cleaning_time', 'cleaning_area', 'battery',
  'vacuum_error', 'dock_error', 'last_clean_end', 'cleaning_mode', ...Object.keys(PARTS),
];

// ---------- reading them ----------

/** Home Assistant's `VacuumEntityFeature`. */
const FEATURES = { pause: 4, dock: 16, start: 8192 };
const HOURS: Record<string, number> = { s: 1 / 3600, min: 1 / 60, h: 1, d: 24 };
const DOCK_ERRORS: Record<string, string> = {
  water_empty: 'Refill clean water',
  waste_water_tank_full: 'Empty dirty water',
  cleaning_tank_full_or_blocked: 'Check the dock tray',
};

/** What the robot reports. `null` is something it doesn't have or doesn't say. */
export type Robot = ReturnType<typeof readRobot>;

export function readRobot(hass: Hass, config: Config, ids: Ids, now = new Date()) {
  const entity = (id?: string) => {
    const e = id ? hass.states[id] : undefined;
    return e && e.state !== 'unknown' && e.state !== 'unavailable' ? e : undefined;
  };
  const text = (key: string) => entity(ids[key])?.state ?? '';
  const number = (key: string) => (text(key) === '' ? null : Math.round(Number(text(key))));
  const hours = (key: string) => {
    const e = entity(ids[key]);
    return e ? Number(e.state) * (HOURS[e.attributes.unit_of_measurement ?? 'h'] ?? 1) : null;
  };
  const date = (id?: string) => {
    const e = entity(id);
    return e ? new Date(e.state) : null;
  };
  const vacuum = hass.states[config.entity]?.state ?? 'unavailable';
  const features = hass.states[config.entity]?.attributes.supported_features ?? 0;
  const status = text('status');

  const ended = date(ids.last_clean_end);
  const washed = date(config.tank_washed);
  const minutes = hours('cleaning_time');

  // The part with the least life left.
  let part: { task: string; icon: Icon; left: number } | null = null;
  for (const [key, { task, icon, life, reserve = 0 }] of Object.entries(PARTS)) {
    const h = hours(key);
    if (h !== null && (h - reserve) / life < (part?.left ?? Infinity)) part = { task, icon, left: (h - reserve) / life };
  }

  const dockError = text('dock_error');
  const vacuumError = text('vacuum_error');
  const said = (key: string) => hass.formatEntityState?.(hass.states[ids[key]!]!) ?? words(text(key));
  const error = dockError && dockError !== 'ok' ? DOCK_ERRORS[dockError] ?? said('dock_error')
    : vacuumError && vacuumError !== 'none' ? said('vacuum_error')
    : vacuum === 'error' ? words(status || 'error') : '';

  // At the dock in the middle of a clean (mop wash, charging) the vacuum itself only says "docked".
  const busy = ['cleaning', 'returning', 'paused', 'error'].includes(vacuum);
  const running = busy || (vacuum !== 'idle' && (text('in_cleaning') === 'on' || Number(text('clean_percent')) > 0));

  return {
    vacuum, status, error, running,
    can: { start: !!(features & FEATURES.start), pause: !!(features & FEATURES.pause), dock: !!(features & FEATURES.dock) },
    percent: number('clean_percent'),
    room: text('current_room'),
    minutes: minutes === null ? null : Math.round(minutes * 60),
    area: number('cleaning_area'),
    battery: number('battery'),
    only: { vacuum: 'vacuum only', mop: 'mop only' }[text('cleaning_mode')] ?? '',
    /** `undefined`: it doesn't tell when it cleaned. */
    cleaned: !ids.last_clean_end ? undefined : ended && { days: daysBetween(ended, now), weekday: WEEKDAYS[ended.getDay()] },
    /** Days since the tank was washed, when the robot has cleaned since. */
    tank: washed && ended && ended > washed ? daysBetween(washed, now) : null,
    part,
  };
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Calendar days. Rounded, because a day can have 23 or 25 hours. */
const daysBetween = (from: Date, to: Date) => Math.round((midnight(to) - midnight(from)) / 864e5);
const words = (code: string) => (code.charAt(0).toUpperCase() + code.slice(1)).replace(/_/g, ' ');

// ---------- what the card says ----------

export type Kind = 'offline' | 'problem' | 'cleaning' | 'paused' | 'trip' | 'tank' | 'busy' | 'part' | 'idle';
const DOCK_JOBS = ['washing_the_mop', 'emptying_the_bin', 'attaching_the_mop', 'detaching_the_mop'];
const REPLIES = { start: 'Starting…', pause: 'Pausing…', dock: 'Sending home…', failed: 'The robot didn’t react' };

/** One message wins: problem, cleaning, tank wash, busy at the dock, part due, then just the last clean. */
export function message(r: Robot, tap: Tap, name: string) {
  const run = r.running;
  const kind: Kind = r.vacuum === 'unavailable' ? 'offline'
    : r.error ? 'problem'
    : run ? (r.vacuum === 'paused' ? 'paused' : r.vacuum === 'cleaning' ? 'cleaning' : 'trip') // trip: to the dock, or at it, in the middle of a clean
    : r.tank !== null && r.tank >= 7 ? 'tank'
    : DOCK_JOBS.includes(r.status) ? 'busy'
    : r.part && r.part.left < 0.1 ? 'part' : 'idle';

  const list = (...parts: (string | false | null)[]) => parts.filter(Boolean).join(' · ');
  const days = r.cleaned?.days ?? 0;
  const cleaned = r.cleaned === undefined ? ''
    : !r.cleaned ? 'No clean yet'
    : `Cleaned ${days < 1 ? 'today' : days === 1 ? 'yesterday' : days < 7 ? r.cleaned.weekday : `${days} days ago`}`;
  const does = r.status || r.vacuum;
  const doing = ['returning_home', 'docking', 'returning'].includes(does) ? 'Going home' : words(does);
  // The percentage falls back to 0 while the robot is still on its way home from a finished clean.
  const done = !!r.percent && `${r.percent}% done`;
  const area = r.area !== null && `${r.area} m²`;
  const battery = r.battery !== null && `battery ${r.battery}%`;

  let [title, detail] = ({
    offline: () => [`${name} is offline`, 'No data from the robot'],
    problem: () => [r.error, run ? list(done, battery) : cleaned],
    cleaning: () => [r.room || 'Cleaning', list(r.minutes !== null && `${r.minutes} min`, area, battery)],
    paused: () => ['Paused', list(r.room, battery)],
    trip: () => [doing, list(done, area, battery)],
    tank: () => ['Wash the water tank', `Washed ${r.tank} days ago`],
    busy: () => [doing, cleaned],
    part: () => [r.part!.task, list(`${Math.max(0, Math.floor(r.part!.left * 100))}% left`, cleaned)],
    idle: () => [cleaned || words(r.vacuum), ''],
  } satisfies Record<Kind, () => string[]>)[kind]();

  // Home Assistant can hear from the robot up to 30 s late, so a tap is answered here until then.
  const reply = tap && (tap === 'start' && run ? 'Resuming…' : REPLIES[tap]);
  if (reply && kind === 'problem') detail = reply; // a problem keeps the title
  else if (reply) {
    title = reply;
    if (tap === 'failed') detail = 'Try again';
    else if (!run) detail = tap === 'start' ? list('Whole home', r.only).replace(' · ', ', ') : '';
  }

  const going = r.vacuum === 'cleaning' || r.vacuum === 'returning' || kind === 'trip';
  // One button for both. A robot that has only one of them keeps that one, greyed while it makes no sense.
  const main = going ? (r.can.pause ? 'pause' : r.can.start && 'start') : r.can.start ? 'start' : r.can.pause && 'pause';
  return {
    kind, title, detail, going,
    tone: kind === 'problem' ? 'bad' : (kind === 'tank' || kind === 'part') && !reply ? 'due' : '',
    /** The percentage leads the title. */
    big: (kind === 'cleaning' || kind === 'paused') && tap !== 'failed' ? r.percent : null,
    /** What the big button does. `false`: the robot takes neither, so there is no button. */
    main,
    word: main === 'pause' ? 'Pause' : run && !going ? 'Resume' : 'Start',
    /** The big button makes no sense now. */
    mainOff: (main === 'pause') !== going,
    /** Already home, nothing to send. Dock still cancels a Start that was just tapped. */
    dockOff: r.vacuum === 'docked' && !run && tap !== 'start',
    /** How the next clean differs from the usual vacuum + mop. */
    only: run || kind === 'offline' ? '' : r.only,
    /** How much of the floor is clean, 0 to 1. `null`: the robot doesn't say, or has just finished. */
    share: !run ? 0 : r.percent === null || (!r.percent && r.vacuum === 'returning') ? null : r.percent / 100,
  };
}
