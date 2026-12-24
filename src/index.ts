import { VacuumFloorplanCard } from './card';

customElements.define('vacuum-floorplan-card', VacuumFloorplanCard);
// 'vacuum-floorplan-window', the big window with all options, comes later.

// Lists the card in Home Assistant's "Add card" dialog.
const cards = ((window as unknown as { customCards?: object[] }).customCards ??= []);
cards.push({ type: 'vacuum-floorplan-card', name: 'Vacuum Floorplan Card', description: 'A robot vacuum on a strip of floor' });
