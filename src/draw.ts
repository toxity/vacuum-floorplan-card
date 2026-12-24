// Drawings that the small widget and the window share.
import { html, svg } from 'lit';
import { ICONS, type Icon } from './icons';

export const icon = (name: Icon, size = 24) => html`<svg viewBox="0 0 24 24" width=${size} height=${size} aria-hidden="true"><path d=${ICONS[name]} /></svg>`;

// The robot from above. Its front is on the right: the grey line is the bumper.
export const ROBOT = svg`<circle class="body" cx="17" cy="17" r="16" /><path class="bumper" d="M24.5 5.2A14 14 0 0 1 24.5 28.8" />
  <circle class="led" cx="15" cy="17" r="7" /><circle class="eye" cx="15" cy="17" r="4.6" />`;
