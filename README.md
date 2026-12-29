# Vacuum Floorplan Card

A small [Home Assistant](https://www.home-assistant.io/) dashboard card for robot vacuums, with a big window behind it: a floor plan to pick rooms on, every cleaning setting, the dock and the care of the robot's parts.

![The window: two rooms picked on the floor plan, cleaning settings, dock and care](https://raw.githubusercontent.com/toxity/vacuum-floorplan-card/main/demo/screenshots/window.png)

## The card

It shows the robot on a strip of floor: its dock on the left, the clean floor behind it, dust still ahead.

| At rest | Cleaning |
|:-:|:-:|
| ![Cleaned yesterday](https://raw.githubusercontent.com/toxity/vacuum-floorplan-card/main/demo/screenshots/widget-rest.png) | ![62 %, in the kitchen](https://raw.githubusercontent.com/toxity/vacuum-floorplan-card/main/demo/screenshots/widget-cleaning.png) |
| When the floor was last cleaned. The more dust on the strip, the longer ago that was. | Percentage, room, minutes, area and battery. The robot stands at its percentage on the strip. |
| **Something is due** | **A problem** |
| ![Wash the water tank](https://raw.githubusercontent.com/toxity/vacuum-floorplan-card/main/demo/screenshots/widget-due.png) | ![Refill clean water](https://raw.githubusercontent.com/toxity/vacuum-floorplan-card/main/demo/screenshots/widget-problem.png) |
| An overdue part or tank wash, in amber. | What to do about it, in red. |

The buttons are Start / Pause / Resume, Dock, and ⋯, which opens the window.

## The window

- **Where:** a floor plan drawn from the card's settings. Tap rooms to clean only those, once, twice or three times.
- **How:** vacuum and mop, at once or one after the other, vacuum only or mop only, and suction, water and route. Every mode comes back with the settings it was left with.
- **The dock:** wash the mop, dry it, empty the bin.
- **Care:** what is left of each part, about when it's due, and a tap to start its counter again.
- **Robot settings:** voice volume, do not disturb, child lock, how strongly the bin is emptied, and the totals.

While the robot cleans, the map shows the room it's in and the other picked ones:

![The window while two rooms are being cleaned](https://raw.githubusercontent.com/toxity/vacuum-floorplan-card/main/demo/screenshots/window-cleaning.png)

On a phone the window takes nearly the whole screen, with the main buttons always at the bottom:

<p align="center">
  <img src="https://raw.githubusercontent.com/toxity/vacuum-floorplan-card/main/demo/screenshots/phone.png" width="300" alt="On a phone, with the bedroom picked">
  &nbsp;&nbsp;
  <img src="https://raw.githubusercontent.com/toxity/vacuum-floorplan-card/main/demo/screenshots/phone-cleaning.png" width="300" alt="On a phone, while cleaning the whole home">
</p>

## Which robots

Made for two robots, both through Home Assistant's Roborock integration:

- Roborock Qrevo 2 Pro
- Roborock S6 MaxV

Other robots may work too, also from other integrations, but none are tested. The card never asks which model it is. It shows what Home Assistant offers for the robot and leaves out the rest: a robot that can't be paused has no Pause, one without a battery sensor has no battery line. In the extreme, a vacuum with nothing but its state still gets a finished card.

Both were tried in a real home:

- **Qrevo 2 Pro:** Start, Pause, Resume, Stop and Dock, one picked room, two passes, the robot's part of "Vacuum, then mop" (one room, not started from the card), suction and water changed during a clean, and the dock's jobs.
- **S6 MaxV:** Start, Pause, Resume and Dock.

Not tried on a robot yet: three passes, several rooms at once, mop only, "Vacuum, then mop" started from the card, and starting while the dock has a problem.

## Installing

In HACS, open ⋮ → Custom repositories, add `toxity/vacuum-floorplan-card` with the type **Dashboard**, then download **Vacuum Floorplan Card** and reload the page.

## Settings

```yaml
type: custom:vacuum-floorplan-card
entity: vacuum.my_robot
name: Rover
tank_washed: input_button.tank_washed
vacuum_then_mop: true
floor: home
```

| Setting | Required | What it is |
|---|---|---|
| `entity` | yes | The robot, a `vacuum` entity |
| `name` | no | Its name in "Rover is offline". By default the name it has in Home Assistant |
| `tank_washed` | no | An `input_button` that is pressed whenever the dirty water tank gets washed. The card then asks for a wash after 7 days, if the robot has cleaned since. Without it nothing is said about the tank. Make it yourself for now, as a helper of the type Button; a set-up in the window is planned |
| `vacuum_then_mop` | no | `true` if the robot's app has the mode "Vac followed by Mop". It becomes the first mode in the window, **Vacuum, then mop**, and "Vacuum and mop" moves under ⋯ |
| `floor` | no | What the robot cleans, for "Whole home" and "Vacuum the whole home". By default `home`. For example `basement` |
| `map` | no | The floor plan in the window: [how to draw it](https://github.com/toxity/vacuum-floorplan-card/blob/main/docs/map.md). Without it the window has no map |

The card finds the robot's other entities by itself, also when they were renamed. An entity that is disabled in Home Assistant counts as missing.

## Good to know

- **On a phone** (a screen under 600 px wide) Dock is shown only while it can be used. Otherwise ⋯ takes its place.
- **Without a percentage** the strip is one even green while cleaning, and the robot stands in its middle.
- **Parts** are due under 10 % of their life: sensors 30 h, side brush 200 h, filter 150 h, main brush 300 h, and the dock's cleaning tray after about 35 mop washes.
- **Home Assistant hears from the robot up to 30 s late.** The tapped button answers at once and waits. After a minute without news the card says "The robot didn't react", for a minute.
- **"Stopped"** means the robot stands idle outside its dock. Home Assistant says `idle` in the dock too, so the card goes by what it saw last. When it saw nothing, for example right after the page opened, it only says "Idle" and doesn't draw the robot.
- **Picked rooms, and two or three passes,** go out as Roborock's own command. They need the robot's list of rooms, which the window asks for once when it opens.
- **Vacuum, then mop** is the app's "Vac followed by Mop": the robot vacuums everything, then mops, always in one pass: a room sent with two passes got one. The percentage starts anew for the mopping. Home Assistant [doesn't know this mode yet](https://github.com/Python-roborock/python-roborock/issues/914) and reads it as "vacuum and mop". So with `vacuum_then_mop` the card takes that for "Vacuum, then mop", unless "Vacuum and mop" was picked on this screen, and tells the robot which one it is when you pick it, and again right before every start.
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
- `src/map.ts` works out where rooms, their names and the robot go.

**A release** needs the built file attached: HACS installs `vacuum-floorplan-card.js` from the latest release.

## Licence

[MIT](LICENSE). Icons: [Material Design Icons](https://pictogrammers.com/library/mdi/), Apache 2.0.
