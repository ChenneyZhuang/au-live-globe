import * as C from 'cesium';
const position = C.Cartesian3.fromDegrees;

function buildLayer(items) {
  const group = new C.PrimitiveCollection();
  const dots = group.add(new C.PointPrimitiveCollection());
  const lines = group.add(new C.PolylineCollection());
  const entries = items.map((item) => {
    const color = C.Color.fromCssColorString(item.source.color);
    const parts = [],
      positions = [];
    for (const row of item.rows) {
      if (row.kind === 'polygon') {
        const ring = row.ring.map(([x, y]) => position(x, y, 3000));
        if (!C.Cartesian3.equals(ring[0], ring.at(-1))) ring.push(ring[0]);
        for (const point of ring) positions.push(point);
        parts.push(
          lines.add({
            id: item,
            positions: ring,
            width: 3,
            material: C.Material.fromType('Color', { color }),
          }),
        );
      } else {
        const point = position(row.lon, row.lat, 3000);
        positions.push(point);
        parts.push(
          dots.add({
            id: item,
            position: point,
            color,
            pixelSize: Math.max(11, (row.mag || 0) * 2),
            outlineColor: C.Color.BLACK,
            outlineWidth: 1,
          }),
        );
      }
    }
    return { item, parts, bounds: C.BoundingSphere.fromPoints(positions) };
  });
  return { group, entries };
}
export async function createMap(pick, fail) {
  const earth = await C.TileMapServiceImageryProvider.fromUrl(
    './cesium/Assets/Textures/NaturalEarthII/',
  );
  const widget = new C.CesiumWidget('globe', {
    baseLayer: new C.ImageryLayer(earth),
    requestRenderMode: true,
    maximumRenderTimeChange: Infinity,
    skyBox: false,
    skyAtmosphere: false,
    showRenderLoopErrors: false,
  });
  const { scene, camera } = widget;
  scene.renderError.addEventListener(fail);
  scene.canvas.addEventListener('webglcontextlost', fail);
  scene.backgroundColor = C.Color.fromCssColorString('#030911');
  scene.globe.depthTestAgainstTerrain = true;
  const layers = new Map();
  function home(world) {
    camera.setView({
      destination: world
        ? position(153, -12, 15500000)
        : position(141, -28, 5400000),
    });
  }
  home(false);
  widget.screenSpaceEventHandler.setInputAction(({ position: pixel }) => {
    const hit = scene.pick(pixel, 13, 13)?.id;
    const hits = new Set();
    if (hit?.rows) hits.add(hit);
    // Project only on click. Cesium can batch coincident points in one pick.
    const occluder = new C.EllipsoidalOccluder(
      C.Ellipsoid.WGS84,
      camera.positionWC,
    );
    for (const { entries } of layers.values())
      for (const { item, parts } of entries) {
        for (const part of parts) {
          if (
            !part.show ||
            part.material ||
            !occluder.isPointVisible(part.position)
          )
            continue;
          const xy = scene.cartesianToCanvasCoordinates(part.position);
          if (xy && C.Cartesian2.distance(pixel, xy) <= 14) hits.add(item);
        }
      }
    pick([...hits]);
  }, C.ScreenSpaceEventType.LEFT_CLICK);
  return {
    home,
    sync(sources, visible, selected) {
      for (const source of sources) {
        let layer = layers.get(source);
        if (layer?.items !== source.items) {
          if (layer) scene.primitives.remove(layer.group);
          layer = buildLayer(source.items);
          layer.items = source.items;
          layers.set(source, layer);
          scene.primitives.add(layer.group);
        }
        for (const entry of layer.entries) {
          const active = entry.item === selected;
          const show = visible.has(entry.item);
          if (entry.show === show && entry.active === active) continue;
          entry.show = show;
          entry.active = active;
          for (const part of entry.parts) {
            part.show = show;
            if (part.material) part.width = active ? 6 : 3;
            else {
              part.outlineColor = active ? C.Color.WHITE : C.Color.BLACK;
              part.outlineWidth = active ? 3 : 1;
            }
          }
        }
      }
      scene.requestRender();
    },
    locate(item) {
      const { bounds } = layers
        .get(item.source)
        .entries.find((e) => e.item === item);
      widget.resize();
      const half = Math.min(
        camera.frustum.fovy / 2,
        Math.atan(
          Math.tan(camera.frustum.fovy / 2) * camera.frustum.aspectRatio,
        ),
      );
      const range = Math.max(
        item.areas ? 25000 : 350000,
        (1.3 * bounds.radius) / Math.sin(half),
      );
      camera.viewBoundingSphere(
        bounds,
        new C.HeadingPitchRange(0, -Math.PI / 2, range),
      );
      camera.lookAtTransform(C.Matrix4.IDENTITY);
      scene.requestRender();
    },
  };
}
