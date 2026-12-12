import * as C from 'cesium';
import { createNswFiresSource } from './nswfires/source.js';
import { createQldFiresSource } from './qldfires/source.js';
import { createUsgsEarthquakeSource } from './earthquakes/source.js';

const byId = (id) => document.getElementById(id);
const detail = byId('detail');
const reports = byId('reports');
const refresh = byId('reload');
const help =
  'Select a marker or outline for its source time, or find a report below.';
const position = C.Cartesian3.fromDegrees;
const clock = new Intl.DateTimeFormat('en-AU', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function description(row) {
  const parts = row.kind
    ? [row.title, row.category, row.pubDate || row.updatedIso]
    : ['M' + row.mag, row.place, row.time && new Date(row.time).toUTCString()];
  return parts.filter(Boolean).join(' · ');
}

function buildLayer(rows, color) {
  const group = new C.PrimitiveCollection();
  const dots = group.add(new C.PointPrimitiveCollection());
  const lines = group.add(new C.PolylineCollection());
  const entries = new Map();
  for (const row of rows) {
    const id = row.stableId;
    const entry = entries.get(id) || { text: description(row), parts: [] };
    entries.set(id, entry);
    if (row.kind === 'polygon') {
      const positions = row.ring.map(([x, y]) => position(x, y, 3000));
      if (!C.Cartesian3.equals(positions[0], positions.at(-1)))
        positions.push(positions[0]);
      entry.parts.push(
        lines.add({
          id: entry,
          positions,
          width: 3,
          material: C.Material.fromType('Color', { color }),
        }),
      );
      entry.point ||= row.ring[0];
    } else {
      entry.point = [row.lon, row.lat];
      entry.parts.push(
        dots.add({
          id: entry,
          position: position(row.lon, row.lat, 3000),
          color,
          pixelSize: Math.max(10, (row.mag || 0) * 2),
          outlineColor: C.Color.BLACK,
          outlineWidth: 1,
        }),
      );
    }
  }
  return { group, entries };
}

async function start() {
  const earth = await C.TileMapServiceImageryProvider.fromUrl(
    './cesium/Assets/Textures/NaturalEarthII/',
  );
  const viewer = new C.CesiumWidget('globe', {
    baseLayer: new C.ImageryLayer(earth),
    requestRenderMode: true,
    maximumRenderTimeChange: Infinity,
    skyBox: false,
    skyAtmosphere: false,
  });
  const scene = viewer.scene;
  scene.backgroundColor = C.Color.fromCssColorString('#030911');
  scene.globe.depthTestAgainstTerrain = true;
  const home = (lon, lat, height) =>
    viewer.camera.setView({ destination: position(lon, lat, height) });
  let selected;
  function choose(item) {
    for (const entry of [selected, item]) {
      if (!entry) continue;
      const active = entry === item;
      for (const part of entry.parts) {
        if (part.material) part.width = active ? 6 : 3;
        else {
          part.outlineColor = active ? C.Color.WHITE : C.Color.BLACK;
          part.outlineWidth = active ? 3 : 1;
        }
      }
    }
    selected = item;
    reports.selectedIndex = item?.index || 0;
    detail.textContent = item
      ? [item.name, item.text, item.stale && 'Previous snapshot']
          .filter(Boolean)
          .join(' · ')
      : help;
    scene.requestRender();
  }
  byId('au').onclick = () => {
    choose();
    home(141, -28, 5400000);
  };
  byId('world').onclick = () => {
    choose();
    home(153, -12, 15500000);
  };
  byId('au').click();
  viewer.screenSpaceEventHandler.setInputAction(({ position }) => {
    const item = scene.pick(position, 9, 9)?.id;
    choose(item?.parts ? item : undefined);
  }, C.ScreenSpaceEventType.LEFT_CLICK);

  const proxy = 'https://ichenney.com/api/fire/';
  const layers = [
    [
      'nsw',
      'NSW',
      '#ff9d48',
      createNswFiresSource({
        fetchImpl: (_, opts) => fetch(proxy + 'nsw', opts),
      }),
    ],
    ['qld', 'QLD', '#f682b0', createQldFiresSource({ url: proxy + 'qld' })],
    ['quake', 'USGS · 24h', '#63e4ff', createUsgsEarthquakeSource()],
  ].map(([key, name, hex, source]) => {
    const input = byId(key);
    const output = input.parentNode.querySelector('output');
    const status = input.parentNode.querySelector('small');
    const color = C.Color.fromCssColorString(hex);
    const layer = { name, input };
    input.onchange = () => {
      if (layer.data) layer.data.group.show = input.checked;
      rebuild();
    };
    layer.load = async () => {
      status.textContent = 'Loading…';
      try {
        const rows = await source.getSnapshot({
          signal: AbortSignal.timeout(16000),
        });
        const next = buildLayer(rows, color);
        next.group.show = input.checked;
        scene.primitives.add(next.group);
        if (layer.data) {
          if (selected?.name === layer.name) choose();
          scene.primitives.remove(layer.data.group);
        }
        layer.data = next;
        layer.time = clock.format(new Date());
        layer.stale = false;
        delete status.dataset.error;
        status.textContent =
          'Retrieved ' + layer.time + (key === 'quake' ? ' · Past 24h' : '');
        output.textContent = String(next.entries.size);
      } catch {
        layer.stale = true;
        status.dataset.error = '';
        status.textContent = layer.data
          ? 'Refresh failed · showing ' + layer.time
          : 'Unavailable · try Refresh';
      }
      rebuild();
    };
    return layer;
  });
  let items;
  function rebuild() {
    items = [undefined];
    reports.replaceChildren(new Option('Find a report…', ''));
    for (const layer of layers) {
      if (!layer.input.checked || !layer.data?.entries.size) continue;
      const group = document.createElement('optgroup');
      group.label = layer.name;
      for (const item of layer.data.entries.values()) {
        item.name = layer.name;
        item.stale = layer.stale;
        item.index = items.push(item) - 1;
        group.append(new Option(item.text, String(item.index)));
      }
      reports.append(group);
    }
    reports.disabled = items.length === 1;
    choose(items.includes(selected) ? selected : undefined);
  }
  reports.onchange = () => {
    const item = items[reports.selectedIndex];
    choose(item);
    if (item) home(item.point[0], item.point[1], 600000);
  };
  refresh.onclick = async () => {
    refresh.disabled = true;
    await Promise.all(layers.map((layer) => layer.load()));
    refresh.disabled = false;
  };
  await refresh.onclick();
}
start().catch((error) => {
  detail.textContent =
    'Could not load the globe. Check WebGL 2 support and reload.';
  console.error(error);
});
