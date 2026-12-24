// An invented home with invented robots: every sample the demo page and the tests use.
// To see something new, add an entry to ROBOTS or STATES.
import type { Config, Hass } from '../src/robot';

export interface Sample {
  vacuum: string; status: string; cleaning: boolean; progress: number; room: string; minutes: number; area: number; battery: number;
  error: string; dockError: string; mode: string;
  /** Days since the last clean and the last tank wash. `null`: never. */
  cleanedDays: number | null; tankDays: number | null;
  /** Percent of life left. */
  sensors: number; tray: number; sideBrush: number; filter: number; mainBrush: number;
}
type Has = 'buttons' | 'sensors' | 'percent' | 'dock';

/** The invented robots. `has`: what Home Assistant offers for each. */
export const ROBOTS = {
  rover: { name: 'Rover: everything', has: ['buttons', 'sensors', 'percent', 'dock'], config: { entity: 'vacuum.rover', name: 'Rover', tank_washed: 'input_button.tank' } },
  scout: { name: 'Scout: no percentage, no dock', has: ['buttons', 'sensors'], config: { entity: 'vacuum.scout', name: 'Scout' } },
  basic: { name: 'Basic: only its state', has: [], config: { entity: 'vacuum.basic' } },
} satisfies Record<string, { name: string; has: Has[]; config: Omit<Config, 'type'> }>;
export type RobotName = keyof typeof ROBOTS;
export const config = (robot: RobotName): Config => ({ type: 'custom:vacuum-floorplan-card', ...ROBOTS[robot].config });

const rest: Sample = {
  vacuum: 'docked', status: 'charging', cleaning: false, progress: 0, room: 'Kitchen', minutes: 68, area: 71, battery: 100,
  error: 'none', dockError: 'ok', mode: 'vac_and_mop', cleanedDays: 0, tankDays: 5,
  sensors: 60, tray: 31, sideBrush: 94, filter: 97, mainBrush: 98,
};
const run: Partial<Sample> = { vacuum: 'cleaning', status: 'cleaning', cleaning: true, progress: 62, minutes: 57, area: 54, battery: 71, cleanedDays: 2 };
const long: Partial<Sample> = { ...run, minutes: 128, area: 112, battery: 100 };
export const sample = (over: Partial<Sample> = {}): Sample => ({ ...rest, ...over });

interface State {
  name: string;
  s: Sample;
  /** What a robot must have to be in this state. */
  needs?: Has;
  /** The button to press once it's drawn. */
  tap?: 'start' | 'pause' | 'dock';
  /** Home Assistant refuses the command. */
  fail?: boolean;
}
export const STATES: Record<string, State> = {
  docked: { name: 'Docked, nothing to do', s: sample() },
  starting: { name: 'Start just tapped', s: sample(), tap: 'start' },
  cleaning: { name: 'Cleaning', s: sample(run) },
  paused: { name: 'Paused', s: sample({ ...run, vacuum: 'paused', status: 'paused' }) },
  washing: { name: 'Washing the mop', needs: 'dock', s: sample({ ...run, vacuum: 'docked', status: 'washing_the_mop' }) },
  vacuumonly: { name: 'Vacuum only picked', needs: 'sensors', s: sample({ mode: 'vacuum' }) },
  tank: { name: 'Tank wash due', needs: 'dock', s: sample({ tankDays: 8, cleanedDays: 1 }) },
  part: { name: 'Part due', needs: 'sensors', s: sample({ sideBrush: 6, cleanedDays: 1 }) },
  problem: { name: 'Problem', needs: 'dock', s: sample({ dockError: 'water_empty', cleanedDays: 1 }) },
  idle: { name: 'Stopped somewhere', s: sample({ vacuum: 'idle', status: 'idle' }) },
  unavailable: { name: 'Unavailable', s: sample({ vacuum: 'unavailable' }) },

  pausing: { name: 'Pause just tapped', s: sample(run), tap: 'pause' },
  resuming: { name: 'Resume just tapped', s: sample({ ...run, vacuum: 'paused', status: 'paused' }), tap: 'start' },
  sending: { name: 'Dock just tapped', s: sample({ ...long, progress: 100 }), tap: 'dock' },
  noanswer: { name: 'No answer to a tap', s: sample(), tap: 'start', fail: true },
  startonly: { name: 'Start tapped, vacuum only', needs: 'sensors', s: sample({ mode: 'vacuum' }), tap: 'start' },
  startbad: { name: 'Start tapped with a problem', needs: 'dock', s: sample({ dockError: 'water_empty', cleanedDays: 1 }), tap: 'start' },
  begin: { name: 'Just started, longest room', needs: 'sensors', s: sample({ ...run, progress: 3, room: 'Guest bathroom', minutes: 2, area: 1, battery: 100 }) },
  end: { name: 'Almost done, 100%', needs: 'percent', s: sample({ ...long, progress: 100, room: 'Hallway' }) },
  pausedbed: { name: 'Paused in the longest room', needs: 'sensors', s: sample({ ...long, progress: 62, vacuum: 'paused', status: 'paused', room: 'Guest bathroom' }) },
  going: { name: 'On the way to wash the mop', needs: 'dock', s: sample({ ...long, progress: 62, vacuum: 'returning', status: 'going_to_wash_the_mop' }) },
  home: { name: 'Going home after a clean', s: sample({ ...run, progress: 96, vacuum: 'returning', status: 'returning_home' }) },
  homezero: { name: 'Going home, percentage already back at 0', needs: 'percent', s: sample({ ...run, progress: 0, cleaning: false, vacuum: 'returning', status: 'returning_home', cleanedDays: 0 }) },
  charging: { name: 'Charging in the middle of a clean', needs: 'sensors', s: sample({ ...run, vacuum: 'docked', status: 'charging', battery: 18 }) },
  emptying: { name: 'Emptying the bin after a clean', needs: 'dock', s: sample({ status: 'emptying_the_bin' }) },
  emptyingonly: { name: 'Emptying the bin, vacuum only', needs: 'dock', s: sample({ status: 'emptying_the_bin', mode: 'vacuum' }) },
  yesterday: { name: 'Cleaned yesterday', needs: 'sensors', s: sample({ cleanedDays: 1 }) },
  weekday: { name: 'Cleaned some days ago', needs: 'sensors', s: sample({ cleanedDays: 6, tankDays: 6 }) },
  old: { name: 'Not cleaned for 12 days', needs: 'sensors', s: sample({ cleanedDays: 12, tankDays: 11 }) },
  never: { name: 'Never cleaned', needs: 'sensors', s: sample({ cleanedDays: null, tankDays: null }) },
  nowash: { name: 'Tank wash never recorded', needs: 'dock', s: sample({ tankDays: null }) },
  tankvac: { name: 'Tank due, vacuum only', needs: 'dock', s: sample({ tankDays: 11, cleanedDays: 6, mode: 'vacuum' }) },
  longpart: { name: 'Longest part text', needs: 'dock', s: sample({ tray: 9, cleanedDays: 6 }) },
  dockrefill: { name: 'Dock problem, during a clean', needs: 'dock', s: sample({ ...run, vacuum: 'docked', status: 'charging', dockError: 'water_empty' }) },
  error: { name: 'Robot problem, during a clean', s: sample({ ...long, progress: 100, vacuum: 'error', status: 'error', error: 'main_brush_jammed' }) },
  longerror: { name: 'Long error', needs: 'sensors', s: sample({ error: 'clean_carousel_exception', cleanedDays: 6 }) },
  longesterror: { name: 'Longest error', needs: 'sensors', s: sample({ error: 'clear_brush_exception', cleanedDays: 6 }) },
};

const DAY = 864e5;
const daysAgo = (days: number | null, hour: number) => (days === null ? 'unknown' : new Date(new Date().setHours(0, 0, 0, 0) - days * DAY + hour * 36e5).toISOString());

export const statesOf = (robot: RobotName) => {
  const has: Has[] = ROBOTS[robot].has;
  return Object.keys(STATES).filter((id) => (!STATES[id].needs || has.includes(STATES[id].needs)) && (!STATES[id].tap || has.includes('buttons')));
};

/** What Home Assistant would hand to the card. Entity ids are odd on purpose: only the translation keys may matter. */
export function home(robot: RobotName, s: Sample, callService: Hass['callService'] = () => Promise.resolve()): Hass {
  const has = (what: Has) => (ROBOTS[robot].has as Has[]).includes(what);
  const hass: Hass = {
    states: { 'light.lamp': { state: 'on', attributes: {} } },
    entities: { 'light.lamp': { entity_id: 'light.lamp', platform: 'other' } },
    devices: {
      [robot]: { id: robot, identifiers: [['roborock', `${robot}-id`]] },
      ...(has('dock') && { station: { id: 'station', identifiers: [['roborock', `${robot}-id_dock`]] } }),
      neighbour: { id: 'neighbour', identifiers: [['roborock', 'neighbour-id']] },
    },
    formatEntityState: (e) => ({ clean_carousel_exception: 'Cleaning carousel error', clear_brush_exception: 'Check that the water filter has been correctly installed' })[e.state]
      ?? (e.state.charAt(0).toUpperCase() + e.state.slice(1)).replace(/_/g, ' '),
    callService,
  };
  const offline = s.vacuum === 'unavailable';
  const add = (id: string, state: unknown, key?: string, device: string = robot, attributes = {}, platform = 'roborock') => {
    hass.entities[id] = { entity_id: id, device_id: device, platform, translation_key: key };
    hass.states[id] = { state: offline ? 'unavailable' : String(state), attributes };
  };
  /** Rover counts in hours, Scout in seconds. */
  const time = (id: string, h: number, key: string, device?: string) =>
    has('dock') ? add(id, h, key, device, { unit_of_measurement: 'h' }) : add(id, h * 3600, key, device, { unit_of_measurement: 's' });

  add(`vacuum.${robot}`, s.vacuum, 'roborock', robot, { friendly_name: `${robot} from the shop`, supported_features: has('buttons') ? 4 + 16 + 8192 : 0 });
  if (has('sensors')) {
    add('sensor.a1', s.status, 'status');
    add('sensor.a2', s.error, 'vacuum_error');
    add('binary_sensor.a3', s.cleaning ? 'on' : 'off', 'in_cleaning');
    add('sensor.a4', has('percent') ? s.room : 'unknown', 'current_room');
    time('sensor.a5', (s.minutes + 0.2) / 60, 'cleaning_time');
    add('sensor.a6', s.area - 0.2, 'cleaning_area');
    add('sensor.a7', s.battery, undefined, robot, { device_class: 'battery' });
    add('sensor.a8', daysAgo(s.cleanedDays, 0.02), 'last_clean_end');
    add('select.a9', s.mode, 'cleaning_mode');
    time('sensor.b1', s.sensors * 0.3, 'sensor_time_left');
    time('sensor.b2', s.sideBrush * 2, 'side_brush_time_left');
    time('sensor.b3', s.filter * 1.5, 'filter_time_left');
    time('sensor.b4', s.mainBrush * 3, 'main_brush_time_left');
  }
  if (has('percent')) add('sensor.c1', s.progress, 'clean_percent');
  if (has('dock')) {
    add('sensor.c2', s.dockError, 'dock_error', 'station');
    time('sensor.c3', 115 + s.tray * 0.35, 'strainer_time_left', 'station');
    hass.states['input_button.tank'] = { state: daysAgo(s.tankDays, 0.01), attributes: {} };
  }
  // Things that must not be mistaken for the robot's own.
  add('sensor.d1', 1, 'main_brush_time_left', 'neighbour', { unit_of_measurement: 'h' });
  add('sensor.d2', 3, undefined, robot, { device_class: 'battery' }, 'battery_notes');
  return hass;
}
