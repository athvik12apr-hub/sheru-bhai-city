# Rebuilding Sheru Bhai City

`index.html` in the repo root is a **built** file. Do not edit it by hand; it is regenerated from
`index.orig.html` plus the look*.js blocks.

## Build

```
python3 build/inject.py
```

`inject.py` reads `index.orig.html` (the untouched game source, kept here as `build/index.orig.html`),
appends `look2.js` .. `look9.js` at the end of the module, applies two camera tweaks, and writes
`index.html`. To run it against a checkout, edit the paths at the top of the script so `orig` points
at `build/index.orig.html` and `src` at the site's `index.html`.

## What each block does

- `look2.js`  fog, bloom, colour grade, motion blur, baked shadows, wet-road reflection, instanced
  props, dust, camera shake, and the gradual quality governor (render scale steps down before any
  effect is dropped).
- `look3.js`  real PBR: generated normal and roughness maps for walls, asphalt and paving, an
  environment probe from the procedural sky, world-space UVs.
- `look4.js`  gunshot synth, muzzle light and screen flash, recoil, hit marker.
- `look5.js`  controls feel: instant fire on pointerdown, press feedback and haptics, aim snap,
  same-frame kick, movable HUD with saved positions.
- `look8.js`  swaps the original box car geometry for the Kenney CC0 car bodies, using the baked
  mesh data in `cars/ken/data.js` and the shared colormap in `cars/ken/Textures/colormap.png`.
- `look9.js`  spatial audio: camera listener, nine pooled positional sources (car engines, police
  sirens, gunshots), surface-driven footsteps.

## Assets

- `cars/ken/*.glb` + `Textures/colormap.png`: Kenney Car Kit 3.1, CC0 (kenney.nl/assets/car-kit).
- `cars/ken/data.js` is generated from those GLBs by `build/bake_ken.py` (quantised positions,
  normals, UVs and indices as base64). Regenerate it if the source GLBs change: point `SRC` at the
  extracted Kenney kit and `OUT` at `cars/ken/data.js`.
- `cars/out/*.glb` are the earlier script-built cars from `build/build_cars.py`. The game no longer
  uses them (the Kenney bodies replaced them), but they are kept because the loader path in
  `look6` (now unused) referenced them.

## Deploy

The Cloudflare Pages project `sheru-bhai-city` is a direct-upload project, not connected to this
repo. Deploy by uploading the site folder (or a zip of it) in the dashboard, or with
`npx wrangler pages deploy . --project-name=sheru-bhai-city` given an API token.
