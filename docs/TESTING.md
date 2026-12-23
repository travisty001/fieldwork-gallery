# Fieldwork release checks

## Automated checks

Run `npm ci`, `npm test`, and `npm run build` in a clean checkout. The test suite downloads the catalog TD-001 from R2 and verifies its SHA-256. Geometry tests stub bitmap decoding. Use a WebGL 2 browser to check the rendered scan.

The tests cover GLB validation, pose and record compatibility, calibrated measurements, camera framing, rotation, linked movement, light presets, and texture limits. For scan processing changes, also run `python3 tools/test_refinement.py` with the dependencies in the README.

## Browser checks

1. Load the gallery and confirm the default TD-001 rotates, its calibration appears, and the catalog matches `public/specimens.json`. Check for request and rendering errors.
2. Pause, orbit, zoom, fit, and resume. Check portrait and landscape sizes. Switch to both raking lights and verify the paired PNG uses identical framing.
3. Open Compare, choose a second specimen, and try linked and independent motion. Return to one view. Confirm labels and section controls follow the active view.
4. In a test browser profile, save a view and a marker, reload, and export the record. Check that import rejects an unrelated fingerprint. Preserve existing notes when testing.
5. Open a local GLB. Confirm a failed load leaves the displayed scan intact.

## Deployment checks

Verify the Actions run for the release commit. Fetch the published root and compare its script and stylesheet paths with the clean build. Confirm the catalog and scan requests work from the GitHub Pages origin. Check `drift.html`, `compare.html`, and `diagnostics/td-007.html` separately. The development proxy is absent on Pages.
