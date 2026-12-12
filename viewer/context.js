import * as C from 'cesium';

// Use Cesium's clock and solar ephemeris. Ellipsoid terrain has no vertex
// normals, so derive the geodetic normal from the surface position.
function nightMaterial() {
  return new C.Material({
    fabric: {
      type: 'SolarBoundary',
      source: `
 czm_material czm_getMaterial(czm_materialInput inputData) {
   czm_material m = czm_getDefaultMaterial(inputData);
   vec3 surface = (czm_inverseView * vec4(-inputData.positionToEyeEC,1.0)).xyz;
   vec3 up = normalize(surface * vec3(1.,1.,1.0067395));
   float sun = dot(up,czm_sunDirectionWC);
   float edge = 1. - smoothstep(0.,max(fwidth(sun)*1.6,0.00001),abs(sun));
   m.diffuse = mix(vec3(.018,.04,.12),vec3(1.,.86,.50),edge);
   m.alpha = mix(.62*(1.-smoothstep(-.04,.04,sun)),.98,edge);
   return m;
 }`,
    },
  });
}
export function setupSun(widget) {
  const button = document.getElementById('sun');
  const caption = document.getElementById('sunTime');
  const { scene, clock } = widget;
  let material;
  function tick() {
    if (caption.hidden) return;
    const now = new Date();
    clock.currentTime = C.JulianDate.fromDate(now);
    caption.textContent =
      now.toISOString().slice(0, 16).replace('T', ' ') +
      ' UTC · Gold: solar horizon · Shade: night';
    scene.requestRender();
  }
  button.onclick = () => {
    const on = caption.hidden;
    button.setAttribute('aria-pressed', on);
    caption.hidden = !on;
    if (on) material ??= nightMaterial();
    scene.globe.material = on ? material : undefined;
    tick();
    scene.requestRender();
  };
  setInterval(tick, 60000);
  document.addEventListener('visibilitychange', tick);
}

export async function geography(scene, anchors) {
  const response = await fetch('./australia.json');
  if (!response.ok) throw Error('Place layer unavailable');
  const { coast, borders, towns } = await response.json();
  const group = scene.primitives.add(new C.PolylineCollection());
  for (const paths of [coast, borders]) {
    const color = C.Color.fromCssColorString(
      paths === coast ? '#bceaf599' : '#263a4cbb',
    );
    for (const path of paths) {
      const positions = C.Cartesian3.fromDegreesArrayHeights(
        path.flatMap(([x, y]) => [x, y, 500]),
      );
      // Subdivide long straight state borders to follow the ellipsoid.
      const curved = C.PolylinePipeline.generateCartesianArc({
        positions,
        granularity: C.Math.toRadians(0.45),
        height: 500,
      });
      group.add({
        positions: curved,
        width: paths === coast ? 1.3 : 1.6,
        material: C.Material.fromType('Color', { color }),
      });
    }
  }
  const labels = document.getElementById('places');
  const places = towns.map(([text, x, y]) => {
    const node = document.createElement('span');
    node.textContent = text;
    node.hidden = true;
    labels.append(node);
    return {
      node,
      point: C.Cartesian3.fromDegrees(x, y),
      width: 12 + text.length * 7,
    };
  });
  const occluder = new C.EllipsoidalOccluder(
    C.Ellipsoid.WGS84,
    scene.camera.positionWC,
  );
  const pixel = new C.Cartesian2();
  // Position labels only on rendered frames. Prioritise large places and
  // reserve screen space around each name before considering smaller towns.
  scene.postRender.addEventListener(() => {
    const h = scene.camera.positionCartographic.height;
    const limit =
      h > 10000000 ? 5 : h > 2500000 ? 20 : h > 1000000 ? 80 : places.length;
    occluder.cameraPosition = scene.camera.positionWC;
    const occupied = [];
    for (const point of anchors)
      if (scene.cartesianToCanvasCoordinates(point, pixel)) {
        occupied.push({ x: pixel.x - 9, end: pixel.x + 9, y: pixel.y - 9 });
      }
    const { clientWidth: w, clientHeight: height } = scene.canvas;
    for (const [i, place] of places.entries()) {
      const { node, point, width } = place;
      let visible = false;
      if (
        i < limit &&
        occluder.isPointVisible(point) &&
        scene.cartesianToCanvasCoordinates(point, pixel)
      ) {
        for (const [dx, dy] of [
          [-width / 2, 14],
          [12, -9],
          [-width - 12, -9],
          [-width / 2, -32],
        ]) {
          const x = Math.round(pixel.x + dx),
            y = Math.round(pixel.y + dy);
          if (
            x > 0 &&
            x + width < w &&
            y > 58 &&
            y < height - 56 &&
            !occupied.some(
              (r) => Math.abs(y - r.y) < 22 && x < r.end && x + width > r.x,
            )
          ) {
            visible = true;
            occupied.push({ x, y, end: x + width });
            node.style.transform = 'translate(' + x + 'px,' + y + 'px)';
            break;
          }
        }
      }
      if (node.hidden === visible) node.hidden = !visible;
    }
  });
  scene.requestRender();
  // A local reference even when zoomed beyond the raster's useful detail.
  let last, description;
  return (hit) => {
    if (last && C.Cartesian3.distanceSquared(last, hit) < 2500)
      return description;
    last = hit;
    let nearest,
      distance = Infinity;
    for (const place of places) {
      const d = C.Cartesian3.distanceSquared(place.point, hit);
      if (d < distance) {
        distance = d;
        nearest = place;
      }
    }
    description = '';
    if (distance < 300000 ** 2) {
      const line = new C.EllipsoidGeodesic(
        C.Cartographic.fromCartesian(nearest.point),
        C.Cartographic.fromCartesian(hit),
      );
      description =
        '~' +
        Math.round(line.surfaceDistance / 1000) +
        ' km from ' +
        nearest.node.textContent;
    }
    return description;
  };
}
