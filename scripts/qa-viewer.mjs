import assert from 'node:assert/strict';
import { once } from 'node:events';
import puppeteer from 'puppeteer';
import { preview } from './preview-viewer.mjs';

const collection = (...features) => ({ type: 'FeatureCollection', features });
const point = (x, y) => ({ type: 'Point', coordinates: [x, y] });
const incident = (id, x = 151) => ({
  properties: {
    guid: id && '/incidents/' + id,
    title: 'North Bay',
    category: 'Advice',
    pubDate: '12/12/2026 1:00 PM',
    description: 'LOCATION: North Bay 2222 <br />COUNCIL AREA: Valley',
    link: 'javascript:alert(0)',
  },
  geometry: point(x, -32),
});
const ring = (x) => [
  [x, -24],
  [x + 1, -24],
  [x + 1, -25],
  [x, -24],
];
const warning = {
  properties: {
    UniqueID: '1',
    WarningTitle: 'East Hill',
    WarningLevel: 'Advice',
    ItemDateTimeLocal_ISO: '2026-12-12T14:00:00',
  },
  geometry: { type: 'MultiPolygon', coordinates: [[ring(145)], [ring(149)]] },
};
const data = {
  nsw: collection(
    incident(1),
    incident(2),
    incident(null, 147),
    incident(null, 148),
  ),
  qld: collection(warning),
  quake: collection({
    id: 'abc123',
    geometry: point(142, -20),
    properties: { mag: 3, time: 1000, place: 'Café Island' },
  }),
};
const server = preview(0);
await once(server, 'listening');
const browser = await puppeteer.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader'],
});
try {
  const errors = [];
  const p = await browser.newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errors.push(e.message));
  let fail = false,
    release;
  const delay = new Promise((resolve) => {
    release = resolve;
  });
  await p.setRequestInterception(true);
  p.on('request', async (r) => {
    const url = new URL(r.url());
    if (url.pathname === '/cesium/index.js') await delay;
    const key =
      url.hostname === 'earthquake.usgs.gov'
        ? 'quake'
        : url.pathname.startsWith('/api/fire/')
          ? url.pathname.split('/').pop()
          : null;
    if (!key) return r.continue();
    return r.respond({
      status: fail && key === 'qld' ? 503 : 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify(data[key]),
    });
  });
  const open = async (width) => {
    await p.setViewport({
      width,
      height: 844,
      isMobile: width < 741,
      hasTouch: width < 741,
    });
    await p.goto('http://127.0.0.1:' + server.address().port + '/', {
      waitUntil: 'domcontentloaded',
    });
    await p.waitForSelector('#reload:enabled');
    assert(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector('section').scrollWidth <=
            document.querySelector('section').clientWidth,
      ),
    );
  };
  const read = (s) => p.$eval(s, (e) => e.innerText);
  const click = (s) => p.click(s);
  const reload = async () => {
    await click('#reload');
    await p.waitForSelector('#reload:enabled');
  };
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  await open(1280);
  assert.match(await read('#count'), /^6 /);
  assert(await p.$('#showMap:disabled'));
  await p.type('#search', 'valley 2222');
  await p.keyboard.press('Enter');
  await p.keyboard.press('Enter');
  assert.match(await read('#detail'), /#1/);
  assert.match(
    await p.$eval('#detail a', (e) => e.href),
    /^https:\/\/www.rfs.nsw.gov.au\//,
  );
  release();
  await p.waitForSelector('#showMap:enabled');
  await click('#detail button');
  await p.focus('#reports button');
  await p.evaluate(() => document.querySelector('#reload').click());
  await p.waitForSelector('#reload:enabled');
  assert.equal(
    await p.evaluate(() =>
      document.activeElement.textContent.startsWith('North Bay'),
    ),
    true,
  );
  await pause(700);
  const rect = await (await p.$('canvas')).boundingBox();
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2;
  await p.mouse.click(x, y);
  await pause(350);
  assert.match(await read('#count'), /^2 NEARBY/i, errors.join(','));
  await click('#reports button:nth-child(2)');
  assert.match(await read('#detail'), /#2/);
  await click('#nsw');
  assert(await p.$('#detail[hidden]'));
  await click('#reset');
  await p.type('#search', 'hill');
  await click('#reports button');
  assert.match(await read('#detail'), /2 warning outlines/);
  await pause(500);
  const canvas = await p.$('canvas');
  const before = await canvas.screenshot();
  fail = true;
  await reload();
  assert.match(await read('#detail'), /Previous snapshot/);
  fail = false;
  await reload();
  await pause(500);
  assert.match(await read('#detail'), /East Hill/);
  assert.doesNotMatch(await read('#detail'), /Previous/);
  assert.deepEqual(
    Buffer.compare(before, await canvas.screenshot()),
    0,
    'view changed after refresh',
  );
  const warningTime = await read('#detail');
  const bad = { geometry: null };
  data.qld = collection(bad);
  await reload();
  assert.match(await read('#detail'), /Invalid data.*Previous snapshot/);
  assert.equal(
    (await read('#detail')).match(/Retrieved .*/)[0],
    warningTime.match(/Retrieved .*/)[0],
  );
  data.qld = collection(bad, warning);
  await reload();
  assert.match(await read('#detail'), /Partial data · 1 skipped/);
  assert.match(await read('label:has(#qld)'), /1 skipped/);
  assert.doesNotMatch(await read('#detail'), /Previous snapshot/);
  await click('#detail button');
  await click('#sun');
  assert.match(await read('#sunTime'), /UTC.*solar horizon/);
  await click('#qld');
  assert(await p.$('#detail[hidden]'));
  assert(await p.$('#sun[aria-pressed=true]'));
  await click('#qld');
  assert.match(await read('#reports'), /East Hill/);
  await click('#reset');
  const dated = (t) => ({
    geometry: point(151, -32),
    properties: { title: 'Same place', pubDate: t },
  });
  const saved = data.nsw;
  data.nsw = collection(dated('Monday'), dated('Tuesday'), bad);
  await reload();
  await p.type('#search', 'same place');
  await click('#reports button:nth-child(2)');
  data.nsw.features.reverse();
  await reload();
  assert.match(await read('#detail'), /Tuesday/);
  assert.match(
    await read('#reports button:first-child[aria-pressed=true]'),
    /Tuesday/,
  );
  data.nsw = saved;
  data.qld = collection(warning);
  await reload();
  assert(await p.$('#detail[hidden]'));
  await click('#reset');
  await click('#world');
  await pause(700);
  const night = await canvas.screenshot();
  await click('#sun');
  await pause(500);
  assert.notEqual(Buffer.compare(night, await canvas.screenshot()), 0);
  assert(await p.$('#sunTime[hidden]'));
  assert.equal(
    await p.$$eval('label input:checked', (nodes) => nodes.length),
    3,
  );
  console.log(
    'Mixed, invalid, dated, reordered and independent solar layer passed',
  );
  await pause(400);
  assert.notEqual(Buffer.compare(before, await canvas.screenshot()), 0);
  await click('#au');
  await pause(400);
  const home = await canvas.screenshot();
  await p.evaluate(() => {
    window.framesSeen = 0;
    function frame() {
      window.framesSeen++;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  const started = performance.now();
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 110, y + 80, { steps: 15 });
  await p.mouse.up();
  console.log(
    'Drag rAF/s (software Chrome, diagnostic only)',
    Math.round(
      (1000 * (await p.evaluate(() => window.framesSeen))) /
        (performance.now() - started),
    ),
  );
  await pause(500);
  assert.notEqual(Buffer.compare(home, await canvas.screenshot()), 0);
  await click('#reset');
  await p.type('#search', 'cafe');
  await click('#reports button');
  assert.match(await read('#detail'), /Epicentre/);
  assert.match(await p.$eval('#detail a', (e) => e.href), /eventpage\/abc123$/);
  data.quake = collection();
  await reload();
  assert(await p.$('#detail[hidden]'));
  await click('#reset');
  for (const id of ['nsw', 'qld', 'quake']) await click('#' + id);
  assert.match(await read('#count'), /SELECT A SOURCE/i);
  console.log(
    'Desktop passed: slow Cesium, identity, keyboard, dense picking, filters, refresh, camera and drag',
  );
  await open(768);
  await p.waitForSelector('#showMap:enabled');
  await p.focus('#legend');
  await p.keyboard.press('Enter');
  assert.match(await read('#key'), /epicentre/);
  await p.keyboard.press('Escape');
  assert(await p.$('#key[hidden]'));
  await p.waitForSelector('#places span:not([hidden])');
  await open(320);
  await p.waitForSelector('#showMap:enabled');
  assert((await (await p.$('#search')).boundingBox()).y < 250);
  await p.tap('#showMap');
  await p.tap('#sun');
  assert.match(await read('#sunTime'), /UTC/);
  await p.tap('#showReports');
  assert(await p.$('body:not(.mapping)'));
  await open(390);
  await p.waitForSelector('#showMap:enabled');
  await p.tap('#reports button');
  await p.tap('#detail button');
  await p.waitForSelector('.mapping #mapDetail', { visible: true });
  await p.tap('#mapDetail');
  assert(await p.$('#detail:not([hidden])'));
  await p.tap('#showMap');
  await pause(550);
  const phone = await (await p.$('canvas')).boundingBox();
  assert(phone.width >= 380 && phone.height > 450);
  await p.touchscreen.tap(
    phone.x + phone.width / 2,
    phone.y + phone.height / 2,
  );
  await p.waitForSelector('body:not(.mapping)');
  assert.match(await read('#count'), /^2 NEARBY/i);
  console.log(
    'Touch passed: detail, locate, map switch and overlapping points',
  );
  // Rotate the same document with a selected report and both overlays open.
  const logo = '.cesium-credit-logoContainer img[src$="/ion-credit.png"]';
  const checkCredit = async (expectedWidth) => {
    await p.waitForSelector(logo, { visible: true });
    await p.waitForFunction(
      (sel) => document.querySelector(sel)?.naturalWidth > 0,
      {},
      logo,
    );
    const info = await p.$eval(logo, (img) => {
      const link = img.closest('a');
      const rect = link.getBoundingClientRect();
      const graphic = img.getBoundingClientRect();
      const map = document.querySelector('#globe').getBoundingClientRect();
      const conflicts = [
        '#centre',
        '#sunTime',
        '#key',
        '#mapDetail',
        '#mapTools',
      ].filter((sel) => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return (
          r.width &&
          r.left < rect.right &&
          r.right > rect.left &&
          r.top < rect.bottom &&
          r.bottom > rect.top
        );
      });
      return {
        width: graphic.width,
        height: graphic.height,
        ratio: img.naturalWidth / img.naturalHeight,
        href: link.href,
        conflicts,
        target: rect.height,
        inside:
          rect.left >= map.left &&
          rect.bottom <= map.bottom &&
          rect.top >= map.top &&
          rect.right <= map.right,
        clickable: link.contains(
          document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
          ),
        ),
      };
    });
    assert.equal(info.href, 'https://cesium.com/');
    assert.equal(info.width, expectedWidth);
    assert(Math.abs(info.width / info.ratio - info.height) < 0.05);
    assert.deepEqual(info.conflicts, []);
    assert(info.inside && info.clickable);
    if (expectedWidth === 92) assert(info.target >= 44);
  };
  await p.tap('#reports button');
  await p.tap('#detail button');
  await p.tap('#sun');
  await p.tap('#legend');
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [430, 932],
    [932, 430],
    [320, 640],
    [640, 320],
    [320, 640],
  ]) {
    await p.setViewport({ width, height, isMobile: true, hasTouch: true });
    await pause(150);
    if (width <= 740 && !(await p.$('body.mapping'))) await p.tap('#showMap');
    if (await p.$('#key[hidden]')) await p.tap('#legend');
    await pause(100);
    assert(await p.$('#detail:not([hidden])'));
    assert(await p.$('#sun[aria-pressed=true]'));
    await checkCredit(92);
  }
  await p.tap('#legend');
  await p.tap('#world');
  await checkCredit(92);
  await p.tap('#au');
  await checkCredit(92);
  // Intercept only the test activation to avoid leaving the local app.
  await p.$eval(logo, (img) =>
    img.closest('a').addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        e.currentTarget.dataset.activated = 'yes';
      },
      { once: true },
    ),
  );
  await p.tap(logo);
  await p.waitForSelector('.cesium-credit-logoContainer a[data-activated=yes]');
  await open(1280);
  await checkCredit(138);
  console.log(
    'Credit passed: image ratio, official link, tap, rotation, controls and desktop size',
  );
  await p.evaluateOnNewDocument(() => {
    const interval = window.setInterval;
    window.setInterval = (fn, ms, ...args) => {
      if (ms === 30000) window.checkAge = fn;
      return interval(fn, ms, ...args);
    };
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith('webgl')
        ? null
        : original.call(this, type, ...args);
    };
  });
  await open(320);
  await p.waitForSelector('.noMap');
  await p.tap('#reports button');
  assert.match(await read('#detail'), /North Bay/);
  await p.evaluate(() => {
    const now = Date.now();
    Date.now = () => now + 16 * 60000;
    window.checkAge();
  });
  assert.match(await read('#detail'), /Over 15 min old/);
  data.nsw = collection();
  data.qld = collection();
  await reload();
  assert.match(await read('#count'), /NO REPORTS RETURNED/i);
  assert.match(await read('#safety'), /safety/);
  assert.deepEqual(errors, []);
  console.log('320px passed: no WebGL, empty snapshot and safety text');
} finally {
  await browser.close();
  server.close();
}
