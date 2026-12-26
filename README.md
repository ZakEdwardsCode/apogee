<p align="center"><img src="docs/glide.jpg" alt="Gliding over the home island" width="100%"></p>

<h1 align="center">APOGEE</h1>

<p align="center"><b>Build a rocket by hand. Hold on. Let go at the top and glide.</b></p>

<p align="center"><a href="https://apogee-rocket.vercel.app"><b>▶ Play it now</b></a> · phone, computer and Xbox Series S</p>

---

Your grandad sent rockets over these islands his whole life and never got to ride one. His workshop is yours now. Gather what you need, make each part yourself, then climb on and find out how high it goes.

| | |
|---|---|
| ![Lift-off from the home island](docs/launch.jpg) | ![Riding the rocket high above the sea](docs/ride.jpg) |
| **Ride it.** The push, the drag and the weight come from real rocket sums. | **Let go.** Dive for speed, pull up for height, find the warm air that lifts you. |

![Gliding home at sunset](docs/sunset.jpg)

## What you do
- **Gather** timber, steel, sailcloth and more, and carry it home in your arms
- **Make** the parts by hand: saw them, press them, melt the fuel
- **Fly** a rocket you built, and upgrade it from Grandad's drawings
- **Find** the eight rockets he lost across the islands
- **Finish** Number 21, the giant he never flew
- **Learn** how it works, in plain words, with the real formulas one button away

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
