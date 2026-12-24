import { VacuumFloorplanCard } from './card';
import { VacuumWindow } from './window';

customElements.define('vacuum-floorplan-card', VacuumFloorplanCard);
customElements.define('vacuum-floorplan-window', VacuumWindow); // the card opens it, it's no card of its own

// Lists the card in Home Assistant's "Add card" dialog.
const cards = ((window as unknown as { customCards?: object[] }).customCards ??= []);
cards.push({ type: 'vacuum-floorplan-card', name: 'Vacuum Floorplan Card', description: 'A robot vacuum on a strip of floor' });
