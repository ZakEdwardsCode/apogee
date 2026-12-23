# APOGEE: build brief (read all of it)

A browser game that teaches mechanics by letting you build a real rocket, carry it out to a pad,
and launch it. Player: a curious beginner who has no patience for textbooks. The previous attempt they
got from another model failed because **the graphics were terrible**. They asked for "Unreal Engine" quality:
bright, colourful, high-end. Visual quality is the number-one acceptance criterion; physics truth is number two.

## The loop
title → **workshop** (build: every diameter, length, shape, material, motor, chute) → **site** (Pelican Key, Copper
Flats, Edelhorn, Moon, Mars; weather; time) → **field** (third person: carry the launch rail, plant it anywhere flat,
aim it, fetch the rocket, carry it on your shoulder, slide it on the rail, walk back to a safe distance) → **armed**
(countdown) → **flight** (chase/tracking/on-board cameras, live data, time warp, force arrows) → **results** (plain-English
story of the flight, charts, 3-D replay) → **logbook** (account: every rocket and launch).
A quiet `ƒ` button reveals the equation behind any number, with the live values substituted in.

## Look
- World: sunny, saturated, physically based. Real scanned CC0 materials/models from Poly Haven or ambientCG
  (`https://api.polyhaven.com/assets?type=textures|models|hdris`, `https://api.polyhaven.com/files/<id>`), proper PBR, soft
  shadows, AO, atmospheric haze, bloom only on things that glow. No flat-colour primitives standing in for
  objects, no obvious tiling, no visible terrain edge, no floating props. If a screenshot looks like a tutorial demo, it is not done.
- UI: a bright model-kit instruction sheet. Solid white cards (no glass blur, no gradients, no neon-on-black), ink navy
  text, part-number tags, generous size, rounded corners. Tokens in `src/ui/tokens.css`. Font: Rubik Variable; numbers in
  Spline Sans Mono Variable. In-flight HUD is lighter: text straight over the picture.
- Copy: British English, short, warm, plain. No em dashes, no exclamation spam, no emoji. Say what a thing does for the rocket.

## Architecture rules
- TypeScript strict, Vite, three@0.187 (WebGLRenderer, WebGL2), postprocessing, n8ao, React 19 for UI only, zustand store.
- Contracts: `src/core/{types,contracts,store,sites,defaults}.ts`. Read them first and implement exactly those exports. Do not edit
  `src/core`. If a contract is truly wrong, work around it and say so in your final report.
- Own only your directory (given in your task) plus `dev/<yours>.html|ts|tsx` and `public/assets/<yours>/`. Never touch others' files.
  Other modules are being written at the same time: do not wait for them, stub what you need inside `dev/`.
- Do NOT run `npm install`, git commands, or `pkill`/`killall`. Dependencies are already there. If you need another package, do without.
- Typecheck with `npx tsc --noEmit` and only care about errors in your own files.
- World units metres. The camera's far plane is ~200 km with a dynamic near plane; standard depth buffer. Rockets reach 100+ km:
  do not put big world coordinates in float32 vertex/instance attributes; keep them relative to a nearby origin object.
- Performance target: 60 fps at 1080p on a mid laptop GPU at quality 'high'. Quality levels low/medium/high/ultra must scale cost.
  No per-frame allocations in hot paths. Dispose what you create. Honour `settings.reducedMotion`.
- Downloaded assets: record id, author, licence and URL in `public/assets/<yours>/CREDITS.json`. Only CC0. Raw downloads go in
  `/home/user/apogee/.asset-cache/` (git-ignored); ship optimised files only (webp/ktx-free, `npx gltf-transform optimize` with
  webp + meshopt or draco-free; `sharp` is installed). three's MeshoptDecoder is in three/addons.

## Checking your work (required)
- Make a harness page `dev/<yours>.html` + ts that shows your module by itself. Run `npx vite --port <your port> --strictPort` in the background.
- Playwright + Chromium are preinstalled globally: `const {chromium}=require('playwright')` in a `.cjs` file kept in your scratch directory.
  There is no GPU: WebGL runs on SwiftShader and is SLOW and shared by several agents on 4 cores. Use 960x540 or smaller, few frames,
  low quality for logic and one 'high' still for looks; allow long timeouts; close every browser; never leave one rendering in a loop.
  Expose `window.__ready` and `window.__shot(name)`-style hooks so a still can be posed without real-time animation.
- **Look at your screenshots with the Read tool and be a harsh art director.** Compare against what a current Unreal showcase would look like,
  list what is wrong, fix, repeat. At least four rounds for anything visual.
- Finish with a short report: what is done, exported API beyond the contract, known gaps, and anything integration must know. Be honest about anything untested.
  Stop your dev server (by its own pid) at the end.
