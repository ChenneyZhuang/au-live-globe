# AU Live Globe browser edition

Run `node scripts/preview-viewer.mjs` from the repository root after installing the locked dependencies. Open http://127.0.0.1:8464/ and restart the command after edits. This builds the Pages directory and serves only on loopback. The preview substitutes local paths in the response for two fixed state feeds because the public proxy allows the GitHub Pages origin. Published files retain the public URLs. USGS is requested directly.

Search for a place, NSW council, postcode (where supplied), or agency ID. Terms match report fields, not a geocoder. Uncheck sources to filter both the list and globe. Enter in search focuses the first match. Enter again opens it. Click overlapping markers to narrow the list, then choose a report. Use All matches to leave this subset. Australia and World reset the camera and clear selection without changing filters.

State times are shown as supplied, without guessing missing offsets. The retrieval clock uses UTC. The viewer marks a snapshot after 15 minutes without a successful fetch or immediately on refresh failure. This is a display policy, not an agency expiry time. State feeds can already be cached for ten minutes. Use official sources for warnings.

## Local checks

```sh
node scripts/build-viewer.mjs
node --test scripts/test-viewer.mjs src/layers/nswfires/model.test.mjs src/layers/qldfires/model.test.mjs src/layers/earthquakes/ownership.test.mjs
node scripts/qa-viewer.mjs
```

The browser check needs Google Chrome. It uses synthetic responses, an ephemeral loopback port and software WebGL. The frame callback reading is a diagnostic, not GPU throughput. Pages publishes dist-viewer only. Local QA and screenshots are outside that directory.
