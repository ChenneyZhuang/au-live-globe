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
  const quake = source.key === 'quake';
  if (
    !Array.isArray(json?.features) ||
    (!quake && json.type !== 'FeatureCollection')
  )
    throw Error('Invalid feed');
  const entries = new Map();
  // Keep the boundaries between features even when agency IDs are missing.
  const batches = quake
    ? [source.normalize(json)]
    : json.features.map((feature) =>
        source.normalize({ type: json.type, features: [feature] }),
      );
  for (const rows of batches) {
    if (!rows || (!quake && !rows.length)) throw Error('Invalid feature');
    for (const row of rows) {
      const coords = row.kind === 'polygon' ? row.ring : [[row.lon, row.lat]];
      if (!coords.every(coord)) throw Error('Invalid position');
      const id = quake
        ? row.usgsId
        : row.stableId.includes('|')
          ? null
          : row.stableId;
      const key = JSON.stringify([
        source.key,
        id || [
          row.title,
          row.time,
          quake ? coords : rows.map((r) => r.ring || [r.lon, r.lat]),
        ],
      ]);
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
  return [...entries.values()];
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
