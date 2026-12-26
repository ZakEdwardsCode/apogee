# APOGEE: read this first

A bright 3-D rocket game. Build a rocket, carry it to the pad, launch it, get paid, grow a base. One codebase, two versions:

- **Phone and computer**: https://apogee-rocket.vercel.app. Screens in `src/ui/`. Leave this version alone unless the owner asks for a change to it.
- **Xbox Series S**: the same website inside a small app on the console. Its screens live in `src/xbox/`. This is where most work goes now.

Notes for whoever is helping: take ideas seriously the first time, keep replies short and plain, one step at a time, and say at once if there is a problem with an idea.

## Versions you can go back to
- `live-version`: what is on the website and the Xbox.
- `xbox-rebuild`: the finished Xbox rebuild (new controller menus, enclosed garden, sharp 1080p picture). Tested, not published yet.
- `main` is the newest finished work. Try new ideas on their own branch.
To look at an old version: `git switch --detach live-version`. To carry on from it: `git switch -c my-idea live-version`.

## What comes next
The next version is an open world on its own branch, `sky`: you ride the rocket you built, let go at the top and glide to somewhere you spotted. The flight physics, the rocket builder, the formulas and the look stay. The map, the story and how it all fits together are open. Being fun comes first.

## Change something and publish it
```
npm ci                 # once
npm run dev            # http://localhost:5173       phone and computer version
                       # http://localhost:5173/?tv   Xbox version, with keys standing in for the controller (see src/xbox/tv.ts)
npm run ship           # tests, builds, publishes. The first time on a computer, run: npx vercel login
```
Publishing is all it takes for every version. The Xbox picks the new game up the next time it is opened; nothing is reinstalled.
Publish only to the Vercel project `apogee-rocket`. `server/project.json` is made on your computer the first time and is never committed.
Show screenshots and get a yes before publishing.

## Where things are
| Folder | What |
|---|---|
| `src/core/` | shared types, the one game store (`store.ts`), sites, defaults |
| `src/game/` | the loop (`Game.ts`), walking and carrying (`field/`), cameras, the character, `stage/` |
| `src/sim/` | flight physics. Real formulas, tested. Do not fudge them for effect |
| `src/render/` | sky, sea, clouds, shadows, after-effects, quality levels, `guard.ts` (what a device can take) |
| `src/world/` | land, trees, grass, buildings, the growing base |
| `src/workshop/`, `src/rocket/`, `src/vfx/`, `src/audio/` | the shed, the rocket model, smoke and flame, sound (made in code, no files) |
| `src/career/` | jobs, money, parts, days, story |
| `src/learn/` | the quiet equation button |
| `src/ui/` | phone and computer screens (React) |
| `src/xbox/` | Xbox screens, controller menus (`pad.ts`, `Layer.tsx`, `Glyph.tsx`), frame counter, timings sent home (`probe.ts`) |
| `src/xbox/screens/` | one file for each Xbox screen |
| `src/render/console.ts`, `calm.ts` | picture settings for the Xbox |
| `src/world/garden.ts` | the back garden: fence, beds, pond, steps |
| `src/data/` | saves, save codes, files kept on the console (`local.ts`) |
| `public/assets/` | pictures, models, land |
| `server/api/` | save codes and console reports (Vercel functions) |
| `xbox/` | the console app itself (Rust). Rarely needs touching |

`BRIEF.md` is the original look and writing guide.

## Rules for the Xbox version
- 60 frames a second at exactly 1920x1080 on a Series S: never lower, never higher, no sharpening filter (it makes everything look grainy). Check cost before adding things.
- Never a cursor, never a scrolling web page, no phone controls. A highlighted item, D-pad or stick to move, A to choose, B to go back, LB and RB for tabs, and the button's picture beside what it does. Use `<Layer>` and `usePad` in `src/xbox/`.
- Fill the screen, with 5% kept clear at the edges. Text at least 20px on a 1280x720 page (the console shows a page 1280 wide at 1.5x).
- Keep the 3-D world on screen behind menus wherever possible.

## Rules for everything
- Words in the game: British English, plain and warm. No catchphrases, no jokes about wealth, no emoji, no em dashes. The rival, Rex Sterling, is self-made and respected.
- Never discredit real people or companies.
- TypeScript is strict. `npm test` must pass. Do not publish without playing through the change in a browser with real presses.
- Outside pictures and models must be CC0, listed in that folder's `CREDITS.json`.
- Nothing about the player goes in reports. No passwords or keys in this folder.

## Seeing how the console is doing
The Xbox posts to `/api/report`: `kind: "speed"` every 15 s (frame time, drawing time for each part), `steady`, `lost`, and the app's own start-up steps.
Read them with `npx vercel logs --environment production --since 1h --query PICTURE --json` from a folder that has been published from.
App type must be **Game** in Dev Home (View button, View details). As an App it gets 1 GB of memory and the graphics crash.

## Rebuilding the console app (only when `xbox/` changes)
Needs Linux, Rust nightly, lld, llvm, `xwin`, Microsoft's `makemsix`, `osslsigncode` 2.16 and the WebView2 NuGet package. See the notes at the top of `xbox/build.sh` and `xbox/pack.py`. Raise `Version` in `AppxManifest.xml` and `Cargo.toml` each time.
`pack.py` checks for every mistake that has stopped it installing or opening before. Do not loosen those checks.
Install: open the address shown in Dev Home on a phone on the same Wi-Fi, Add, choose the `.appx`. Then set it to Game before opening.

## Testing without a console
Playwright works with software drawing (slow, but right). `?debug&manual` gives `window.__apogee` to jump about: see `src/game/debug.ts`. `?probe` turns the timings on.

## The game: `index.html` and `src/sky/`
You ride the rocket, let go at the top and glide. This is what the website and the Xbox open. The older workshop game is still there at `/classic.html` (`src/main.tsx`); `tools/save.cjs`, `career.cjs` and `e2e.cjs` test that one, so give them its address.
- On a console it posts its real frame rate to `/api/report` (`tell60` in `main.ts`). Read it with `vercel logs --query PICTURE` within the hour.
- `land.ts` island shapes, `terrain.ts` ground and sea, `air.ts` sky, haze and clouds, `plants.ts` trees and grass, `places.ts` buildings and the eight lost rockets, `world.ts` people and beacons.
- `rocket.ts` uses the real flight physics in `src/sim`. `hero.ts` is how everything feels: running, riding, gliding, camera. `main.ts` is the story and the rules, `hud.ts` the words on screen.
- `?debug&manual` gives `window.__sky.step(dt, draw)` so tests can play faster than real time.

### Newer parts of the sky game
- The loop: gather (`gather.ts`) → Blueprint page (`plan.ts`) → make by hand (`make.ts`: saw, press, melt) → fitted on the stand (`yard.ts`) → fly. Materials, recipes and what comes next are data in `craft.ts`. Hoop courses are in `runs.ts`.
- `src/sky/model.ts`: every rocket is drawn by `Craft`, from the same design the flight sums use. Parts are tagged so they can be shown or slid into place one at a time.
- `src/sky/hero.ts`: walking, riding, gliding. A launch takes `HOLD` seconds: stand it up, climb on, clip in, and from `IGN` onwards the motor is burning. `feel` is the g your body feels; it bends the knees.
- `src/sky/chute.ts`: parachutes and the launch stand. After you let go, `hero.away` stays true until your rocket has come down beside you.
- `src/sky/hud.ts`: the altimeter, climb dial and compass.
- The save key is `apogee.sky.v2`.
- `src/sky/lab.ts`: the learning. `begin/note/end` record a flight, `show('card')` is the flight card, `show('bench')` the workshop. Plain words first; X swaps to the real sums. Numbers come from `rocket.ts`, never made up.
- `src/sky/air.ts` `setHour(h)`: one table of colours by hour. Every shader reads the shared `SKYU` values, so new shaders should spread `...SKYU` and multiply by `cLit`.
- `src/sky/post.ts`: glow and sun rays. No grain, no sharpening, always the full picture size.
- `src/sky/life.ts`: whales, dolphins, birds, balloons, ferry. Anything with a `top(x, z)` in `carriers` can be stood on.
- `src/sky/build.ts`: houses, lamps, stalls, light pools. `src/sky/rivers.ts`: streams that trace their own way down. `src/sky/map.ts`: the menu and map. `src/sky/sound.ts`: the live music (`blend()` decides who plays when).
- Keep a view under about 2.5 million triangles and 180 draw calls.
