import { cpSync } from 'node:fs';
const copy = (from, to) => cpSync(from, 'dist-viewer/' + to, { recursive: true });
copy('viewer', '');
copy('LICENSE', 'LICENSE.txt');
copy('node_modules/cesium/Build/Cesium', 'cesium');
copy('node_modules/cesium/LICENSE.md', 'cesium/LICENSE.md');
copy('node_modules/cesium/ThirdParty.json', 'cesium/ThirdParty.json');
for (const layer of ['nswfires', 'qldfires', 'earthquakes']) {
  for (const file of ['source.js', 'model.js']) {
    copy('src/layers/' + layer + '/' + file, layer + '/' + file);
  }
}
copy('src/layers/earthquakes/snapshot.js', 'earthquakes/snapshot.js');
