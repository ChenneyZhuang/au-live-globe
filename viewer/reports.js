import { normalizeNswFiresSnapshot } from './nswfires/model.js';
import { normalizeQldFiresSnapshot } from './qldfires/model.js';
import { normalizeEarthquakeSnapshot } from './earthquakes/snapshot.js';

export const sources = [
  {
    key: 'nsw',
    name: 'NSW RFS',
    color: '#ff9d48',
    url: 'https://ichenney.com/api/fire/nsw',
    normalize: normalizeNswFiresSnapshot,
    official: 'https://www.rfs.nsw.gov.au/fire-information/fires-near-me',
  },
  {
    key: 'qld',
    name: 'QLD · QFD',
    color: '#f682b0',
    url: 'https://ichenney.com/api/fire/qld',
    normalize: normalizeQldFiresSnapshot,
    official: 'https://www.fire.qld.gov.au/',
  },
  {
    key: 'quake',
    name: 'USGS',
    color: '#63e4ff',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson',
    normalize: normalizeEarthquakeSnapshot,
    official: 'https://earthquake.usgs.gov/earthquakes/map/',
  },
];
export const fold = (value) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const coord = ([x, y]) =>
  Number.isFinite(x) &&
  Number.isFinite(y) &&
  Math.abs(x) <= 180 &&
  Math.abs(y) <= 90;
const location = ([x, y]) => y.toFixed(4) + ', ' + x.toFixed(4);
function field(description, name) {
  return String(description || '')
    .split(/<br\s*\/?>/i)
    .map((s) => s.trim())
    .find((s) => s.startsWith(name + ':'))
    ?.slice(name.length + 1)
    .trim();
}
export function snapshot(source, json) {
  return readBatch(source, json).items;
}

function coordinates(row) {
  return row.kind === 'polygon' ? row.ring : [[row.lon, row.lat]];
}

function validRows(source, feature) {
  try {
    const rows = source.normalize({
      type: 'FeatureCollection',
      features: [feature],
    });
    if (!rows || (!rows.length && source.key !== 'quake')) return null;
    for (const row of rows) {
      const coords = coordinates(row);
      if (!coords.every((pair) => Array.isArray(pair) && coord(pair)))
        return null;
      if (
        row.kind === 'polygon' &&
        new Set(coords.map(([x, y]) => x + ',' + y)).size < 3
      )
        return null;
      if (
        [row.pubDate, row.updatedIso].some(
          (t) => t != null && typeof t !== 'string',
        )
      )
        return null;
    }
    return rows;
  } catch {
    // Malformed nested geometry can throw inside an agency normalizer.
    return null;
  }
}

export function readBatch(source, json) {
  const quake = source.key === 'quake';
  if (
    !Array.isArray(json?.features) ||
    (!quake && json.type !== 'FeatureCollection')
  )
    throw Error('Invalid feed');
  const entries = new Map();
  let skipped = 0;
  for (const feature of json.features) {
    const rows = validRows(source, feature);
    if (!rows) {
      skipped++;
      continue;
    }
    // Valid sub-threshold earthquakes are filtered, not corrupt.
    if (!rows.length) continue;
    const first = rows[0];
    const id = quake
      ? first.usgsId
      : first.stableId.includes('|')
        ? null
        : first.stableId;
    const stamp = quake ? first.time : first.pubDate || first.updatedIso;
    const key = JSON.stringify([
      source.key,
      id || [
        first.title,
        stamp,
        rows
          .map(coordinates)
          .map((c) => JSON.stringify(c))
          .sort(),
      ],
    ]);
    if (quake && entries.has(key)) {
      skipped++;
      continue;
    }
    for (const row of rows) {
      const coords = coordinates(row);
      let item = entries.get(key);
      if (!item) {
        const area =
          source.key === 'nsw' ? field(row.description, 'COUNCIL AREA') : '';
        const place =
          source.key === 'nsw' ? field(row.description, 'LOCATION') : '';
        const title = quake
          ? 'M' + row.mag + ' · ' + (row.place || 'Unknown place')
          : row.title;
        const time = quake
          ? row.time == null
            ? ''
            : new Date(row.time).toUTCString()
          : row.pubDate || row.updatedIso;
        const eventLink = quake && /^[a-z0-9_-]+$/i.test(id || '');
        item = {
          key,
          source,
          title,
          time: time || 'Not supplied',
          category: row.category,
          area,
          place,
          ref: id ? '#' + id : location(coords[0]),
          link: eventLink
            ? 'https://earthquake.usgs.gov/earthquakes/eventpage/' + id
            : source.official,
          linkLabel: eventLink ? 'USGS event' : source.name + ' website',
          rows: [],
          points: [],
          areas: 0,
        };
        item.search = fold(
          [source.name, title, row.category, area, place, item.ref].join(' '),
        );
        entries.set(key, item);
      }
      item.rows.push(row);
      if (row.kind === 'polygon') item.areas++;
      else item.points.push(coords[0]);
    }
  }
  if (skipped && skipped === json.features.length) throw Error('Invalid batch');
  return { items: [...entries.values()], skipped };
}
export function geometry(item) {
  if (item.source.key === 'quake') {
    const depth = item.rows[0].depthKm;
    return (
      'Epicentre (lat, lon) · ' +
      location(item.points[0]) +
      (depth == null ? '' : ' · Depth ' + depth + ' km')
    );
  }
  const parts = [];
  if (item.areas)
    parts.push(
      item.areas +
        (item.source.key === 'qld' ? ' warning' : ' incident') +
        ' outline' +
        (item.areas > 1 ? 's' : ''),
    );
  if (item.points.length)
    parts.push(
      'Reported location (lat, lon) · ' +
        location(item.points[0]) +
        (item.points.length > 1
          ? ' + ' + (item.points.length - 1) + ' more'
          : ''),
    );
  return parts.join(' · ') + '. These do not confirm a fire location.';
}
