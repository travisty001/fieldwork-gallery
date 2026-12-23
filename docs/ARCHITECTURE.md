# Fieldwork Studio architecture

## Workbench

`index.html` opens the Studio workbench. `src/main.js` owns the catalog, view selection, comparison, and records. `src/viewer.js` manages a specimen and its overlays in each viewport. `src/hom2.js` supplies the shared Three.js renderer, perspective camera, orbit controls, and lights. The texture comparison and Drift also use this renderer.

## Geometry and motion

The original GLB scene sits under a centering group and a rotation pivot. Fieldwork uses the bounding-box center except for the documented MacDaddy surface centroid. The turntable rotates about the vertical world axis. This orientation carries no anatomical interpretation.

`src/fit.js` caches a radial profile of the mesh to fit full rotations to a perspective view. Changing the rotation axis invalidates that profile. Linked views share relative zoom, angle, and movement while retaining independent fits. Equal on-screen size does not imply equal physical size.

`src/motion.js` handles angular travel and camera motion. Rotation starts when a specimen opens in Navigate. Interaction pauses the turntable. Hidden tabs pause drawing. The viewer reduces moving resolution under load and restores detail at rest. Mobile texture limits depend on device memory and GPU capability. Display adjustments preserve source geometry.

## Lighting and capture

`src/lighting.js` places key, fill, and rim lights relative to the camera. The key can cast shadows. The raking pair uses opposite sides at equal elevation and intensity. `src/plate.js` produces clean, paired, and annotated images. Markers use the original scene coordinates. Calibration converts straight-line distances from model units to physical units.

## Records and storage

`src/data.js` checks GLB structure, embedded resources, record schema, and calibration. Browser records use the `fieldwork:` prefix and starting views use `hom:view:`. The SHA-256 fingerprint identifies each scan. A catalog entry may specify a verified predecessor after a texture-only replacement. Keep the same production origin for existing browser records.

The deployed catalog references HTTPS models on Cloudflare R2. Supporting images use same-origin paths. The Vite middleware proxies known scans for local preview only. Open GLB and record editing stay in the browser.

## Publishing

Pushes to `main` run `.github/workflows/pages.yml`. Each deployment uses a clean build of `dist/` under `/fieldwork-gallery/`. See [release checks](TESTING.md).
