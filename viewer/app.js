import * as C from 'cesium';
import { createNswFiresSource } from './nswfires/source.js';
import { createQldFiresSource } from './qldfires/source.js';
import { createUsgsEarthquakeSource } from './earthquakes/source.js';

const byId = id => document.getElementById(id);
const detail = byId('detail');
async function start() {
  const earth = await C.TileMapServiceImageryProvider.fromUrl('./cesium/Assets/Textures/NaturalEarthII/');
  const viewer = new C.CesiumWidget('globe', {
    baseLayer: new C.ImageryLayer(earth), requestRenderMode: true,
    maximumRenderTimeChange: Infinity, skyBox: false, skyAtmosphere: false,
  });
  const scene = viewer.scene;
  scene.globe.depthTestAgainstTerrain = true;
  const position = C.Cartesian3.fromDegrees;
  const home = (lon, lat, height) => viewer.camera.setView({ destination: position(lon, lat, height) });
  byId('au').onclick = () => home(141, -28, 5400000);
  byId('world').onclick = () => home(153, -12, 15500000);
  byId('au').click();
  viewer.screenSpaceEventHandler.setInputAction(({position}) => {
    const item = scene.pick(position)?.id;
    if (typeof item === 'string') detail.textContent = item;
  }, C.ScreenSpaceEventType.LEFT_CLICK);

  const proxy = 'https://ichenney.com/api/fire/';
  const layers = [
    ['nsw', '#ff9d48', createNswFiresSource({fetchImpl: (_, opts) => fetch(proxy+'nsw', opts)})],
    ['qld', '#f682b0', createQldFiresSource({url: proxy+'qld'})],
    ['quake', '#63e4ff', createUsgsEarthquakeSource()],
  ].map(([key, hex, source]) => {
    const input = byId(key);
    const output = input.parentNode.querySelector('output');
    const color = C.Color.fromCssColorString(hex);
    const group = scene.primitives.add(new C.PrimitiveCollection());
    input.onchange = () => { group.show = input.checked; scene.requestRender(); };
    return async () => {
      group.removeAll();
      output.textContent = 'Loading…';
      try {
        const rows = await source.getSnapshot({signal: AbortSignal.timeout(16000)});
        const dots = group.add(new C.PointPrimitiveCollection());
        const lines = group.add(new C.PolylineCollection());
        for (const row of rows) {
          const id = row.title
            ? [row.title, row.category, row.pubDate || row.updatedIso].filter(Boolean).join(' · ')
            : ['M'+row.mag, row.place, row.time && new Date(row.time).toUTCString()].filter(Boolean).join(' · ');
          if (row.kind === 'polygon') {
            lines.add({id, positions: row.ring.map(([x,y]) => position(x,y,3000)),
              width: 3, material: C.Material.fromType('Color',{color})});
          } else {
            dots.add({id, position: position(row.lon,row.lat,3000), color,
              pixelSize: row.mag ? row.mag*2 : 10, outlineColor:C.Color.BLACK, outlineWidth:1});
          }
        }
        output.textContent = String(new Set(rows.map(row => row.stableId)).size);
      } catch {
        group.removeAll();
        output.textContent = 'Unavailable';
      }
      scene.requestRender();
    };
  });
  const refresh = byId('reload');
  refresh.onclick = async () => {
    refresh.disabled = true;
    detail.textContent = 'Outlines show reported areas. Feeds may be delayed or incomplete.';
    await Promise.all(layers.map(load => load()));
    refresh.disabled = false;
  };
  refresh.click();
}
start().catch(error => {
  detail.textContent = 'Could not load the globe. Check WebGL 2 support and reload.';
  console.error(error);
});
