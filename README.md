![Tiny Tarmac: Heavy Traffic. Six trucks throwing up spray as they charge through a flooded street, with the big red one in front.](public/assets/img/og-image.jpg)

# Tiny Tarmac: Heavy Traffic

> **The boxes are gone. The wobble isn’t.**

[![Play Tiny Tarmac: Heavy Traffic](play-the-game.svg)](https://tiny-tarmac-heavy-traffic.games.trovster.com)
<br>
[Find out more](https://games.trovster.com/tiny-tarmac/heavy-traffic/)

The big red truck has finally put its boxes down, and gone racing. Six trucks, closed roads, and somebody has left the water running. Go into a corner too fast and two of the wheels come off the ground.

One of the Tiny Tarmac **Flat Out** games: racing games, set in the same small world as [Tiny Tarmac](https://games.trovster.com/tiny-tarmac/), with nothing to deliver.

## How to play

Start at the back, and finish in the top three to open the next track. **Tuck in behind another truck to fill the boost gauge**, and hold Boost to empty it. Red and white kerbs fill it too, but they also lift one side of the truck. The plain pavement only slows you down. Pull the handbrake while turning and the tail comes round.

Trucks lean out of corners, then swing back too far. Throw one from side to side and it goes up on two wheels, which costs grip and speed until it comes down. Cobbles are slippery and never let it settle. Water holds you back, so boost through it.

Choose a track and your rivals, then a truck. Each has its own colour and its own number, from 00 to 99. Drag the turntable to turn the truck round yourself.

| Track | | Laps |
| --- | --- | --- |
| 1. Ring Road | Wide and friendly, with one flood, in the morning | 3 |
| 2. Loading Bay | Warehouses, containers and a cobbled yard, at midday | 3 |
| 3. Low Tide | Flat out along the harbour, through the sea, at sunset | 3 |
| 4. Loose Fillings | Narrow, and cobbled all the way round, at dusk | 3 |
| 5. Burst Main | Right angles between the towers and three floods, in the rain | 2 |
| 6. Night Shift | A bit of everything, at night | 3 |

Each track has three stars, for winning against three kinds of rival. A harder win earns the easier stars as well.

| Rivals | |
| --- | --- |
| **Polite** | Slower, and they wait for you if you fall behind |
| **Pushy** | Quicker, and they'll use a gap |
| **Rude** | Nearly as quick as you, and they'll make a gap |

| Truck | |
| --- | --- |
| **Big Red** | The truck from the delivery games. Good at everything |
| **Loretta** | An American, all bonnet. The fastest and the steadiest, and the worst in corners |
| **Ingrid** | A tall European cab. Grips and gets away well, but has the lowest top speed and tips the most |
| **Nigel** | The whole lorry, trailer and all. Slow to leave, and hard to push about |

| | Keyboard | Touch |
| --- | --- | --- |
| Steer | ← → or A D | Left thumb |
| Drive | ↑ or W | Drive |
| Brake and reverse | ↓ or S | Brake |
| Handbrake | Space | Skid |
| Boost | B | Boost |
| Back to the middle of the road | R | ↻ |
| Pause / mute | P or Escape / M | Buttons |

It runs offline once it has loaded, and can be added to a phone's home screen.

## Development

```bash
npm install
npm run dev          # http://localhost:5173/
npm test             # the tracks, the driving, the rivals, the rules, and the brand files
npm run build
npm run artwork      # icons, logo, artwork, social card and launch images: see docs/artwork.md
node tests/play.mjs  # the computer races every track at every difficulty, and prints the times
```

`?track=5` starts a race straight away, with `&manners=3` to choose the rivals, and `?unlock` opens every track.

`src/game/Tracks.ts` has the tracks: a list of corners, each with a radius, and where the cobbles and the water are. `Track.ts` turns those into a road and finds the quickest line round it. `Truck.ts` is the driving, the wobble and the trailer, `Driver.ts` the rivals and `Race.ts` the rules, at a fixed 120 steps a second. None of those draw anything. `src/city/City.ts` builds the city round whichever track it is given, a few milliseconds at a time so that the menus stay smooth. `src/trucks.ts` makes the trucks, each from a handful of curves, and `Showroom.ts` draws the garage. Three.js, TypeScript and Vite; every model and sound is made in code.
