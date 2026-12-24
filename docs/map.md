# Drawing the map

The window can show a floor plan where you tap the rooms to clean. You write it once, in the card's settings: a list of rooms, and for each room its corners.

![An example plan on squared paper](map.svg)

## 1. Find the robot's rooms

In **Developer tools → Actions**, run `roborock.get_maps` for your robot. The answer lists its rooms with their numbers:

```yaml
rooms:
  "1": Kitchen
  "2": Living room
  "3": Bedroom
  "4": Hallway
```

The number becomes `segment`. No rooms in the answer? Save the map and name its rooms in the robot's app first.

## 2. Find the areas

A room takes its name from a Home Assistant area. To see the ids of your areas, put this into **Developer tools → Template**:

```jinja
{{ areas() }}
```

A room without an area gets a `name` instead.

## 3. Draw it on squared paper

Look at the map in the robot's app and draw the rooms roughly, one square for about half a metre. It's a sketch: only the proportions matter.

- Count from the upper left: `x` goes right, `y` goes **down**.
- Write down every corner of a room as `[x, y]`, going around it in order.
- Neighbours share a wall, so use the same numbers for both. The card draws the gap between them.
- A room can have any shape. In the picture the Hallway has a step and the Living Room a cut corner.

## 4. Write the settings

Open **Edit dashboard**, then the card, and add `map`. This is the plan from the picture:

```yaml
type: custom:vacuum-floorplan-card
entity: vacuum.my_robot
map:
  dock: [12, 6]
  rooms:
    - area: kitchen
      segment: 1
      color: '#b08948'
      points: [[0, 0], [5, 0], [5, 4], [0, 4]]
    - area: living_room
      segment: 2
      color: '#4f7f73'
      points: [[5, 0], [10, 0], [12, 2], [12, 5], [5, 5]]
    - area: bedroom
      segment: 3
      color: '#7a6bb0'
      points: [[0, 7], [7, 7], [7, 11], [0, 11]]
    - name: Hallway
      segment: 4
      points: [[0, 4], [5, 4], [5, 5], [12, 5], [12, 7], [0, 7]]
```

| In `map` | Required | What it is |
|---|---|---|
| `rooms` | yes | One entry per room |
| `dock` | no | Where the dock stands, `[x, y]` in the same squares |

| In a room | Required | What it is |
|---|---|---|
| `points` | yes | Its corners, at least three |
| `area` or `name` | yes | The Home Assistant area, or a name for a room without one |
| `segment` | no | The robot's number of the room. Without it the room is only a faint outline and can't be picked |
| `icon` | no | Shown only in a room too small for its name. By default the area's icon |
| `color` | no | As `'#rrggbb'`, by default grey |

## 5. Check it

Save, and open the window with ⋯.

| What you see | What to do |
|---|---|
| `"map" needs "rooms"…` | A room has neither `area` nor `name`, or fewer than three corners |
| A room is only a faint outline and can't be tapped | Its `segment` is missing |
| "1 room isn't on the map yet" | The robot knows a room whose number isn't in your map |
| A room has a strange shape | Its corners aren't in order around the room |
| The wrong room gets cleaned | Its `segment` is wrong. A new map in the robot's app can change the numbers |

A visual editor is planned for later.
