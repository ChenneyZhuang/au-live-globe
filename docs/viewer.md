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

## Data quality and map context

A valid empty response clears that source. A partial response replaces it with the usable records and counts skipped features. A failed request or invalid batch keeps the last accepted list, geometry and retrieval time. Earthquakes below M2.5 do not count as broken features. Reports without IDs use source, title, source timestamp and geometry for matching. An edit to any of these fields can clear the selection when no reliable ID exists.

**Day / night** is optional. Cesium computes the solar direction using the device clock. A gold line marks the geometric horizon on the ellipsoid. Dark shading indicates night, ignoring terrain, refraction and cloud. The UTC caption updates every minute. This layer has no relation to incident times.

The local Australian reference data in `viewer/australia.json` is derived from the [Natural Earth public domain dataset](https://www.naturalearthdata.com/about/terms-of-use/). The [source GeoJSON](https://github.com/nvkelso/natural-earth-vector/tree/master/geojson) layers are 10m coastlines, 50m admin-1 state/province lines and 10m populated places (simple). Coordinates are rounded to three decimals, small islands omitted, coast simplified, and Australian places ordered by population for label priority. The distance readout uses a nearby place from this limited set and the centre of the map. Boundaries and labels provide regional context only.
