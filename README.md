# Fieldwork

[Open Fieldwork](https://travisty001.github.io/fieldwork-gallery/) to inspect and compare 3D specimens. The hosted catalog uses external model storage. A local GLB can also be opened in the browser.

## Diagnostic plates and public notes

[Browse the surface studies](https://travisty001.github.io/fieldwork-gallery/study/) without loading a GLB. Choose a model, play an individual clip or watch the complete tour. The plate sets include surface modes, lighting, nine camera angles, centered sections, measurements and linked comparisons. Each archive contains a Fieldwork JSON record, clips and full-resolution exports.

On the workbench, open **Notes → Published study**. Select a landmark to pause rotation and frame its original surface position. **Hide study marker** removes that overlay. These observations stay separate from editable browser records. Export existing notes before using the standard JSON import, which replaces a local record.

The study index in `public/study/catalog.json` links clips and stills to GLB fingerprints. The workbench only shows a study for the matching file. The primary stream is H.264 MP4 with an AV1 WebM fallback. Each scan uses its own axes and framing. Measurements are straight chords between selected points, with scale derived from the owner's reported length where available. Turtlemorter remains uncalibrated. Surface interpretation is provisional.

## Standard refinement

The viewer opens the current TD-001. The [comparison page](https://travisty001.github.io/fieldwork-gallery/compare.html) also reads the legacy TD-001 texture.

Run the following with Python 3.10+, NumPy and Pillow installed.

```sh
python3 tools/standard-model-refinement input.glb output.glb --local-only
python3 tools/test_refinement.py
```

The default pass limits brightness to each original 3×3 neighborhood. Use the original export to avoid cumulative sharpening. The optional `--legacy` flag reproduces the earlier filter. ZIP inputs publish by default unless given `--local-only`. Standalone GLBs publish only with `--publish`. Publishing a new specimen requires a distinct title.

For a texture-only replacement, compare all geometry buffers, transforms, material assignments and protected maps before setting `previousSha256`. This allows browser notes and views to follow the verified mesh. Refresh the URL version, SHA-256 manifest and any linked diagnostic records together.

## Develop

Requires Node.js 20.19+ and npm, with internet only for installing dependencies.

```sh
npm ci
npm run dev
npm test
npm run build
```

The Vite development and preview servers stream the configured Cloudflare scans through the same origin because the bucket permits browser requests from GitHub Pages. Run `npm run build` then `npx vite preview --host 127.0.0.1` for a private local preview.

The development server prints its URL. The build writes to `dist/`. Serve it over HTTP or HTTPS so the browser can fetch assets. Catalog models require access to their host.

## GitHub Pages publishing

The Studio workbench is the only Fieldwork viewer at the [gallery address](https://travisty001.github.io/fieldwork-gallery/). Push changes to `main` to trigger `.github/workflows/pages.yml`. GitHub Actions installs locked dependencies, tests the code, builds relative assets, and publishes the new `dist/` to Pages. The [Drift screensaver](https://travisty001.github.io/fieldwork-gallery/drift.html), TD-001 texture comparison, and [TD-007 diagnostic plates](https://travisty001.github.io/fieldwork-gallery/diagnostics/td-007.html) have dedicated links.

Keep the production origin and storage keys stable so returning browsers can retrieve saved notes and views. The local preview has its own browser storage. Open GLB reads files locally.

## Examine a scan

- TD-001 opens on the turntable at 8°/s. Choose another scan or **Open GLB** to read a self-contained file locally. Each load starts rotation in Navigate mode. Touching the scan or scrolling over it pauses rotation. Use **Rotate** to resume. **Fit** frames the entire turn and **Reset** returns to the front. Space toggles the turntable and F fits while the canvas has focus.
- Drag to orbit, pinch or scroll to zoom, and use two fingers or the right mouse button to pan. Under **Views**, choose a side or **Set views** to define your own front, top or profile. The camera uses perspective. Initial angles describe model axes. **Save default** stores pose, zoom and lighting locally for that scan.
- **Compare** opens view B. Choose a second scan. Linked views share camera movement and turntable speed, with independent fit for each shape. For matching profiles, set a front on each scan, then choose Front with Link views checked. Each scan fills its own frame, so apparent size cannot establish relative physical size.
- **Inspect** offers a section plane, magnetic outline, labels and straight-line measurements. Select Label point and tap the mesh, or Measure and tap two endpoints on the same scan. **Done** restores navigation. Labels hide during motion and return when the camera and model stop. The annotated export also checks visibility at its capture angle.
- To calibrate, supply millimetres per model unit and the measurement source. For a verified physical span L in mm and corresponding model span D, use L/D. Unknown scales show model units. Measurements are straight chords and inherit scan and endpoint errors.
- **Notes** stores observations, calibrated measurements and specimen details in this browser. Export JSON to back up a record. Import requires the matching SHA-256 fingerprint or a verified predecessor with unchanged geometry. Export from the live site before transferring notes to a separate preview origin.

## Lighting and photography

| Setup | Use |
| --- | --- |
| Catalog | Even illumination with cast shadows off for color records |
| Three-point | Offset key, weaker front fill and rear rim for an overall view |
| Rake left / Rake right | Matched keys at 8° elevation for checking shallow relief |
| Overhead | Steep illumination for overhangs and ledges |
| Rim light | Rear illumination for a profile against the dark background |

The light rig follows the camera. Azimuth is measured from the camera toward screen right. The sliders control key direction, key intensity, ambient, fill and rim. Shadows come from the key. Switch to Neutral matte to evaluate mesh relief without captured color or normal maps. Matcap, normals, wireframe and silhouette ignore scene lighting.

**Save PNG** captures the active view with no overlays at up to 3200 pixels on the long edge. **Lighting → Save raking pair** renders both directions in one image with identical framing and turntable angle, using neutral matte if selected and the scan texture otherwise. **Notes → Save annotated PNG** includes visible marks, lighting information, source fingerprint and scale information.

## Add records and supporting photographs

Keep original archival copies. Copy a self-contained GLB to `public/models/` and add a record to `public/specimens.json`. Add photographs under `public/images/`. Rebuild after catalog changes. Example schema:

```json
{
  "id": "MY-002",
  "title": "Specimen MY-002",
  "file": "models/my-002.glb",
  "description": "Observed surface scan; identification unconfirmed.",
  "provenance": "Documented collection location, at the intended public precision",
  "acquisition": "Collector, date and circumstances if documented",
  "measurements": "Verified physical measurements and method, or unknown",
  "scan": "Device, capture date, software and known defects",
  "observations": "Visible features only",
  "uncertainty": "Alternative interpretations and limitations",
  "images": [{"src":"images/my-002.jpg","caption":"Supporting view; date and scale if known"}]
}
```

Model URLs can use external HTTPS storage. Supporting image paths must be relative and on the same origin. Supporting images come from the catalog, not from the record editor. Metadata edits are local to the browser; they do not modify the published JSON. No precise locality, acquisition date, specimen size or taxonomic identification has been invented for TD-001.

## Current limitations

- Requires WebGL 2 and HTTPS or localhost. Static GLB 2.0 meshes must contain their own buffers and textures. Draco, Meshopt, KTX2, skeletal animation and morph targets are unsupported.
- Comparison uses two WebGL contexts and large scans can exceed available memory. On phones with bitmap resizing, texture dimensions for display and exports are capped at 4096 px or 2048 px on devices reporting at most 4 GB of memory, subject to GPU limits. Desktop uses original textures. The viewer reduces moving resolution under sustained load and supersamples the settled view within a pixel budget. Geometry stays intact.
- Original textures can retain shadows from photography. Lighting and clipping reveal only the captured surface. Rotation uses the bounding-box center except for the recorded MacDaddy surface centroid. No anatomical alignment or registration is inferred.
- Stored data is browser-local. Clearing site storage can remove markers, notes, poses and calibration. A different hostname or port uses separate storage.

## Validation

Run `npm test` and `npm run build`. Geometry and data tests fetch the catalog TD-001 and verify its checksum. Motion tests compare angular travel at different refresh rates, exercise interruption and camera transitions, and check caching and visibility behavior. Lighting tests check rig symmetry, control ranges and direction. Device frame rates depend on scan complexity, GPU and screen size.

## Rights

New application source: MIT (see LICENSE). Three.js: MIT (`licenses/three-MIT.txt`, also shipped in dist). TD-001 and specimen records remain the collection owner's data; this project grants no additional license to redistribute or scientifically identify the scan. Development packages retain their own licenses.

## Section plane and magnetic outline

In **Inspect**, enable **Section plane** for the active viewport. Select a world axis and move the plane through the scan. The offset is a percentage of the viewing radius. Flip reverses the visible side. Center returns the offset to zero. Clipping hides surface triangles without modifying the file or reconstructing internal anatomy.

In **Inspect**, choose **Magnetic outline** to freeze the rendered surface. Tap near successive edges and close the outline with three or more anchors. Adjust the snap radius, line width, color or fill. Undo reopens a closed path. Save PNG before leaving the editor. The outline is a 2D image annotation and is separate from 3D measurements.
