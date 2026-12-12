import assert from 'node:assert/strict';
import test from 'node:test';
import { snapshot, sources, geometry } from '../dist-viewer/reports.js';
const [nsw, qld, usgs] = sources;
const point = (x) => ({ type: 'Point', coordinates: [x, -32] });
const feed = (...features) => ({ type: 'FeatureCollection', features });
const incident = (x) => ({
  properties: { title: 'Same', pubDate: '12/12/2026' },
  geometry: point(x),
});
test('same titles without IDs stay distinct and survive reordering', () => {
  const keys = (rows) => snapshot(nsw, feed(...rows)).map((i) => i.key);
  const rows = [incident(151), incident(150)];
  assert.equal(new Set(keys(rows)).size, 2);
  assert.deepEqual(keys(rows), keys(rows.reverse()).reverse());
});
test('one incident may have points and multiple outlines', () => {
  const polygon = {
    type: 'Polygon',
    coordinates: [
      [
        [151, -32],
        [151, -33],
        [152, -33],
        [151, -32],
      ],
    ],
  };
  const feature = {
    properties: { guid: '/incidents/2', title: 'Demo' },
    geometry: {
      type: 'GeometryCollection',
      geometries: [point(151), polygon, polygon],
    },
  };
  const items = snapshot(nsw, feed(feature));
  assert.equal(items.length, 1);
  assert.match(geometry(items[0]), /2 incident outlines.*Reported location/);
  assert.notEqual(
    items[0].key,
    snapshot(qld, feed({ geometry: polygon, properties: { UniqueID: '2' } }))[0]
      .key,
  );
});
test('reject malformed batches, accept empty feeds, preserve magnitude boundary', () => {
  for (const s of sources) {
    assert.deepEqual(snapshot(s, feed()), []);
    assert.throws(() => snapshot(s, feed(incident(181))));
  }
  const quake = (mag) => ({
    geometry: point(143),
    properties: { mag, time: 0 },
  });
  const [item, ...rest] = snapshot(usgs, feed(quake(2.4), quake(2.5)));
  assert.equal(rest.length, 0);
  assert.match(item.time, /1970/);
  assert.equal(item.link, usgs.official);
});
