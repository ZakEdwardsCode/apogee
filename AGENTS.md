# APOGEE: read this first

A bright 3-D rocket game: ride the rocket you built over a sea of islands, let go at the top and glide. One website, two ways to play:
- **Phone and computer**: https://apogee-rocket.vercel.app
- **Xbox Series S**: the same website inside a small app on the console (`?app=xbox`). It picks up a new version when the app is closed and opened again. Nothing is reinstalled.

The game people play is `index.html` and `src/sky/` (see "The game" further down). There is only one game here.

The owner is not a programmer and often uses a phone. Do the work rather than explaining how. Keep replies short and plain, one step at a time. Take ideas seriously the first time, and say at once if there is a problem with one.

## How a change goes live
Pushing to GitHub is all it takes. Vercel builds every push:
- **`main` is the live game.** A push to `main` runs the tests and the build, then goes live by itself in a few minutes. If either fails, the old version stays up.
- **Any other branch** gets its own private test link and never touches the live game.

So: make a branch, change things, run `npm test` and `npm run build`, play it, show the owner pictures, get a yes, then merge into `main` and push. No Vercel sign-in or password is needed.
If GitHub is not connected, `npm run ship` publishes from a computer instead (the first time, run `npx vercel login`).

The test link of a branch asks for the owner's Vercel sign-in. The finished build shows up beside the commit on GitHub.
## The update page
https://apogee-rocket.vercel.app/update lets the owner change the game with any chat AI, with no GitHub connector. It copies a message for the AI, takes its answer back, and opens a pull request. When Vercel's tests and build pass, they try it and tap Make it live.
- `src/update/` is the page. It talks to GitHub from the browser with a key kept only on the owner's device. Never log it, send it anywhere else or put it in the code.
- `tools/ai.mjs` puts the code on the website as plain text (`/ai/index.txt`), with the answer format in `tools/ai-guide.txt`.
- `.github/workflows/check.yml` writes the reason on a pull request that fails.
- An answer pasted there may not change this page, `api/`, `tools/`, `package.json` or `vercel.json`.

## Versions
- `main`: what is live.
- The big upgrade (gathering, building by hand, realistic launch, parachutes, Number 21, hoop runs) went live on 26 December 2026. The version before it is `ff57a2b`.
- The solid-world update (nothing can be walked through, carrying, markers on the real rocket, steadier trees, cheaper ground) went live later the same day. The version before it is `1c40c0e`.
- The steady update (one size and shape for every plant, rock with real depth, a camera that never throws you about, the old workshop game removed) followed. The version before it is `d78724e`.
- Old versions, all in the history of `main`: `2dc5eae6c7` (first islands game), `1a97f6c28b` and `510afa3525` (the older workshop game). Look at one with `git switch --detach <that code>`.

To undo a bad release: `git revert <commit>` on `main` and push. Never force-push `main`: the old versions live in its history.

## Run it
```
npm ci            # once
npm run dev       # http://localhost:5173
npm test          # must pass
npm run build     # checks the types and builds
```
Needs Node 22 or newer.

## Where things are
| Folder | What |
|---|---|
| `src/sky/` | the whole game: land, trees, buildings, rocket, story, menus |
| `src/sim/` | flight physics. Real formulas, tested. Do not fudge them for effect |
| `src/core/` | shared types, launch sites, defaults |
| `src/game/character/` | the character: body, walking, hands |
| `src/audio/` | sound, made in code, no files |
| `src/career/parts.ts` | rocket parts |
| `src/render/guard.ts` | what a device can take, and reports from the console |
| `src/world/` | loading models and pictures |
| `src/update/` | the update page |
| `public/assets/` | pictures, models, land |
| `api/` | save codes and console reports (Vercel functions) |
| `xbox/` | the console app itself (Rust). Rarely needs touching |

`BRIEF.md` is the original look and writing guide.

## Rules for the Xbox version
- 60 frames a second at exactly 1920x1080 on a Series S: never lower, never higher, no sharpening filter (it makes everything look grainy). Check cost before adding things.
- Never a cursor, never a scrolling web page, no phone controls. A highlighted item, D-pad or stick to move, A to choose, B to go back, LB and RB for tabs, and the button's picture beside what it does.
- Fill the screen, with 5% kept clear at the edges. Text at least 20px on a 1280x720 page (the console shows a page 1280 wide at 1.5x).
- Keep the 3-D world on screen behind menus wherever possible.

## Rules for everything
- Words in the game: British English, plain and warm. No catchphrases, no jokes about wealth, no emoji, no em dashes. The rival, Rex Sterling, is self-made and respected.
- Never discredit real people or companies.
- Commits go under the owner's own GitHub name (`ZakEdwardsCode`, with GitHub's no-reply address, never a real email), with no AI named as author or co-author. Say plainly what changed.
- TypeScript is strict. `npm test` must pass. Do not publish without playing through the change in a browser with real presses.
- Outside pictures and models must be CC0, listed in that folder's `CREDITS.json`.
- Nothing about the player goes in reports. No passwords or keys in this folder.

## Seeing how the console is doing
The Xbox posts to `/api/report` every minute: frame rate, `cpu` (all the game's own work in a frame, ms), `draw` (the part of it spent handing the picture over), `sums` (two million plain sums: about 5 to 15 ms on a healthy machine, far more if the code is being run the slow way), and the app's own start-up steps.
Read them with `npx vercel logs --environment production --since 1h --query PICTURE --json` from a folder that has been published from.
App type must be **Game** in Dev Home (View button, View details). As an App it gets 1 GB of memory and the graphics crash.

## Rebuilding the console app (only when `xbox/` changes)
Needs Linux, Rust nightly, lld, llvm, `xwin`, Microsoft's `makemsix`, `osslsigncode` 2.16 and the WebView2 NuGet package. See the notes at the top of `xbox/build.sh` and `xbox/pack.py`. Raise `Version` in `AppxManifest.xml` and `Cargo.toml` each time.
`pack.py` checks for every mistake that has stopped it installing or opening before. Do not loosen those checks.
Install: open the address shown in Dev Home on a phone on the same Wi-Fi, Add, choose the `.appx`. Then set it to Game before opening.

## Testing without a console
Playwright works with software drawing (slow, but right). `?debug&manual` gives `window.__sky`.

## The game: `index.html` and `src/sky/`
You ride the rocket, let go at the top and glide. This is what the website and the Xbox open. 
- On a console it posts its real frame rate to `/api/report` (`tell60` in `main.ts`). Read it with `vercel logs --query PICTURE` within the hour.
- `land.ts` island shapes, `terrain.ts` ground and sea, `air.ts` sky, haze and clouds, `plants.ts` trees and grass, `places.ts` buildings and the eight lost rockets, `world.ts` people and beacons.
- `rocket.ts` uses the real flight physics in `src/sim`. `hero.ts` is how everything feels: running, riding, gliding, camera. `main.ts` is the story and the rules, `hud.ts` the words on screen.
- `?debug&manual` gives `window.__sky.step(dt, draw)` so tests can play faster than real time.

### Newer parts of the sky game
- The loop: gather (`gather.ts`) → Blueprint page (`plan.ts`) → make by hand (`make.ts`: saw, press, melt) → fitted on the stand (`yard.ts`) → fly. Materials, recipes and what comes next are data in `craft.ts`. Hoop courses are in `runs.ts`.
- Solid things: `solid.ts`. Anything built with `put()` is solid. Things that come and go are added to `world.more` with a test for whether they are there, and round upright things (people, heaps) to `hero.posts` by `upright()` in `main.ts`. `bar()` in `hero.ts` checks the whole way from the last place to the new one, so speed never gets you through. Add something new? Make it solid.
- Carrying: `Arms` in `gather.ts` shows the bag in both arms, or on the back in the air. B puts it down (`gather.put`, saved in `loose`). It is only unloaded beside the workshop.
- Nothing may change size, shape or colour as you move. That was the owner's biggest complaint. Three rules keep it that way:
  - Plants keep one size. Each level of detail has a stretch of distance (`aF`) and melts dot by dot into the next (`grows` in `plants.ts`). A far tree is a photograph of the real near one, from 24 sides (`farCard` in `trees.ts`), so both look the same.
  - Ground colour follows the smooth slope (`gN`), never the triangles it is drawn with. Those are rebuilt as you move. Grass uses the same sum (`LIE`), so it never stands on bare rock.
  - The camera moves with you first and only then catches up (`camera` in `hero.ts`). Shadows move in whole dots of their own picture.
- Rock has depth: `lay` in `terrain.ts` slides high stones over low ones and shades them from the sun. `DEEP` says how much. Steep walls are always laid from the side, never from above, or they smear.
- Ground is painted after what stands on it, nearest first.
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

## Robots that play the game
`tools/play/` holds scripts that press real buttons and take pictures (into `shots/`). They need Playwright with Chromium (`npm i -g playwright && npx playwright install chromium`, or `NODE_PATH` pointing at one) and `npm run dev` running.
- `SET=0 node tools/play/run.cjs ./story.cjs` opening and first finds; `SET=1` later finds, Number 21 and the ending; `SET=2` saving, menus and a hoop run. Run all three before a release.
- `node tools/play/run.cjs ./walls.cjs` walks into every building to check nothing can be walked through.
- `PART=0` and `PART=1 node tools/play/run.cjs ./through.cjs` run, jump and glide into every wall, lost rocket, person and heap on the map. Both must say 0.
- `WHERE=walk` or `WHERE=fly`, with `SLOW=4`, `node tools/play/run.cjs ./pop.cjs` lists anything that appears or vanishes in view.
- `node tools/play/run.cjs ./still.cjs` launches at uneven frame times and says how many pixels you jump. Once you are off the stand it must stay under 5.
- `node tools/play/run.cjs ./lurch.cjs` walks about and lists every frame where the camera jumps. The worst must stay under 1 m.
- `node tools/play/run.cjs ./hold.cjs` (and with `STEER=1`) launches as a person would and counts how often the rider bounces on the screen. During the burn it must be 0 or 1. Never add shake to the rider or the camera on a ride: the owner hates it.
- `node tools/play/run.cjs ./levels.cjs` puts the near and far version of each plant side by side. Size and colour must match.
- `node tools/play/run.cjs ./timing.cjs` shows which part of a frame costs the most.
- `node tools/live.cjs <address>` checks a finished build as the Xbox and as a phone. It must say GREEN.
The computer these run on usually draws in software, so frame rates there mean nothing. The real one is the small counter on the Xbox.

## The test copy in /lab/
`public/lab/` is a finished build of the branch `self-test` (`LAB=1 npx vite build`). It is not the game. Left alone on the title screen for a minute, the Xbox opens it, tries each change listed in `public/lab/plan.json`, sends timings and photographs to the log (search for `trial`), and goes back to the game. A new `id` in the plan starts a new round. Nothing should go into the game itself until it has passed there on the Xbox, and `peak-version` is the version to go back to.

## The learning pages in src/book/
Fourteen small spreadsheets that teach mechanics, maths and Excel with the player's own flights. They open from the menu ("Flight spreadsheets"), and are fetched only then, so they cost the game nothing.
- `lessons.ts`: the words, the cells, the right formula for each question and two wrong ones with the reason. Add a page by adding one entry to the list.
- `calc.ts`: works out formulas as Excel does. If a page needs a new function, add it here with a test.
- `book.ts`, `book.css`: the screen. `xlsx.ts`: writes the same pages as an Excel file, on phones and computers only.
- `book.test.ts` checks that every right answer works and that each wrong one shows something different. At most 11 rows on a page, or it will not fit a phone.

## Grandad's sums in src/sums/
Edexcel A level Maths mechanics (9MA0, sections 6.1 to 9.1). Every part you build, and each of the five pieces of Number 21, has one sum to finish before the hands get to work. "Not now" leaves without using anything up. All of them can be done again, with new numbers, from "Grandad's notebook" in the menu, and "Work it out" on the flight card asks about that flight.
- `questions.ts`: one entry for each recipe id in `craft.ts`, `g0` to `g4` for the giant, and `flight`. Use g = 9.8 and three significant figures. The first choice is the right one; the other two are slips people really make, with the reason. A new recipe needs a new sum here and a topic in `plan.ts`.
- `sum.ts`, `sum.css`: the card. It is fetched when first wanted. If it cannot be fetched, building carries on without it.
- `sums.test.ts` tries many sets of numbers and works several answers out a second way.
