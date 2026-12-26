<h1 align="center">APOGEE</h1>

<p align="center"><a href="https://apogee-rocket.vercel.app"><img src="docs/images/banner.webp" alt="Riding Number 21 into the sunset" width="100%"></a></p>

<p align="center"><b>A rocket game with real flight physics, across an ocean of islands.</b></p>

<p align="center"><a href="https://apogee-rocket.vercel.app">▶ Play it now</a> &nbsp;·&nbsp; phone, computer and Xbox Series S</p>

Your grandad sent rockets over these islands his whole life and never got to ride one. His workshop is yours now. Gather what you need, make each part yourself, then climb on and find out how high it goes.

<p align="center"><img src="docs/images/flight.webp" alt="Riding a rocket up, then gliding past the Needles, the Ring and the Smoking Mountain" width="100%"></p>

## Make it by hand

| | |
|---|---|
| <img src="docs/images/saw.webp" alt="Saw the parts."> | <img src="docs/images/press.webp" alt="Press the metal."> |
| **Saw the parts.** Keep the blade on the line. How well you cut decides how well it flies. | **Press the metal.** Hold to squeeze, let go in the green. |
| <img src="docs/images/blueprint.webp" alt="Plan the next one."> | <img src="docs/images/number-21.webp" alt="Finish Number 21."> |
| **Plan the next one.** Change the motor, fins, nose and stages, and see the height before you build. | **Finish Number 21.** The giant he never got to fly, fitted together piece by piece. |

## Ride it, then let go

| | |
|---|---|
| <img src="docs/images/lift-off.webp" alt="Lift-off."> | <img src="docs/images/needles.webp" alt="The Needles at dusk."> |
| **Lift-off.** The push, the drag and the weight come from real rocket sums. | **The Needles at dusk.** Dive for speed, pull up for height, and find the warm air that lifts you. |
| <img src="docs/images/ring.webp" alt="The Ring."> | <img src="docs/images/volcano.webp" alt="The Smoking Mountain."> |
| **The Ring.** Every island has its own land, weather and secrets. | **The Smoking Mountain.** Fly over the smoke and it carries you up. |
| <img src="docs/images/hoops.webp" alt="Hoop runs."> | <img src="docs/images/night.webp" alt="Night on Pelican Key."> |
| **Hoop runs.** Light a beacon, then race Rex round the course. | **Night on Pelican Key.** The sun moves, the lamps come on and the northern lights come out. |

<p align="center"><img src="docs/images/map.webp" alt="Map of the islands" width="100%"></p>

Eight of his rockets are still out there. Each one you find gives you a new drawing to build from.

## The physics

The rocket is flown as a full 3-D body, worked out 400 times a second while the motor burns. Thrust comes from the fuel you packed, the air thins as you climb, and a badly balanced rocket really does wobble. The formulas are in [`src/sim/`](src/sim), covered by automatic tests, and one button in the game shows them with your own numbers in.

## How it is made
| Part | Where |
|---|---|
| The game | `src/sky/` |
| Rocket physics, with tests | `src/sim/` |
| The Xbox app | `xbox/` |
| Robots that play the game to test it | `tools/play/` |
| The guide for anyone changing it | [`AGENTS.md`](AGENTS.md) |

TypeScript and three.js. To run it yourself: `npm ci`, then `npm run dev`.

## Changing the game
Open **[the update page](https://apogee-rocket.vercel.app/update)** on a phone and use any chat AI. Or connect an AI to this repository and say:

> Read AGENTS.md first and follow it. Then change this: ... Show me pictures before you put it live.

Anything that reaches `main` is tested, then goes live on the website and the Xbox by itself. To go back, say: "Undo the last release on `main` and push."
