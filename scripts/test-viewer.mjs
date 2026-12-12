import assert from 'node:assert/strict';
import test from 'node:test';
import {
  readBatch,
  snapshot,
  sources,
  geometry,
} from '../dist-viewer/reports.js';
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
for (const state of [nsw, qld]) {
  const report = (time, id) => ({
    properties:
      state === nsw
        ? { title: 'Same place', pubDate: time, guid: id && '/incidents/' + id }
        : {
            WarningTitle: 'Same place',
            ItemDateTimeLocal_ISO: time,
            UniqueID: id,
          },
    geometry: point(151),
  });
  test(
    state.key + ' distinguishes times without IDs, tracks official updates',
    () => {
      const reports = [report('Monday'), report('Tuesday')];
      const items = snapshot(state, feed(...reports));
      assert.equal(items.length, 2);
      assert.notEqual(items[0].key, items[1].key);
      assert.deepEqual(
        snapshot(state, feed(...reports.reverse())).map((r) => r.key),
        items.map((r) => r.key).reverse(),
      );
      assert.equal(
        snapshot(state, feed(report('Monday', '12')))[0].key,
        snapshot(state, feed(report('Tuesday', '12')))[0].key,
      );
    },
  );
  test(
    state.key + ' isolates broken geometry, rejects unusable batches',
    () => {
      const broken = { geometry: null };
      const entries = readBatch(
        state,
        feed(report('Monday'), broken, { geometry: point(240) }),
      );
      assert.equal(entries.items.length, 1);
      assert.equal(entries.skipped, 2);
      assert.throws(() => snapshot(state, feed(broken)), /Invalid/);
      assert.throws(() => snapshot(state, {}), /Invalid/);
    },
  );
}
test('QLD publication time fallback and multi-part identity survive order changes', () => {
  const polygon = (x) => [
    [
      [x, -24],
      [x + 1, -24],
      [x, -25],
      [x, -24],
    ],
  ];
  const warning = (time, xs) => ({
    properties: { WarningTitle: 'Bay', PublishDateLocal_ISO: time },
    geometry: { type: 'MultiPolygon', coordinates: xs.map(polygon) },
  });
  const [first, second] = snapshot(
    qld,
    feed(warning('Monday', [142, 144]), warning('Tuesday', [142, 144])),
  );
  assert.notEqual(first.key, second.key);
  assert.equal(first.areas, 2);
  assert.equal(
    first.key,
    snapshot(qld, feed(warning('Monday', [144, 142])))[0].key,
  );
});
test('USGS magnitude filtering and a corrupt feature have separate counts', () => {
  const quake = (mag) => ({
    geometry: point(151),
    properties: { mag, time: 1 },
  });
  const { items, skipped } = readBatch(
    usgs,
    feed(quake(2), quake(3), { geometry: null }),
  );
  assert.equal(items.length, 1);
  assert.equal(skipped, 1);
});
