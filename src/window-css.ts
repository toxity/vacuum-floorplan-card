import { css } from 'lit';

/**
 * Sections: 1 frame and shared pieces · 2 now · 3 where: row and map · 4 how · 5 go · 6 dock · 7 care · 8 menu and robot settings ·
 * 9 map editor · 10 phone.
 * Colour on a button marks the one step the state asks for: start and resume green, a dock problem red. Amber is a Yes, and a
 * command that got no answer. White is a button that was just tapped, until the robot answers.
 * Type: 26 title · 18 numbers and the start button · 15 buttons and names · 13 sentences · 12 captions.
 */
export const styles = css`
  /* ---------- 1. Frame and shared pieces ---------- */

  :host {
    --side: 24px; --card: #1c1c1c; --line: rgba(225, 225, 225, .12); --text: #e1e1e1; --dim: #9e9e9e; --amber: #ffc107;
    --raised: #2a2a2a; /* buttons that do something */
    --sunken: #141414; /* the track behind a choice */
    --chosen: #4a4a4a;
    --soft: #b9b9b9; /* options that aren't chosen */
    --off: #8a8a8a; /* can't be used now; the reason next to it is a little lighter */
    --go: #66bb6a;
    --over: rgba(225, 225, 225, .08); --press: rgba(225, 225, 225, .18);
  }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  svg { display: block; flex: none; fill: currentColor; }
  button { margin: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }

  dialog {
    position: fixed; inset: 0; width: min(1216px, 100vw - 48px); max-width: none; height: fit-content; max-height: none; margin: auto; padding: 0;
    border: 1px solid var(--line); border-radius: 24px; overflow: hidden; outline: none; background: var(--card); color: var(--text);
    font: 400 15px/1.4 var(--ha-font-family-body, Roboto, sans-serif); -webkit-font-smoothing: antialiased; user-select: none; -webkit-user-select: none;
  }
  dialog.narrow { width: min(840px, 100vw - 48px); } /* one column, and no tank tile that would need more */
  dialog::backdrop { background: rgba(0, 0, 0, .6); }
  .body { position: relative; max-height: calc(100vh - 50px); max-height: calc(100dvh - 50px); overflow: auto; overscroll-behavior: contain; scrollbar-width: none; }
  .close { position: absolute; right: 12px; top: 12px; z-index: 2; width: 44px; height: 44px; border-radius: 22px; display: grid; place-items: center; }
  .phone-bar { display: none; }

  .win {
    position: relative; display: grid; column-gap: 24px;
    grid-template: "now now" 92px "where how" 1fr "where go" auto "where dock" auto "care care" auto / 502px 1fr;
  }
  .no-zone { grid-template: "now" 92px "how" auto "go" auto "dock" auto "care" auto / 1fr; }
  button:disabled { color: var(--off); cursor: default; }
  button:disabled small { color: var(--dim); }
  button.sent, button.sent:disabled, button.sent small { background: #e1e1e1; color: #1c1c1c; }
  .yes, button.amber { background: #ffb300; color: #2b2000; }
  .red { background: #d9433b; color: #fff; }
  .yes { animation: wake 1s step-end; }
  @keyframes wake { from { opacity: .35; } to { opacity: 1; } }

  /* A question takes the place of what was tapped, at the same size: a tile in Care, or the buttons next to the start button. */
  .question { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 6px; padding: 7px 7px 0; }
  .question small { grid-column: 1 / -1; font-size: 12px; line-height: 14px; font-weight: 500; text-align: center; color: var(--text); white-space: nowrap; }
  .question button { height: 44px; border-radius: 9px; background: var(--raised); font-weight: 500; }
  .question .yes { background: #ffb300; }

  :focus-visible { outline: 2px solid #8ab4f8; outline-offset: 2px; }

  /* One row: its name on the left, its control on the right. */
  .row { display: grid; grid-template-columns: 96px 1fr; align-items: center; }
  .row-name { display: flex; align-items: center; gap: 10px; color: var(--dim); font-weight: 500; }
  .unused .row-name, .offline :is(.how, .dock) .row-name, .offline .tools { color: var(--off); }

  /* A choice: one track, the chosen option is a lighter pill. */
  .choice { display: flex; height: 56px; border-radius: 14px; background: var(--sunken); }
  .choice button { flex: 1 1 0; min-width: 0; border: 4px solid transparent; border-radius: 14px; background-clip: padding-box; color: var(--soft); font-weight: 500; white-space: nowrap; }
  .choice button.on { background-color: var(--chosen); color: #fff; }
  .choice button small { display: block; margin-top: -1px; font-size: 12px; line-height: 13px; font-weight: 400; }
  .choice .more { flex: 0 0 76px; display: grid; place-items: center; } /* as wide as the mode row's ⋯, so that both stand on one line */
  .choice .more.on { font-size: 12px; }
  .choice .more.on svg { display: none; }
  .choice button:disabled { color: var(--off); }
  .not-used { display: flex; flex-direction: column; justify-content: center; height: 56px; padding: 0 16px; border: 1px dashed var(--line); border-radius: 14px; color: var(--dim); }

  /* Nothing lights up and there's no hand where a tap does nothing: what is chosen already, like what can't be used. */
  :is(.choice, .modes, .tools) button.on:not(.more) { --over: transparent; --press: transparent; cursor: default; }
  /* Chosen, but locked: what a running clean was started with. */
  :is(.tools, .modes) button.on:disabled { background-color: #333; border-color: #5c5c5c; color: #d0d0d0; }
  .choice button.on:disabled { border-color: transparent; }
  @media (hover: hover) {
    button:not(:disabled):hover { background-image: linear-gradient(var(--over), var(--over)); }
    .room:not(.fixed):hover .floor { stroke: rgba(225, 225, 225, .5); }
  }
  button[aria-expanded=true] { background-image: linear-gradient(var(--over), var(--over)); }
  button:not(:disabled):active { background-image: linear-gradient(var(--press), var(--press)); }

  /* ---------- 2. Now: one calm tint for the whole band, and the progress as a line along its lower edge ---------- */

  .now { grid-area: now; position: relative; display: flex; align-items: center; gap: 18px; padding: 0 76px 0 var(--side); border-bottom: 1px solid var(--line); }
  .now.run { --line-color: var(--go); background: rgba(102, 187, 106, .17); }
  .now.still { --line-color: rgba(102, 187, 106, .5); background: rgba(102, 187, 106, .08); }
  .now.bad { --line-color: #d9433b; background: rgba(239, 83, 80, .22); }
  .run:not(.flat)::before, .run:not(.flat)::after { content: ''; position: absolute; left: 0; bottom: 0; width: 100%; height: 6px; background: rgba(225, 225, 225, .08); }
  .run:not(.flat)::after { width: var(--progress); background: var(--line-color); } /* flat: the robot doesn't say how much is done */
  .now-icon { flex: none; width: 48px; height: 48px; }
  .badge { display: grid; place-items: center; width: 100%; height: 100%; border-radius: 14px; background: #ffb300; color: #2b2000; }
  .bad .badge { background: #d9433b; color: #fff; }
  .now-words { flex: 1; min-width: 0; }
  .now-title { font-size: 26px; line-height: 32px; font-weight: 500; }
  .due .now-title { color: var(--amber); }
  .now-second { font-size: 15px; line-height: 20px; color: #c4c4c4; }

  /* The robot from above, as in the small widget. The ring around its eye says how it is. */
  .robot { width: 100%; height: 100%; }
  .robot .body { fill: #dedede; }
  .bumper { fill: none; stroke: #9a9a9a; stroke-width: 1.6; }
  .led { fill: var(--led); }
  .eye { fill: #2a2a2a; }
  .offline .robot .body { fill: none; stroke: #9e9e9e; stroke-width: 1.4; stroke-dasharray: 4 3; }
  .offline :is(.bumper, .led, .eye) { display: none; }

  .to-care { display: none; } /* only on a phone, see 10 */
  .act { flex: none; height: 48px; padding: 0 20px; border-radius: 14px; font-weight: 500; }

  /* Four numbers, caption over value. */
  .facts { display: flex; }
  .fact { min-width: 96px; padding: 0 16px; border-left: 1px solid var(--line); }
  .fact span { display: block; font-size: 12px; line-height: 16px; color: #b4b4b4; }
  .fact b { display: block; margin-top: 2px; font-size: 18px; line-height: 24px; font-weight: 400; color: #d0d0d0; white-space: nowrap; }
  .narrow .fact { min-width: 80px; padding: 0 12px; }
  :is(.run, .bad) :is(.now-second, .fact span) { color: #dcdcdc; }
  :is(.run, .bad) .fact b { color: var(--text); }
  .now .low b { color: #ff6f60; }

  /* ---------- 3. Where: the whole home and the passes in a row of their own, under it the map's zone ----------
     The zone has the same size and place whatever the map; it only draws the map from the settings, as large as it fits.
     Flooded = picked, or being cleaned now. Outlined = picked, during the clean. Grey = left out. Dashed = not known.
     Every place and size in the map comes from map.ts. */

  .where { grid-area: where; margin: 24px 0 24px var(--side); min-height: 458px; display: flex; flex-direction: column; gap: 12px; }

  .tools, .tools > div { display: flex; align-items: center; gap: 10px; }
  .tools { justify-content: space-between; min-height: 48px; color: var(--dim); font-weight: 500; }
  .whole { display: flex; align-items: center; gap: 8px; height: 48px; padding: 0 14px 0 10px; border: 2px solid transparent; border-radius: 14px; background: var(--raised); font-weight: 500; white-space: nowrap; }
  .whole.on { border-color: #8c8c8c; background: var(--chosen); color: #fff; }
  .tools .passes { height: 48px; }
  .passes button { flex: 0 0 48px; }
  .tools .passes-off { width: 144px; height: 48px; padding: 0; align-items: center; font-size: 13px; font-weight: 400; } /* in the place of the track */

  .zone { flex: 1; display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: 20px; background: var(--sunken); }
  .board { flex: 1; position: relative; margin: 14px 14px 0; } /* the map's own place; nothing else is drawn here */
  .hint { margin: 0; padding: 14px 14px 12px; min-height: 44px; color: var(--dim); font-size: 13px; line-height: 18px; text-align: center; } /* no map can cover it */
  .no-map { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 24px; color: var(--dim); text-align: center; }
  .no-map svg { margin-bottom: 8px; }
  .no-map b { color: var(--text); font-size: 18px; font-weight: 500; line-height: 24px; }
  .no-map button { height: 48px; margin-top: 16px; padding: 0 20px; border-radius: 14px; background: var(--raised); color: var(--text); font-weight: 500; }

  .drawing, .map, .name, .tab, .marker { position: absolute; }
  .map { left: 0; top: 0; }

  .room { cursor: pointer; outline: none; }
  .floor { fill: color-mix(in srgb, var(--color) var(--tint), #1c1c1c); stroke: rgba(225, 225, 225, .16); stroke-width: 1; }
  .reach { fill: transparent; }
  .room.flood .floor { fill: var(--color); stroke: var(--color); }
  .room.picked .floor { stroke: var(--color); stroke-width: 2; }
  .room.out .floor { fill: #202020; }
  .room.unknown .floor { fill: none; stroke: rgba(225, 225, 225, .3); stroke-dasharray: 4 4; }
  .room.fixed { cursor: default; }
  .room:focus-visible .floor { stroke: #8ab4f8; stroke-width: 3; }

  /* Names and icons lie over the drawing. A name stands in the room's best rectangle, the tab in a lower corner. */
  .label { display: contents; color: var(--text); }
  .label.out { color: #8a8a8a; }
  .label.unknown { color: var(--soft); }
  .label.flood { color: var(--ink); }
  .name { padding: 10px; pointer-events: none; font-size: 15px; line-height: 18px; font-weight: 500; }
  .tab { --mdc-icon-size: 24px; border-radius: 15px 0 13px; display: grid; place-items: center; pointer-events: none; background: var(--color); color: var(--ink); }
  .tab.left { border-radius: 0 15px 0 13px; }
  .label.flood .tab { background: rgba(0, 0, 0, .16); }
  .label:is(.out, .unknown) .tab { background: #333; color: #8a8a8a; }
  .snug .tab { --mdc-icon-size: 20px; }
  .label.bare .tab { background: none; }
  .label.bare:not(.flood, .out, .unknown) .tab { color: var(--text); }

  .marker { border-radius: 50%; display: grid; place-items: center; pointer-events: none; transform: translate(-50%, -50%); }
  .marker.parking { border-radius: 8px; background: #3a3a3a; color: var(--soft); }
  .parking svg { width: 70%; height: 70%; }
  .offline .parking { background: #2a2a2a; color: var(--off); }
  .marker.vacuum { box-shadow: 0 0 0 3px #1c1c1c; background: #1c1c1c; }

  /* ---------- 4. How: mode, suction, water, route. A preset (Smart, Per room) takes the place of the three rows. ---------- */

  .how { grid-area: how; margin: 24px var(--side) 0 0; display: grid; gap: 10px; } /* few rows grow to the height of the map's zone */
  .how .row > * { height: 100%; min-height: 56px; max-height: 72px; }
  .no-zone :is(.how, .go, .dock) { margin-left: var(--side); }
  .modes { display: flex; gap: 10px; min-height: 76px; margin-bottom: 10px; }
  .modes button { flex: 1 1 0; display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 76px; max-height: 100px; border: 2px solid transparent; border-radius: 16px; background: var(--raised); color: var(--soft); font-weight: 500; text-align: left; }
  .modes button.on { border-color: #8c8c8c; background: var(--chosen); color: #fff; }
  .modes button:disabled { color: var(--off); }
  .modes button small { display: block; font-size: 12px; line-height: 16px; font-weight: 400; }
  .modes .more { flex: 0 0 76px; flex-direction: column; gap: 0; } /* as wide as Find under it, so that the modes never move */
  .how .preset > * { max-height: none; }
  .preset { align-items: stretch; }
  .row-names { display: grid; gap: 10px; }
  .row-names > * { min-height: 56px; }
  .preset .not-used { height: 100%; min-height: 114px; gap: 4px; padding: 0 24px; line-height: 20px; }
  .preset b { color: var(--text); font-weight: 500; }

  /* ---------- 5. Go: the main button says what it will do ---------- */

  .go { grid-area: go; margin: 24px var(--side) 0 0; display: flex; gap: 10px; min-height: 76px; }
  .no-dock .go { margin-bottom: 24px; }
  .go button { height: 76px; border-radius: 16px; background: var(--raised); }
  .go .main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 14px; padding: 0 20px; text-align: left; }
  .main > span { max-height: 62px; overflow: hidden; } /* three lines */
  .main b { display: block; font-size: 18px; line-height: 22px; font-weight: 500; }
  .main small { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; margin-top: 2px; font-size: 13px; line-height: 17px; }
  .go .start { background-color: var(--go); color: #0f1c10; }
  .go .sent { background: #e1e1e1; }
  .go .amber { background: #ffb300; }
  .go .question { flex: 0 0 calc(var(--n) * 86px - 10px); height: 76px; border: 1px solid var(--line); border-radius: 16px; } /* as wide as the n buttons it covers */
  .go .question button { height: 44px; border-radius: 9px; }
  .go .question .yes { background: #ffb300; }
  .go .side { flex: 0 0 76px; padding: 0 4px; display: grid; justify-items: center; align-content: center; gap: 6px; font-size: 12px; line-height: 14px; font-weight: 500; }
  .side i { font-style: normal; }

  /* ---------- 6. Dock ---------- */

  .dock { grid-area: dock; margin: 18px var(--side) 24px 0; }
  .dock-buttons { display: flex; gap: 10px; min-height: 56px; }
  .dock-buttons button { flex: 1 1 0; display: flex; align-items: center; justify-content: center; gap: 8px; height: 56px; border-radius: 14px; background: var(--raised); font-weight: 500; white-space: nowrap; }
  .dock-buttons .job, .dock-buttons .job:disabled { background: #25372a; color: #a9d6ac; } /* it runs. Not a setting, so not the look of one */
  .dock-buttons .sent { background: #e1e1e1; }
  .dock-buttons .amber { background: #ffb300; }
  .dock-buttons small { display: block; font-size: 12px; line-height: 14px; font-weight: 400; text-align: left; }

  /* ---------- 7. Care ---------- */

  .care { grid-area: care; padding: 4px var(--side) 21px; border-top: 1px solid var(--line); background: #161616; }
  .care-head { display: flex; align-items: center; gap: 16px; height: 48px; }
  .care-head p { flex: 1; display: flex; min-width: 0; margin: 0; color: var(--dim); font-size: 13px; white-space: nowrap; }
  .care-head p::before { content: ''; flex: 0 1 var(--at, 0px); } /* what Yes does stands over the asked tile, or ends before Robot settings */
  .care-head p.asking { color: var(--text); }
  /* Its highlight keeps clear of the tiles and ends where they end; a finger can still hit the whole 48 px of the row. */
  .settings { position: relative; display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 13px 0 10px; border-radius: 10px; color: var(--dim); font-weight: 500; }
  .settings::before { content: ''; position: absolute; inset: -8px 0; }
  .care-tiles { display: flex; gap: 12px; min-height: 76px; }
  .tile { flex: 1 1 0; min-width: 0; height: 76px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); }
  .tile.due { border-color: rgba(255, 193, 7, .45); background: linear-gradient(rgba(255, 179, 0, .14), rgba(255, 179, 0, .14)), var(--card); }
  .tile.plain { border-color: transparent; background: none; } /* a box is a button; this one only tells */
  .face { display: flex; flex-direction: column; justify-content: center; width: 100%; height: 100%; padding: 0 12px; border-radius: 11px; text-align: left; }
  .face > span { font-weight: 500; line-height: 18px; white-space: nowrap; }
  .face small { display: block; font-size: 12px; line-height: 16px; color: var(--dim); }
  .due .face small { color: var(--amber); }
  .bar { flex: none; height: 4px; margin: 6px 0; border-radius: 2px; background: #383838; }
  .bar.none { visibility: hidden; } /* nothing to count, but the text stays in line with the other tiles */
  .bar i { display: block; height: 4px; border-radius: 2px; background: #a5a5a5; }
  .due .bar i { background: var(--amber); }
  .offline .plain, .offline .plain small { color: var(--off); }

  /* A robot without any care: only the way to its settings. */
  .care.none { padding-bottom: 4px; background: none; }
  .none .care-tiles { display: none; }

  /* ---------- 8. Menu with the rare options, and the robot's settings in the same frame ---------- */

  .menu-catch { position: absolute; inset: 0; z-index: 2; }
  .menu { position: absolute; z-index: 3; width: 300px; padding: 6px; border: 1px solid var(--line); border-radius: 16px; background: #303030; outline: none; }
  .menu button { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 52px; padding: 6px 12px; border-radius: 11px; text-align: left; font-weight: 500; line-height: 18px; }
  .menu button small { margin-top: 2px; }
  .menu small { display: block; font-size: 12px; font-weight: 400; line-height: 16px; color: var(--soft); }
  .menu button.on { background: var(--chosen); }
  .item { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 52px; padding: 0 12px; font-weight: 500; }
  .menu .arrow svg { margin-right: -8px; } /* the arrow's tip ends where the switches end */
  .volume { display: flex; flex: none; align-items: center; }
  .menu .volume button { justify-content: center; width: 48px; min-height: 44px; padding: 0; background: var(--chosen); }
  .volume b { width: 56px; text-align: center; font-weight: 500; }
  .switch { flex: none; width: 44px; height: 24px; padding: 3px; border-radius: 12px; background: #1c1c1c; }
  .switch::before { content: ''; display: block; width: 18px; height: 18px; border-radius: 9px; background: var(--dim); }
  button:disabled .switch { opacity: .5; }
  [aria-checked=true] .switch { background: var(--go); }
  [aria-checked=true] .switch::before { margin-left: 20px; background: #fff; }
  .menu .choice { height: 48px; margin: 0 12px 6px; background: #1c1c1c; }
  .menu .choice button { display: block; min-height: 0; text-align: center; padding: 0; border-radius: 14px; font-size: 13px; }
  .menu hr { height: 1px; margin: 6px 12px; border: 0; background: var(--line); }

  /* ---------- 9. The map editor's page. It covers the window; only the close button stays. ---------- */

  .editor { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: var(--card); font-size: 15px; }
  .editor .back { display: flex; align-items: center; gap: 8px; height: 48px; margin: 22px var(--side); padding: 0 18px 0 14px; align-self: flex-start; border-radius: 14px; background: var(--raised); font-weight: 500; }
  .editor .no-map { padding-bottom: 92px; line-height: 20px; }

  /* ---------- 10. Phone, and every screen too narrow for two columns: one column, the go bar stays at the bottom ---------- */

  @media (max-width: 1119px) {
    :host { --side: 12px; }
    dialog, dialog.narrow { inset: 48px 0 0; width: 100%; max-width: 640px; height: auto; margin: 0 auto; border-width: 1px 0 0; border-radius: 24px 24px 0 0; font-size: 14px; }
    /* Its own line at the top, with ✕ in it: nothing scrolls under the button. */
    .phone-bar { display: flex; align-items: center; height: 48px; padding: 0 16px; border-bottom: 1px solid var(--line); color: var(--dim); font-size: 15px; font-weight: 500; }
    .body { height: calc(100% - 48px); max-height: none; }
    .close { right: 6px; top: 2px; }
    .editor .back { height: 44px; margin: 2px 6px; }

    .win { min-height: 100%; display: flex; flex-direction: column; }
    .now { flex-wrap: wrap; gap: 14px 12px; padding: 14px var(--side); }
    .now-icon { width: 44px; height: 44px; }
    .now-title { font-size: 20px; line-height: 24px; }
    .now-second { font-size: 14px; }
    .to-care { display: flex; align-items: center; gap: 2px; margin-right: -4px; color: var(--soft); font-weight: 500; }
    .to-care::before { content: ''; position: absolute; inset: 0; } /* the whole band is its button */
    .act { width: 100%; }
    .facts { width: 100%; }
    .fact, .narrow .fact { flex: 1 1 auto; min-width: 0; padding: 0 0 0 12px; }
    .fact:first-child, .narrow .fact:first-child { padding-left: 0; border: 0; }

    .where { min-height: 0; margin: 16px var(--side) 0; }
    .board { flex: none; height: 320px; margin: 12px 12px 0; }
    .hint { padding: 12px; }
    .name { padding: 8px; font-size: 13px; line-height: 16px; }
    .tab { --mdc-icon-size: 20px; }
    .whole { height: 44px; padding: 0 12px; }
    .whole svg { display: none; }
    .tools { min-height: 44px; }
    .tools .passes, .tools .passes-off { height: 44px; }
    .tools .passes-off { width: 132px; }
    .passes button { flex-basis: 44px; }

    .how, .dock, .no-zone :is(.how, .dock) { margin: 20px var(--side) 0; }
    .dock, .no-dock .how { margin-bottom: 20px; }
    .how { gap: 16px; }
    .how .row > * { height: auto; min-height: 0; max-height: none; }
    .modes { gap: 8px; margin: 0; }
    .modes button { min-width: 0; flex-direction: column; justify-content: flex-start; gap: 4px; height: 92px; padding: 10px 2px 0; font-size: 13px; line-height: 15px; text-align: center; }
    .modes.two button { height: 80px; } /* two modes: their names need one line */
    .modes button small { margin-top: 2px; font-size: 11px; line-height: 13px; }
    .modes .more { flex: 0 0 56px; justify-content: center; padding: 0 5px; font-size: 12px; }
    .row { grid-template-columns: 1fr; gap: 8px; }
    .row-names { display: flex; gap: 20px; }
    .how .row-names > * { min-height: 0; }
    .choice, .how .row .choice, .how .row .not-used { height: 52px; }
    .how .preset .not-used { height: 132px; padding: 0 16px; }
    .choice button { flex: 1 1 auto; min-width: 44px; font-size: 14px; }
    .choice button small { font-size: 11px; }
    .even .choice button { flex: 1 1 0; }
    .choice .more, .even .choice .more { flex: 0 0 56px; }
    .choice .more.on { font-size: 11px; }
    .care { flex: 1 0 auto; } /* a short window has no gap under its start button */
    .dock-buttons { gap: 8px; }
    .dock-buttons button { flex-direction: column; gap: 4px; height: 64px; min-width: 0; padding: 0 6px; font-size: 13px; line-height: 15px; white-space: normal; }

    .care-head { flex-wrap: wrap; gap: 0 16px; height: auto; margin-bottom: 8px; }
    .care-head .row-name { flex: 1; }
    .care-head p { order: 1; flex: 0 0 100%; min-height: 1.4em; } /* keeps its line while empty, so a question doesn't move the tiles */
    .care-tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .settings { height: 32px; }

    .no-zone .go { margin-left: 0; }
    .go, .no-dock .go { position: sticky; bottom: 0; z-index: 1; margin: 0; padding: 10px var(--side) 12px; border-top: 1px solid var(--line); background: var(--card); gap: 8px; }
    .go button { height: auto; min-height: 60px; }
    .go .main { gap: 6px; padding: 4px 8px; }
    .main svg { width: 24px; height: 24px; }
    .main > span { max-height: none; }
    .main b { font-size: 14px; line-height: 18px; }
    .main small { display: none; }
    .told small { display: block; font-size: 12px; line-height: 15px; }
    .go .side { flex-basis: 60px; gap: 4px; padding: 0 2px; }
    .side .wide, .dock-buttons small { display: none; }
    .go .question { flex-basis: calc(var(--n) * 68px - 8px); height: 60px; gap: 1px 6px; padding: 0; border: 0; }
    .go .question button { min-height: 0; }
    .none .care-head { height: 48px; margin-bottom: 0; justify-content: flex-end; }
    .none .care-head p { display: none; }
  }
`;
