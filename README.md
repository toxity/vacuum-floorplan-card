# Vacuum Floorplan Card

A small [Home Assistant](https://www.home-assistant.io/) dashboard card for robot vacuums. It shows the robot on a strip of floor: its dock on the left, the clean floor behind it, dust still ahead.

- **At rest** it says when the floor was last cleaned. The more dust on the strip, the longer ago that was.
- **While cleaning** it shows the percentage, room, minutes, area and battery. The robot stands at its percentage on the strip.
- **When something needs you** it says what to do: a problem in red, an overdue part or tank wash in amber.
- **Buttons:** Start / Pause / Resume, Dock, and ⋯. Tapping ⋯ or the card opens the robot's details.

A big window with all options and a floor plan is planned, hence the name. It isn't here yet.

## Which robots

Made for two robots, both through Home Assistant's Roborock integration:

- Roborock Qrevo 2 Pro
- Roborock S6 MaxV

Other robots may work too, also from other integrations, but none are tested. The card never asks which model it is. It shows what Home Assistant offers for the robot and leaves out the rest: a robot that can't be paused has no Pause, one without a battery sensor has no battery line. In the extreme, a vacuum with nothing but its state still gets a finished card.

## Installing

In HACS, open ⋮ → Custom repositories, add `toxity/vacuum-floorplan-card` with the type **Dashboard**, then download **Vacuum Floorplan Card** and reload the page.

## Settings

```yaml
type: custom:vacuum-floorplan-card
entity: vacuum.my_robot
name: Rover
tank_washed: input_button.tank_washed
```

| Setting | Required | What it is |
|---|---|---|
| `entity` | yes | The robot, a `vacuum` entity |
| `name` | no | Its name in "Rover is offline". By default the name it has in Home Assistant |
| `tank_washed` | no | An `input_button` that is pressed whenever the dirty water tank gets washed. The card then asks for a wash after 7 days, if the robot has cleaned since. Without it nothing is said about the tank |

The card finds the robot's other entities by itself, also when they were renamed. An entity that is disabled in Home Assistant counts as missing.

## Good to know

- **Without a percentage** the strip is one even green while cleaning, and the robot stands in its middle.
- **Parts** are due under 10 % of their life: sensors 30 h, side brush 200 h, filter 150 h, main brush 300 h, and the dock's cleaning tray after about 35 mop washes.
- **Home Assistant hears from the robot up to 30 s late.** The tapped button answers at once and waits. After a minute without news the card says "The robot didn't react".
- **It is light:** no requests of its own except the buttons' commands, no animations, and it is drawn again only when one of the robot's entities changes.
- The texts are in English. The card is designed for a dark theme and is 116 px high.

## Development

```bash
npm install
npm start      # the demo page: http://127.0.0.1:8770
npm test       # types and tests
npm run build  # dist/vacuum-floorplan-card.js
```

**The demo page** shows the card with invented robots and reloads after every saved change. Pick a robot, a state and a width, or see all states side by side. The choice is in the page's address, so it stays and can be shared as a link. In "One state" the robot reacts to taps: after 3 seconds, at once or never. What the card would send to Home Assistant is written below it; nothing is sent.

**To add a state,** add an entry to `STATES` in `demo/samples.ts`:

```ts
lowbattery: { name: 'Cleaning, battery low', needs: 'sensors', s: sample({ ...run, battery: 12 }) },
```

`needs` hides it for robots that can't be in that state. A robot is an entry in `ROBOTS` in the same file. The tests use these samples too.

**The code:** `src/robot.ts` reads the robot and picks the message, `src/card.ts` draws it and handles taps.

**A release** needs the built file attached: HACS installs `vacuum-floorplan-card.js` from the latest release.

## Licence

[MIT](LICENSE). Icons: [Material Design Icons](https://pictogrammers.com/library/mdi/), Apache 2.0.
