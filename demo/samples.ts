// An invented home with invented robots: every sample the demo page and the tests use.
// To see something new, add an entry to ROBOTS or STATES.
import type { Control } from '../src/control';
import type { Config, Hass, MapConfig } from '../src/robot';

export interface Sample {
  vacuum: string; status: string; cleaning: boolean; progress: number; room: string; minutes: number; area: number; battery: number;
  error: string; dockError: string; mode: string; suction: string; water: string; route: string;
  /** What the dock does, and hours of drying left. */
  job: '' | 'mop_washing' | 'mop_drying' | 'dust_emptying'; drying: number;
  mopOn: boolean; volume: number; dnd: string; lock: string; empty: string;
  /** Days since the last clean and the last tank wash. `null`: never. */
  cleanedDays: number | null; tankDays: number | null;
  /** Percent of life left. */
  sensors: number; tray: number; sideBrush: number; filter: number; mainBrush: number;
  /** Values that Home Assistant doesn't know now, and entities that aren't there, by translation key. */
  unknown: string[]; missing: string[];
}
type Has = 'sensors' | 'percent' | 'dock' | 'rooms';

const ALL = 4 + 8 + 16 + 256 + 512 + 1024 + 8192;
/** The invented robots. `features` and `has`: what Home Assistant offers for each. */
export const ROBOTS = {
  rover: { name: 'Rover: everything', features: ALL, has: ['sensors', 'percent', 'dock', 'rooms'], config: { entity: 'vacuum.rover', name: 'Rover', tank_washed: 'input_button.tank', vacuum_then_mop: true } },
  scout: { name: 'Scout: no percentage, no dock, no rooms', features: ALL, has: ['sensors'], config: { entity: 'vacuum.scout', name: 'Scout', floor: 'basement' } },
  simple: { name: 'Simple: start, stop and dock', features: 8 + 16 + 8192, has: [], config: { entity: 'vacuum.simple', name: 'Simple' } },
  basic: { name: 'Basic: only its state', features: 0, has: [], config: { entity: 'vacuum.basic' } },
} satisfies Record<string, { name: string; features: number; has: Has[]; config: Omit<Config, 'type'> }>;
export type RobotName = keyof typeof ROBOTS;

/** Areas as Home Assistant gives them. */
const AREAS = { living: { name: 'Living Room', icon: 'mdi:sofa' }, kitchen: { name: 'Kitchen', icon: 'mdi:silverware' }, bedroom: { name: 'Bedroom', icon: 'mdi:bed' } };
/** What the robot itself calls its rooms. */
const LIST: Record<string, string> = { 1: 'Kitchen', 2: 'Living', 3: 'Bedroom', 4: 'Hallway', 5: 'Study', 6: 'Attic bathroom' };
const FLAT: MapConfig = {
  size: [360, 300],
  dock: [8, 60],
  rooms: [
    { area: 'living', segment: 2, color: '#4f7f73', points: [[0, 0], [170, 0], [170, 90], [120, 90], [120, 160], [0, 160]] },
    { area: 'kitchen', segment: 1, color: '#b08948', points: [[170, 0], [295, 0], [295, 90], [170, 90]] },
    { area: 'bedroom', segment: 3, color: '#7a6bb0', points: [[0, 160], [165, 160], [165, 300], [0, 300]] },
    { name: 'Hallway', segment: 4, icon: 'mdi:door', points: [[120, 90], [360, 90], [360, 135], [165, 135], [165, 160], [120, 160]] },
    { name: 'Study', segment: 5, icon: 'mdi:shimmer', color: '#c7d3d9', points: [[165, 135], [360, 135], [360, 300], [165, 300]] },
  ],
};
/** Homes for a robot that knows rooms. */
export const HOMES = {
  map: { name: 'A map', map: FLAT },
  small: {
    name: 'A small room, and one without a number',
    map: { ...FLAT, rooms: [
      ...FLAT.rooms.slice(0, 4), { name: 'Attic bathroom', segment: 6, icon: 'mdi:bathtub', color: '#eeeeee', points: [[295, 0], [360, 0], [360, 90], [295, 90]] },
      { name: 'Study', icon: 'mdi:shimmer', points: [[165, 135], [360, 135], [360, 300], [165, 300]] },
    ] },
  },
  odd: {
    name: 'Slanted walls',
    map: { dock: [150, 298], rooms: [
      { name: 'Kitchen', segment: 1, icon: 'mdi:silverware', color: '#b08948', points: [[60, 0], [200, 0], [200, 120], [0, 120], [0, 60]] },
      { name: 'Studio', segment: 2, icon: 'mdi:sofa', color: '#4f7f73', points: [[0, 120], [200, 120], [260, 200], [200, 300], [0, 300]] },
    ] },
  },
  none: { name: 'No map yet', map: undefined },
} satisfies Record<string, { name: string; map?: MapConfig }>;
export type HomeName = keyof typeof HOMES;

const has = (robot: RobotName, what: Has) => (ROBOTS[robot].has as Has[]).includes(what);
export const config = (robot: RobotName, home: HomeName = 'map'): Config =>
  ({ type: 'custom:vacuum-floorplan-card', ...ROBOTS[robot].config, ...(has(robot, 'rooms') && { map: HOMES[home].map }) });

const rest: Sample = {
  vacuum: 'docked', status: 'charging', cleaning: false, progress: 0, room: 'Kitchen', minutes: 68, area: 71, battery: 100,
  error: 'none', dockError: 'ok', mode: 'vac_and_mop', suction: 'balanced', water: 'low', route: 'standard',
  job: '', drying: 0, mopOn: false, volume: 75, dnd: 'off', lock: 'off', empty: 'smart', cleanedDays: 0, tankDays: 5,
  sensors: 60, tray: 31, sideBrush: 94, filter: 97, mainBrush: 98, unknown: [], missing: [],
};
const run: Partial<Sample> = { vacuum: 'cleaning', status: 'cleaning', cleaning: true, progress: 62, minutes: 57, area: 54, battery: 71, cleanedDays: 2 };
const long: Partial<Sample> = { ...run, minutes: 128, area: 112, battery: 100 };
export const sample = (over: Partial<Sample> = {}): Sample => ({ ...rest, ...over });

const RESETS = ['reset_sensor_consumable', 'reset_side_brush_consumable', 'reset_air_filter_consumable', 'reset_main_brush_consumable', 'reset_dock_strainer_consumable'];

/** The states on the demo page are listed by group, in this order. */
export const GROUPS = ['At rest', 'Cleaning', 'Needs you', 'Just tapped', 'Settings', 'Long texts'] as const;
interface State {
  group: (typeof GROUPS)[number];
  name: string;
  s: Sample;
  /** What a robot must have to be in this state. */
  needs?: Has;
  /** The small widget looks the same as in another state. */
  window?: boolean;
  /** The vacuum's state before this one: "idle" and "error" alone don't tell where the robot is. */
  before?: string;
  /** What was done on this screen before the robot got into this state. `news` is a report in between. */
  past?: (c: Control, news: (over: Partial<Sample>) => void) => void;
  /** What was tapped just now. */
  tap?: (c: Control) => void;
  /** Home Assistant refuses the command. */
  fail?: boolean;
}
const vac = { mode: 'vacuum', water: 'off' };
const home_ = { vacuum: 'returning', status: 'returning_home', progress: 0, cleaning: false };
const rooms = (passes = 1) => (c: Control) => {
  c.pickRoom(1);
  c.pickRoom(2);
  c.setPasses(passes);
  c.start();
};
export const STATES: Record<string, State> = {
  docked: { group: 'At rest', name: 'Docked, nothing to do', s: sample() },
  yesterday: { group: 'At rest', name: 'Cleaned yesterday', needs: 'sensors', s: sample({ cleanedDays: 1 }) },
  weekday: { group: 'At rest', name: 'Cleaned some days ago', needs: 'sensors', s: sample({ cleanedDays: 6, tankDays: 6 }) },
  old: { group: 'At rest', name: 'Not cleaned for 12 days', needs: 'sensors', s: sample({ cleanedDays: 12, tankDays: 11 }) },
  never: { group: 'At rest', name: 'Never cleaned', needs: 'sensors', s: sample({ cleanedDays: null, tankDays: null }) },
  vacuumonly: { group: 'At rest', name: 'Vacuum only picked', needs: 'sensors', s: sample({ ...vac }) },
  nowash: { group: 'At rest', name: 'Tank wash never recorded', needs: 'dock', s: sample({ tankDays: null }) },
  idledock: { group: 'At rest', name: 'Idle in its dock', before: 'docked', s: sample({ vacuum: 'idle', status: 'idle' }) },
  idlelost: { group: 'At rest', name: 'Idle, nobody knows where', s: sample({ vacuum: 'idle', status: 'idle' }) },
  low: { group: 'At rest', name: 'Charging', needs: 'sensors', window: true, s: sample({ battery: 84 }) },
  drying: { group: 'At rest', name: 'Drying the mop', needs: 'dock', window: true, s: sample({ job: 'mop_drying', drying: 2.4 }) },
  washed: { group: 'At rest', name: 'Washing the mop, no clean', needs: 'dock', s: sample({ status: 'washing_the_mop', job: 'mop_washing' }) },
  unmapped: { group: 'At rest', name: 'Rooms that aren’t on the map', needs: 'rooms', window: true, s: sample() },
  late: { group: 'At rest', name: 'Room list not here yet', needs: 'rooms', window: true, s: sample() },
  unknown: { group: 'At rest', name: 'Many values unknown', needs: 'sensors', window: true, s: sample({ job: 'mop_drying', unknown: ['battery', 'last_clean_end', 'cleaning_area', 'cleaning_time', 'volume', 'dnd_switch', 'child_lock', 'sensor_time_left', 'mop_drying_remaining_time', 'total_cleaning_time'] }) },

  detaching: { group: 'Cleaning', name: 'Mop coming off, right after Start', needs: 'dock', s: sample({ status: 'detaching_the_mop' }) },
  leaving: { group: 'Cleaning', name: 'Just left, numbers still of the last clean', needs: 'sensors', s: sample({ vacuum: 'cleaning', status: 'cleaning' }) },
  way: { group: 'Cleaning', name: 'On its way to the picked rooms', needs: 'rooms', past: (c) => { c.pickRoom(2); c.start(); }, s: sample({ ...run, status: 'segment_cleaning', progress: 0, minutes: 0, area: 0.2, room: 'Hallway' }) },
  cleaning: { group: 'Cleaning', name: 'Cleaning', s: sample(run) },
  paused: { group: 'Cleaning', name: 'Paused', s: sample({ ...run, vacuum: 'paused', status: 'paused' }) },
  rooms: { group: 'Cleaning', name: '2 rooms', needs: 'rooms', past: rooms(), s: sample({ ...run, status: 'segment_cleaning', progress: 45, room: 'Living' }) },
  twice: { group: 'Cleaning', name: '2 rooms, twice', needs: 'rooms', window: true, past: (c) => { c.setMode('vac_and_mop'); rooms(2)(c); }, s: sample({ ...run, status: 'segment_cleaning', progress: 45, room: 'Living' }) },
  elsewhere: { group: 'Cleaning', name: 'Rooms, started elsewhere', needs: 'rooms', window: true, s: sample({ ...run, status: 'segment_cleaning', progress: 45, room: 'Living' }) },
  zone: { group: 'Cleaning', name: 'An area from the app', needs: 'sensors', window: true, s: sample({ ...run, status: 'zoned_cleaning', progress: 40, area: 5 }) },
  spot: { group: 'Cleaning', name: 'A spot', needs: 'sensors', window: true, s: sample({ ...run, status: 'spot_cleaning', progress: 40, area: 1 }) },
  pauseddock: { group: 'Cleaning', name: 'Paused at the dock', needs: 'dock', window: true, before: 'docked', s: sample({ ...run, vacuum: 'paused', status: 'paused' }) },
  end: { group: 'Cleaning', name: 'Almost done, 100%', needs: 'percent', s: sample({ ...long, progress: 100, room: 'Hallway' }) },
  going: { group: 'Cleaning', name: 'On the way to wash the mop', needs: 'dock', s: sample({ ...long, progress: 62, vacuum: 'returning', status: 'going_to_wash_the_mop' }) },
  washing: { group: 'Cleaning', name: 'Washing the mop', needs: 'dock', s: sample({ ...run, vacuum: 'docked', status: 'washing_the_mop' }) },
  charging: { group: 'Cleaning', name: 'Charging in the middle of a clean', needs: 'sensors', s: sample({ ...run, vacuum: 'docked', status: 'charging', battery: 18 }) },
  home: { group: 'Cleaning', name: 'Going home after a clean', s: sample({ ...run, progress: 96, vacuum: 'returning', status: 'returning_home' }) },
  homezero: { group: 'Cleaning', name: 'Going home, percentage already back at 0', needs: 'percent', s: sample({ ...run, progress: 0, cleaning: false, vacuum: 'returning', status: 'returning_home', cleanedDays: 0 }) },
  sent: { group: 'Cleaning', name: 'Sent home from here', window: true, past: (c, news) => { news(run); c.dock(); }, s: sample({ ...run, ...home_ }) },
  pausedhome: { group: 'Cleaning', name: 'Paused on its way home', past: (c, news) => { news(run); c.dock(); news({ ...run, ...home_ }); }, s: sample({ ...run, ...home_, vacuum: 'paused', status: 'paused' }) },
  emptying: { group: 'Cleaning', name: 'Emptying the bin after a clean', needs: 'dock', s: sample({ status: 'emptying_the_bin' }) },
  emptyingonly: { group: 'Cleaning', name: 'Emptying the bin, vacuum only', needs: 'dock', s: sample({ status: 'emptying_the_bin', ...vac }) },

  tank: { group: 'Needs you', name: 'Tank wash due', needs: 'dock', s: sample({ tankDays: 8, cleanedDays: 1 }) },
  tankvac: { group: 'Needs you', name: 'Tank due, vacuum only', needs: 'dock', s: sample({ tankDays: 11, cleanedDays: 6, ...vac }) },
  part: { group: 'Needs you', name: 'Part due', needs: 'sensors', s: sample({ sideBrush: 6, cleanedDays: 1 }) },
  three: { group: 'Needs you', name: 'Three things due', needs: 'dock', window: true, s: sample({ tankDays: 8, sideBrush: 6, sensors: 8 }) },
  noreset: { group: 'Needs you', name: 'Part due, no reset buttons', needs: 'sensors', window: true, s: sample({ sideBrush: 6, missing: RESETS }) },
  problem: { group: 'Needs you', name: 'Problem', needs: 'dock', s: sample({ dockError: 'water_empty', cleanedDays: 1 }) },
  dockrefill: { group: 'Needs you', name: 'Dock problem, during a clean', needs: 'dock', s: sample({ ...run, vacuum: 'docked', status: 'charging', dockError: 'water_empty' }) },
  error: { group: 'Needs you', name: 'Robot problem, during a clean', before: 'cleaning', s: sample({ ...long, progress: 100, vacuum: 'error', status: 'error', error: 'main_brush_jammed' }) },
  errorhome: { group: 'Needs you', name: 'Robot problem, no clean running', needs: 'sensors', before: 'returning', s: sample({ vacuum: 'error', status: 'error', error: 'robot_trapped' }) },
  idle: { group: 'Needs you', name: 'Stopped in a room', before: 'cleaning', s: sample({ vacuum: 'idle', status: 'idle', battery: 71 }) },
  unavailable: { group: 'Needs you', name: 'Unavailable', s: sample({ vacuum: 'unavailable' }) },

  starting: { group: 'Just tapped', name: 'Start just tapped', s: sample(), tap: (c) => c.start() },
  startonly: { group: 'Just tapped', name: 'Start tapped, vacuum only', needs: 'sensors', s: sample({ ...vac }), tap: (c) => c.start() },
  startbad: { group: 'Just tapped', name: 'Start tapped with a problem', needs: 'dock', s: sample({ dockError: 'water_empty', cleanedDays: 1 }), tap: (c) => c.start() },
  pausing: { group: 'Just tapped', name: 'Pause just tapped', s: sample(run), tap: (c) => c.pause() },
  resuming: { group: 'Just tapped', name: 'Resume just tapped', s: sample({ ...run, vacuum: 'paused', status: 'paused' }), tap: (c) => c.start() },
  sending: { group: 'Just tapped', name: 'Dock just tapped', s: sample({ ...long, progress: 100 }), tap: (c) => c.dock() },
  noanswer: { group: 'Just tapped', name: 'No answer to a tap', s: sample(), tap: (c) => c.start(), fail: true },
  takenback: { group: 'Just tapped', name: 'Start taken back', s: sample(), tap: (c) => { c.start(); c.dock(); } },
  stopping: { group: 'Just tapped', name: 'Stop just tapped', s: sample(run), tap: (c) => c.stop() },
  nodock: { group: 'Just tapped', name: 'No answer to Dock', s: sample(run), tap: (c) => c.dock(), fail: true },
  norooms: { group: 'Just tapped', name: 'No answer, 2 rooms picked', needs: 'rooms', s: sample(), tap: rooms(), fail: true },
  refused: { group: 'Just tapped', name: 'A setting was refused', needs: 'sensors', window: true, s: sample(), tap: (c) => c.set('fan_speed', 'max'), fail: true },
  finding: { group: 'Just tapped', name: 'Find just tapped', needs: 'sensors', window: true, s: sample(), tap: (c) => c.locate() },

  atonce: { group: 'Settings', name: 'Vacuum and mop at once', needs: 'dock', window: true, past: (c) => c.setMode('vac_and_mop'), s: sample() },
  smart: { group: 'Settings', name: 'Smart', needs: 'dock', window: true, s: sample({ mode: 'unknown', suction: 'smart_mode', route: 'smart_mode' }) },
  perroom: { group: 'Settings', name: 'Per room', needs: 'dock', window: true, s: sample({ mode: 'unknown', suction: 'custom', route: 'custom' }) },
  maxplus: { group: 'Settings', name: 'Vacuum only, Max+', needs: 'dock', window: true, s: sample({ ...vac, suction: 'max_plus' }) },
  moponly: { group: 'Settings', name: 'Mop only', needs: 'dock', window: true, s: sample({ mode: 'mop', suction: 'off', water: 'moderate' }) },
  mopon: { group: 'Settings', name: 'With its mop on', needs: 'sensors', window: true, s: sample({ mopOn: true }) },

  begin: { group: 'Long texts', name: 'Just started, longest room', needs: 'sensors', s: sample({ ...run, progress: 3, room: 'Attic bathroom', minutes: 2, area: 1, battery: 100 }) },
  pausedbed: { group: 'Long texts', name: 'Paused in the longest room', needs: 'sensors', s: sample({ ...long, progress: 62, vacuum: 'paused', status: 'paused', room: 'Attic bathroom' }) },
  longpart: { group: 'Long texts', name: 'Longest part text', needs: 'dock', s: sample({ tray: 9, cleanedDays: 6 }) },
  longerror: { group: 'Long texts', name: 'Long error', needs: 'sensors', s: sample({ error: 'clean_carousel_exception', cleanedDays: 6 }) },
  longesterror: { group: 'Long texts', name: 'Longest error', needs: 'sensors', s: sample({ error: 'clear_brush_exception', cleanedDays: 6 }) },
};

const DAY = 864e5;
const daysAgo = (days: number | null, hour: number) => (days === null ? 'unknown' : new Date(new Date().setHours(0, 0, 0, 0) - days * DAY + hour * 36e5).toISOString());

export const statesOf = (robot: RobotName, window = false) => Object.keys(STATES).filter((id) => {
  const { needs, tap, window: only } = STATES[id];
  return (!needs || has(robot, needs)) && (!tap || ROBOTS[robot].features > 0) && (window || !only);
});

/** What Home Assistant would hand to the card. Entity ids are odd on purpose: only the translation keys may matter. */
export function home(robot: RobotName, s: Sample, callService: Hass['callService'] = () => Promise.resolve()): Hass {
  const dock = has(robot, 'dock');
  const hass: Hass = {
    states: { 'light.lamp': { state: 'on', attributes: {} } },
    entities: { 'light.lamp': { entity_id: 'light.lamp', platform: 'other' } },
    devices: {
      [robot]: { id: robot, identifiers: [['roborock', `${robot}-id`]], created_at: Date.now() / 1000 - 5 * 7 * 86400 },
      ...(dock && { station: { id: 'station', identifiers: [['roborock', `${robot}-id_dock`]] } }),
      neighbour: { id: 'neighbour', identifiers: [['roborock', 'neighbour-id']] },
    },
    areas: AREAS,
    formatEntityState: (e) => ({ clean_carousel_exception: 'Cleaning carousel error', clear_brush_exception: 'Check that the water filter has been correctly installed' })[e.state]
      ?? (e.state.charAt(0).toUpperCase() + e.state.slice(1)).replace(/_/g, ' '),
    callService,
  };
  const offline = s.vacuum === 'unavailable';
  const add = (id: string, state: unknown, key?: string, device: string = robot, attributes = {}, platform = 'roborock') => {
    if (key && s.missing.includes(key)) return;
    hass.entities[id] = { entity_id: id, device_id: device, platform, translation_key: key };
    hass.states[id] = { state: offline ? 'unavailable' : s.unknown.includes(key ?? 'battery') ? 'unknown' : String(state), attributes };
  };
  /** Rover counts in hours, Scout in seconds. */
  const time = (id: string, h: number, key: string, device?: string) =>
    dock ? add(id, h, key, device, { unit_of_measurement: 'h' }) : add(id, h * 3600, key, device, { unit_of_measurement: 's' });

  const sensors = has(robot, 'sensors');
  add(`vacuum.${robot}`, s.vacuum, 'roborock', robot, {
    friendly_name: `${robot} from the shop`, supported_features: ROBOTS[robot].features,
    ...(sensors && { fan_speed: s.suction, fan_speed_list: dock ? ['quiet', 'balanced', 'turbo', 'max', 'max_plus', 'off', 'smart_mode', 'custom'] : ['quiet', 'balanced', 'turbo', 'max', 'gentle'] }),
  });
  if (sensors) {
    add('sensor.a1', s.status, 'status');
    add('sensor.a2', s.error, 'vacuum_error');
    add('binary_sensor.a3', s.cleaning ? 'on' : 'off', 'in_cleaning');
    add('sensor.a4', has(robot, 'percent') ? s.room : 'unknown', 'current_room');
    time('sensor.a5', (s.minutes + 0.2) / 60, 'cleaning_time');
    add('sensor.a6', s.area - 0.2, 'cleaning_area');
    add('sensor.a7', s.battery, undefined, robot, { device_class: 'battery' });
    add('sensor.a8', daysAgo(s.cleanedDays, 0.02), 'last_clean_end');
    add('select.a9', s.mode, 'cleaning_mode', robot, { options: dock ? ['vacuum', 'vac_and_mop', 'mop'] : ['vacuum', 'vac_and_mop'] });
    time('sensor.b1', s.sensors * 0.3, 'sensor_time_left');
    time('sensor.b2', s.sideBrush * 2, 'side_brush_time_left');
    time('sensor.b3', s.filter * 1.5, 'filter_time_left');
    time('sensor.b4', s.mainBrush * 3, 'main_brush_time_left');
    RESETS.filter((key) => dock || key !== 'reset_dock_strainer_consumable').forEach((key, i) => add(`button.r${i}`, 'unknown', key));
    add('select.b5', s.water, 'mop_intensity', robot, { options: dock ? ['off', 'slight', 'low', 'gentle', 'medium', 'moderate', 'high', 'extreme'] : ['off', 'low', 'medium', 'high'] });
    add('binary_sensor.b6', s.mopOn ? 'on' : 'off', 'mop_attached');
    add('number.b7', `${s.volume}.0`, 'volume');
    add('switch.b8', s.dnd, 'dnd_switch');
    add('time.b9', '22:00:00', 'dnd_start_time');
    add('time.b0', '08:00:00', 'dnd_end_time');
    add('switch.e1', s.lock, 'child_lock', dock ? 'station' : robot);
    add('sensor.e2', 24, 'total_cleaning_count');
    add('sensor.e3', 1480.5, 'total_cleaning_area');
    time('sensor.e4', 26.4, 'total_cleaning_time');
  }
  if (has(robot, 'percent')) add('sensor.c1', s.progress, 'clean_percent');
  if (dock) {
    add('sensor.c2', s.dockError, 'dock_error', 'station');
    time('sensor.c3', 115 + s.tray * 0.35, 'strainer_time_left', 'station');
    add('button.c4', 'unknown', 'resolve_dock_error', 'station');
    add('switch.c5', s.job === 'mop_washing' ? 'on' : 'off', 'mop_washing', 'station');
    add('switch.c6', s.job === 'mop_drying' ? 'on' : 'off', 'mop_drying', 'station');
    add('switch.c7', s.job === 'dust_emptying' ? 'on' : 'off', 'dust_emptying', 'station');
    time('sensor.c8', s.drying, 'mop_drying_remaining_time', 'station');
    add('select.c9', s.empty, 'dust_collection_mode', robot, { options: ['unknown', 'smart', 'light', 'balanced', 'max'] });
    add('select.c0', s.route, 'mop_mode', robot, { options: ['standard', 'deep_plus', 'fast', 'smart_mode', 'custom'] });
    hass.states['input_button.tank'] = { state: daysAgo(s.tankDays, 0.01), attributes: {} };
  }
  // Things that must not be mistaken for the robot's own.
  add('sensor.d1', 1, 'main_brush_time_left', 'neighbour', { unit_of_measurement: 'h' });
  add('sensor.d2', 3, undefined, robot, { device_class: 'battery' }, 'battery_notes');
  return hass;
}

/** The answer to `roborock.get_maps`. `more`: rooms that aren't on the map. */
export const maps = (robot: RobotName, more = false) => ({ response: { [`vacuum.${robot}`]: { maps: has(robot, 'rooms') ? [{ flag: 0, name: 'Home', rooms: { ...LIST, ...(more && { 8: 'Balcony', 9: 'Garage' }) } }] : [] } } });
