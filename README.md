# FossMod · FieldWork HOM

[Open the workstation](https://travisty001.github.io/fieldwork-gallery/) to inspect and compare 3D specimens. The hosted catalog uses external model storage. A local GLB can also be opened in the browser.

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

The development server prints its URL. The build writes to `dist/`. Serve it over HTTP or HTTPS so the browser can fetch assets. Catalog models require access to their host.

## GitHub Pages publishing

This separate repository deploys automatically from `main` using `.github/workflows/pages.yml`: GitHub Actions installs exact locked dependencies, runs tests, builds the relative-path static site, and deploys `dist/` over HTTPS. The original `specimen-gallery` repository is not modified. Updates should be committed and pushed to this repository. No files or models are uploaded by visitors using the browser-only `Open GLB` control.

## Examine a scan

- Choose a catalog entry or use **Open GLB**. Local GLBs are read inside the browser and never uploaded.
- Drag to orbit; wheel/pinch to zoom; right-drag or two fingers to pan. View buttons use the model's coordinate axes, not anatomical directions.
- **Rotate** turns the specimen around the center of its axis-aligned geometry bounding box. Speed and CW/CCW are adjustable. Orthographic projection removes perspective depth scaling. The object's outline can still naturally change as different sides face the camera.
- **Studio / Raking / Cross-light / Silhouette / Flat** are always visible. Adjust azimuth, elevation, key strength, ambient and opposing fill. Lighting is shared between both views.
- **Original texture / Neutral matte / Surface normals / Wireframe** changes display materials, never stored geometry. Silhouette uses a dark unlit material on a light background. Flat uses ambient illumination; it is not a photometric reconstruction.
- **Compare two** opens B. Select a catalog entry or another local GLB there. Link views to match camera angles, normalized pan/zoom and rotation; unlink to examine independently. Both models fit their own viewport: this is NOT a shared physical-size comparison.
- **Place marker** pauses rotation and disables orbit while placing. Tap the surface, enter a neutral label and observation. Edit from the numbered marker or notebook. Remove from the notebook. Use **Navigate** to orbit again.
- **Measure**: tap two surface points in the same view. Blue lines connect those original-scene coordinates; lines remain visible through the specimen. Distances are straight-line chords, not geodesic surface distances. They use model units until calibrated.
- To calibrate, enter a verified number of millimetres per original model unit AND a source. For example, if a verified physical span is L mm and its corresponding model span is D model units, use L/D. Do not use an estimated species size as calibration. Clear the factor to restore unknown scale.
- Save edited metadata with **Save record locally**. Export JSON for backup or transfer. Import replaces the current record after confirmation and only accepts the exact same GLB SHA-256 fingerprint. A re-exported or edited GLB needs a new record even if it looks similar.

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

- Requires WebGL 2 and HTTPS/localhost. This environment's preview Chrome explicitly disabled WebGL, so GPU appearance, live picking, synchronized interaction, fullscreen and real Android gestures still need device acceptance testing. See `docs/TESTING.md` for precisely what passed.
- Supports self-contained GLB 2.0 static meshes. Draco, Meshopt, KTX2, external sidecars, skeletal animation and morph targets are rejected with clear errors. No scan is converted or compressed automatically.
- Two comparison views use two GPU contexts and load assets separately. Large meshes/textures can exhaust mobile memory; there is no decimation or texture downsampling. Pixel ratio is capped at 1.5. The included original is about 34 MB.
- Lighting uses real directional lights and surface normals, without cast-shadow maps or ambient occlusion. Baked texture lighting cannot be removed. Extremely metallic materials may look dark without an environment map; use neutral matte for shape inspection.
- Rotation uses bounding-box center, not center of mass. Props/stands are included in that bound. No automatic stand removal, anatomical reorientation, mesh registration or alignment is attempted.
- Notes and calibration are browser-local and shared for the same exact file in both views. Export JSON before clearing browser data. No multi-user collaboration or cloud persistence.
- The record editor requires pressing Save. Switching the working specimen before saving discards unsaved form edits. Marker/measurement edits save immediately.
- Surface markers remain in original GLB scene coordinates. Back-facing markers are hidden using ray tests with a small numerical tolerance. Hundreds of markers can reduce rendering speed.
- Measurements inherit scan distortion, calibration and picking error. No error bars are calculated. Displayed significant figures are numerical formatting, not a claim of scientific accuracy.
- Supporting image display is available, but image upload, catalog authoring UI, slicing, mesh editing, Gaussian splats and side-by-side physical scale normalization are not included.

## Architecture and validation

Read `docs/ARCHITECTURE.md`, `docs/SOURCE_REVIEW.md`, and `docs/TESTING.md`. Ten automated checks cover the actual model's geometry parsing, data validation, coordinate round trips, centered rotation and orthographic scale invariance. The build is included and does not need a toolchain to serve.

## Rights

New application source: MIT (see LICENSE). Three.js: MIT (`licenses/three-MIT.txt`, also shipped in dist). TD-001 and specimen records remain the collection owner's data; this project grants no additional license to redistribute or scientifically identify the scan. Development packages retain their own licenses.

## Section plane and magnetic outline

In **Light & surface**, enable **Section plane** for the active viewport. Select a world axis and move the plane through the scan. The offset is a percentage of the viewing radius. Flip reverses the visible side. Center returns the offset to zero. Clipping hides surface triangles without modifying the file or reconstructing internal anatomy.

In **Specimen record**, choose **Magnetic outline** to freeze the rendered surface. Tap near successive edges and close the outline with three or more anchors. Adjust the snap radius, line width, color or fill. Undo reopens a closed path. Save PNG before leaving the editor. The outline is a 2D image annotation and is separate from 3D measurements.
