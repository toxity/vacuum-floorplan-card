// An invented robot that takes the card's commands. It answers as the page is told: after a while, at once or never.
import type { Hass } from '../src/robot';
import { home, maps, type RobotName, type Sample } from './samples';

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export class DemoRobot {
  constructor(
    readonly name: RobotName,
    public s: Sample,
    /** In milliseconds. `Infinity`: never. */
    readonly delay: number,
    /** Gets every change, as Home Assistant hands it to its cards. */
    private readonly report: (hass: Hass) => void,
    private readonly log: (text: string) => void,
    private readonly lists: { late?: boolean; more?: boolean } = {},
  ) {}

  hass = () => home(this.name, this.s, this.call);

  private change(over: Partial<Sample>) {
    this.s = { ...this.s, ...over };
    this.report(this.hass());
  }

  private call: Hass['callService'] = async (domain, service, data) => {
    this.log(`${domain}.${service} ${JSON.stringify(data)}`);
    if (service === 'get_maps') {
      await wait(this.lists.late ? 1e9 : 60);
      return maps(this.name, this.lists.more);
    }
    await (this.delay === Infinity ? new Promise(() => {}) : wait(this.delay));
    this.obey(service, data);
    return undefined;
  };

  private obey(service: string, data: { entity_id: string; [key: string]: unknown }) {
    const { s } = this, begun = { cleaning: true, vacuum: 'cleaning', dockError: 'ok', error: 'none', job: '' as const };
    const fresh = s.cleaning ? {} : { progress: 1, minutes: 1, area: 1 };
    const key = this.hass().entities[data.entity_id]?.translation_key ?? '';
    const jobs = { mop_washing: 'washing_the_mop', mop_drying: 'charging', dust_emptying: 'emptying_the_bin' } as const;
    if (service === 'start') this.change(s.vacuum === 'paused' && !s.cleaning ? { vacuum: 'returning', status: 'returning_home' } : { ...fresh, ...begun, status: s.cleaning ? s.status.replace('paused', 'cleaning') : 'cleaning' });
    if (service === 'send_command' && data.command !== 'app_set_clean_sequence_type') this.change({ ...fresh, ...begun, status: 'segment_cleaning' });
    if (service === 'clean_spot') this.change({ ...fresh, ...begun, status: 'spot_cleaning' });
    if (service === 'pause') this.change({ vacuum: 'paused', status: 'paused' });
    if (service === 'stop') this.change({ vacuum: 'idle', status: 'idle', cleaning: false, progress: 0, cleanedDays: 0 });
    if (service === 'return_to_base') {
      if (s.vacuum === 'docked' && !s.cleaning) return;
      this.change({ vacuum: 'returning', status: 'returning_home', cleaning: false, progress: 0, cleanedDays: 0 });
      setTimeout(() => this.s.vacuum === 'returning' && this.change({ vacuum: 'docked', status: 'charging' }), Math.max(this.delay * 2, 100));
    }
    if (service === 'set_fan_speed') {
      const fan = data.fan_speed as string, preset = ['smart_mode', 'custom'].includes(fan);
      this.change({ suction: fan, ...(preset ? { mode: 'unknown', route: fan } : fan === 'max_plus' && { mode: 'vacuum', water: 'off' }) });
    }
    if (service === 'select_option') {
      const option = data.option as string;
      if (key === 'mop_intensity') this.change({ water: option, mode: option === 'off' ? 'vacuum' : s.suction === 'off' ? 'mop' : 'vac_and_mop', ...(s.suction === 'max_plus' && { suction: 'balanced' }) });
      if (key === 'cleaning_mode') this.change({ mode: option, suction: option === 'mop' ? 'off' : 'balanced', water: option === 'vacuum' ? 'off' : 'medium', route: 'standard' });
      if (key === 'mop_mode') this.change({ route: option });
      if (key === 'dust_collection_mode') this.change({ empty: option });
    }
    if (service === 'set_value') this.change({ volume: Number(data.value) });
    if (service === 'turn_on' || service === 'turn_off') {
      const on = service === 'turn_on';
      if (key === 'dnd_switch') this.change({ dnd: on ? 'on' : 'off' });
      if (key === 'child_lock') this.change({ lock: on ? 'on' : 'off' });
      if (key in jobs) this.change({ job: on ? key as keyof typeof jobs : '', drying: on && key === 'mop_drying' ? 3 : 0, status: on ? jobs[key as keyof typeof jobs] : 'charging' });
    }
    if (service === 'press') {
      const part = { reset_sensor_consumable: 'sensors', reset_dock_strainer_consumable: 'tray', reset_side_brush_consumable: 'sideBrush', reset_air_filter_consumable: 'filter', reset_main_brush_consumable: 'mainBrush' }[key];
      this.change(part ? { [part]: 100 } : key === 'resolve_dock_error' ? { dockError: 'ok' } : { tankDays: 0, cleanedDays: s.cleanedDays });
    }
  }
}
