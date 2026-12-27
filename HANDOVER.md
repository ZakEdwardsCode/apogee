# Where things stand (27 December 2026)
Read this, then `AGENTS.md`. Delete or update this file when it goes out of date.

**What the owner wants:** great graphics and a steady 60 FPS (120 if possible) on an Xbox Series S, at exactly 1080p. Never trade one for the other. Everything big is made in advance and installed on the console. Order: whole map and models first, then the download, lighting later. The owner is not the tester.

## Branches
- `best-version` (8db8737): the version the owner likes best. Compare everything with it. Never change it.
- `main`: live. Identical in content to `best-version`. Pushing here publishes to the owner's Xbox within minutes.
- `self-test`: this work, not live. The owner has been asked whether to publish it and has not answered yet.

## What `self-test` adds, all switched off in the normal game
- `src/sky/trial.ts`, `public/assets/trial.json`, `api/picture.js`: left alone 45 seconds on the title screen, the console tries each change in turn, times it in seven places, sends photographs to private storage and records crashes. Results are in the site's log: search `PICTURE`, kinds `trial`, `trialdone`, `trialfail`, `skylost`; `SHOT <id>` is read back with `/api/picture?id=<id>`. The log is only kept for an hour. Change `id` in `trial.json` to start a new round.
- Switches (`with=`): `hd` sharper map and models (260 MB, kept on the console), `edges` never soften edges, `trees` quicker trees, `clock` graphics chip timer.
- Checked on a computer: a full round, a forced crash, a button press, an untouched save, and the normal game identical to `best-version` in two places. Never yet run on the console.

## Measured on the console
- `best-version`: 43 FPS average, about 48 typical, dips to 16; a picture takes 18.8 to 20.6 ms and 60 FPS needs 16.7.
- Quicker trees: 50 to 57 in most places, 44 to 49 at worst. The owner said it looked worse; pictures drawn on a computer were identical. Unexplained.
- Sharper map: 18.8 to 18.9 ms in a short test, then the graphics process crashed seconds into every launch. `clock` is the suspect, not proven.
- Handing a picture to the chip takes 6.5 to 8.3 ms: fewer, bigger batches are needed. Freezes of up to a few seconds are unexplained.
- `best-version` softens edges after a few slow seconds and keeps them soft until restart. The owner wants that gone.

## Lessons
- A computer without the console's chip cannot prove speed, and may skip code the console runs. An empty reading means untested.
- Publish nothing to the normal game until the console's own test has passed it. After publishing, read the log straight away.

## Next
1. If the owner agrees, publish `self-test`, then read the first round. 2. Put in only what looks as good and runs as fast. 3. Cut hand-over time. 4. Sharper leaves, grass and distance. 5. Lighting in advance.
