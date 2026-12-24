# Vacuum Floorplan Card

A small [Home Assistant](https://www.home-assistant.io/) dashboard card for robot vacuums. It shows the robot on a strip of floor: its dock on the left, the clean floor behind it, dust still ahead.

- **At rest** it says when the floor was last cleaned. The more dust on the strip, the longer ago that was.
- **While cleaning** it shows the percentage, room, minutes, area and battery. The robot stands at its percentage on the strip.
- **When something needs you** it says what to do: a problem in red, an overdue part or tank wash in amber.
- **Buttons:** Start / Pause / Resume, Dock, and ⋯.

⋯ opens **the big window**, with everything else:

- **Where:** a floor plan drawn from the card's settings. Tap rooms to clean only those, once, twice or three times.
- **How:** vacuum and mop, vacuum only or mop only, and suction, water and route. Every mode comes back with the settings it was left with.
- **The dock:** wash the mop, dry it, empty the bin.
- **Care:** what is left of each part, about when it's due, and a tap to start its counter again.
- **Robot settings:** voice volume, do not disturb, child lock, how strongly the bin is emptied, and the totals.

## Which robots

Made for two robots, both through Home Assistant's Roborock integration:

- Roborock Qrevo 2 Pro
- Roborock S6 MaxV

Other robots may work too, also from other integrations, but none are tested. The card never asks which model it is. It shows what Home Assistant offers for the robot and leaves out the rest: a robot that can't be paused has no Pause, one without a battery sensor has no battery line. In the extreme, a vacuum with nothing but its state still gets a finished card.

Reading both robots works in a real home. The commands (Start, picked rooms, passes, settings) have not been tried on a real robot yet.

## Installing

In HACS, open ⋮ → Custom repositories, add `toxity/vacuum-floorplan-card` with the type **Dashboard**, then download **Vacuum Floorplan Card** and reload the page.

## Settings

```yaml
type: custom:vacuum-floorplan-card
entity: vacuum.my_robot
name: Rover
tank_washed: input_button.tank_washed
floor: home
map:
  dock: [8, 60]
  rooms:
    - area: living_room
      segment: 2
      color: '#4f7f73'
      points: [[0, 0], [170, 0], [170, 90], [120, 90], [120, 160], [0, 160]]
    - name: Hallway
      segment: 4
      icon: mdi:door
      points: [[120, 90], [360, 90], [360, 135], [165, 135], [165, 160], [120, 160]]
```

| Setting | Required | What it is |
|---|---|---|
| `entity` | yes | The robot, a `vacuum` entity |
| `name` | no | Its name in "Rover is offline". By default the name it has in Home Assistant |
| `tank_washed` | no | An `input_button` that is pressed whenever the dirty water tank gets washed. The card then asks for a wash after 7 days, if the robot has cleaned since. Without it nothing is said about the tank. Make it yourself for now, as a helper of the type Button; a set-up in the window is planned |
| `floor` | no | What the robot cleans, for "Whole home" and "Vacuum the whole home". By default `home`. For example `basement` |
| `map` | no | The floor plan in the window, see below. Without it the window has no map |

The card finds the robot's other entities by itself, also when they were renamed. An entity that is disabled in Home Assistant counts as missing.

### The map

A map is written by hand for now. An editor in the window is planned; until then "Edit map" only says so.

| In `map` | Required | What it is |
|---|---|---|
| `rooms` | yes | One entry per room |
| `dock` | no | Where the dock stands, `[x, y]` |
| `size` | no | The size of the drawing the corners were measured on, as a note for later. The window fits the rooms by itself |

| In a room | Required | What it is |
|---|---|---|
| `points` | yes | Its corners as `[x, y]`, in order around the room, at least three. Any unit, y goes down. Neighbours share their wall: the window draws the gap |
| `area` or `name` | yes | A Home Assistant area gives the room its name and icon. `name` is for a room without one |
| `segment` | no | The robot's own number of the room. Without it the room is drawn but can't be picked |
| `icon`, `color` | no | By default the area's icon and grey. The colour as `#rrggbb` |

To find the numbers, run the action `roborock.get_maps` for the robot in Developer tools → Actions.

## Good to know

- **On a phone** (a screen under 600 px wide) Dock is shown only while it can be used. Otherwise ⋯ takes its place.
- **Without a percentage** the strip is one even green while cleaning, and the robot stands in its middle.
- **Parts** are due under 10 % of their life: sensors 30 h, side brush 200 h, filter 150 h, main brush 300 h, and the dock's cleaning tray after about 35 mop washes.
- **Home Assistant hears from the robot up to 30 s late.** The tapped button answers at once and waits. After a minute without news the card says "The robot didn't react", for a minute.
- **"Stopped"** means the robot stands idle outside its dock. Home Assistant says `idle` in the dock too, so the card goes by what it saw last. When it saw nothing, for example right after the page opened, it only says "Idle" and doesn't draw the robot.
- **Picked rooms, and two or three passes,** go out as Roborock's own command. They need the robot's list of rooms, which the window asks for once when it opens.
- **What a clean covers** is known only on the screen that started it. Home Assistant doesn't tell which rooms were picked, so every other screen shows only the current one.
- **Marking a part** as cleaned or replaced needs the robot's reset buttons. Home Assistant has them disabled at first: enable them on the robot's device page. Without them the parts only show what is left.
- **The window closes** with ✕, Escape, a tap beside it, and the phone's Back.
- **It is light:** nothing of the window exists until it's opened, and nothing is left when it closes. No animations. Card and window are drawn again only when one of the robot's entities changes. The only requests are the commands and the list of rooms.
- The texts are in English. The card is designed for a dark theme and is 116 px high.

## Development

```bash
npm install
npm start      # the demo page: http://127.0.0.1:8770
npm test       # types and tests
npm run build  # dist/vacuum-floorplan-card.js
```

**The demo page** shows the card and its window with invented robots and homes, on screens of a real size: a wall tablet and two phones. It reloads after every saved change. Pick what to show above and a state on the left; for the widget "All states" shows them side by side. The choice is in the page's address, so it stays and can be shared as a link. In a single state the robot reacts to taps: after 3 seconds, at once or never. What the card would send to Home Assistant is written below; nothing is sent.

**To add a state,** add an entry to `STATES` in `demo/samples.ts`:

```ts
lowbattery: { group: 'Cleaning', name: 'Cleaning, battery low', needs: 'sensors', s: sample({ ...run, battery: 12 }) },
```

`group` is its place in the list, one of `GROUPS`. `needs` hides it for robots that can't be in that state. `window` hides it for the small widget, where it looks like another one. `before` is the vacuum's state before this one, `past` what was done on this screen earlier, and `tap` what was tapped just now. Robots are in `ROBOTS` and maps in `HOMES`, in the same file. The tests use these samples too.

**The code:**

- `src/robot.ts` reads the robot and picks the message, the same for card and window.
- `src/control.ts` keeps what was tapped, started and set, one record per robot, and sends the commands one after the other.
- `src/card.ts` draws the small widget, `src/window.ts` and `src/window-css.ts` the window.
- `src/map.ts` works out where rooms, names and icons go.

**A release** needs the built file attached: HACS installs `vacuum-floorplan-card.js` from the latest release.

## Licence

[MIT](LICENSE). Icons: [Material Design Icons](https://pictogrammers.com/library/mdi/), Apache 2.0.
