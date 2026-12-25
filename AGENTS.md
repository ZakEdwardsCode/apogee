# APOGEE: read this first

A bright 3-D rocket game. Build a rocket, carry it to the pad, launch it, get paid, grow a base. One codebase, two versions:

- **Phone and computer**: https://apogee-rocket.vercel.app. Screens in `src/ui/`. Leave this version alone unless the owner asks for a change to it.
- **Xbox Series S**: the same website inside a small app on the console. Its screens live in `src/xbox/`. This is where most work goes now.

Keep replies short and plain.

## Change something and publish it
```
npm ci                 # once
npm run dev            # http://localhost:5173       phone and computer version
                       # http://localhost:5173/?tv   Xbox version, with keys standing in for the controller (see src/xbox/tv.ts)
npm run ship           # tests, builds, publishes. The first time on a computer, run: npx vercel login
```
Publishing is all it takes for every version. The Xbox picks the new game up the next time it is opened; nothing is reinstalled.
Only use the Vercel account (project `apogee-rocket`). No other account or project.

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
| `src/data/` | saves, save codes, files kept on the console (`local.ts`) |
| `public/assets/` | pictures, models, land |
| `server/api/` | save codes and console reports (Vercel functions) |
| `xbox/` | the console app itself (Rust). Rarely needs touching |

`BRIEF.md` is the original look and writing guide.

## Rules for the Xbox version
- 60 frames a second at 1920x1080 on a Series S. Check cost before adding things.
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
