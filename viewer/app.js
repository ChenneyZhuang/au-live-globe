import { sources, readBatch, fold, geometry } from './reports.js';
const $ = (id) => document.getElementById(id);
const panel = document.querySelector('section');
const pageSize = 12;
const mobile = matchMedia('(max-width: 740px)');
const clock = new Intl.DateTimeFormat('en-AU', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
});
let map,
  selected,
  nearby,
  visible = new Set(),
  limit = pageSize;
function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function button(text, action) {
  const node = element('button', text);
  node.onclick = action;
  return node;
}
function switchPane(on) {
  document.body.classList.toggle('mapping', on);
  $('showMap').setAttribute('aria-pressed', on);
  $('showReports').textContent = on ? '← Reports' : 'Reports';
  if (!on) {
    $('key').hidden = true;
    $('legend').setAttribute('aria-expanded', false);
  }
  $('showReports').setAttribute('aria-pressed', !on);
}
$('showReports').onclick = () => switchPane(false);
$('showMap').onclick = () => switchPane(true);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('key').hidden) {
    $('legend').click();
    $('legend').focus();
  } else if (document.body.classList.contains('mapping')) focusReport();
});
mobile.onchange = () => switchPane(false);
function focusReport() {
  switchPane(false);
  const target = selected ? $('detail') : $('count');
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'start' });
}
$('count').tabIndex = -1;
$('mapDetail').onclick = focusReport;
function locate(item) {
  switchPane(mobile.matches);
  map.locate(item);
}
function partial(s) {
  return s.skipped ? 'Partial data · ' + s.skipped + ' skipped' : '';
}
function detail() {
  const box = $('detail');
  box.hidden = !selected;
  if (selected) box.style.setProperty('--source', selected.source.color);
  box.replaceChildren();
  $('mapDetail').hidden = !selected && !nearby;
  $('mapDetail').textContent = selected
    ? (selected.source.stale
        ? 'Previous snapshot · '
        : selected.source.skipped
          ? 'Partial data · '
          : '') +
      '← Details · ' +
      selected.title
    : nearby?.size + ' nearby · View reports →';
  if (!selected) return;
  const { source, title, time, category, area, place, ref, link, linkLabel } =
    selected;
  const linkNode = element('a', linkLabel + ' ↗');
  linkNode.href = link;
  linkNode.target = '_blank';
  linkNode.rel = 'noopener';
  const actions = element('div', '');
  actions.className = 'controls';
  if (map) actions.append(button('Locate', () => locate(selected)));
  actions.append(
    button('Close', () => {
      selected = null;
      render();
      focusReport();
    }),
  );
  box.append(
    element('small', source.name + ' · ' + ref),
    element('strong', title),
  );
  if (source.stale) box.append(element('b', source.stale));
  if (source.skipped) box.append(element('b', partial(source)));
  if (category) box.append(element('div', category));
  if (place && place !== title) box.append(element('div', place));
  if (area) box.append(element('div', area));
  box.append(
    element('p', geometry(selected)),
    element(
      'small',
      (source.key === 'quake' ? 'Event' : 'Source') + ' time · ' + time,
    ),
    element('small', 'Retrieved · ' + clock.format(source.at) + ' UTC'),
    linkNode,
    actions,
  );
}
function choose(item) {
  selected = item;
  render();
  if (map) map.locate(item);
  focusReport();
}
function render() {
  const focused = document.activeElement;
  const focusedKey = focused.dataset?.key;
  const detailFocus = $('detail').contains(focused)
    ? focused.textContent
    : null;
  const terms = fold($('search').value).split(/\s+/);
  const enabled = sources.filter((s) => $(s.key).checked);
  visible = new Set(
    enabled
      .flatMap((s) => s.items)
      .filter((item) => terms.every((t) => item.search.includes(t))),
  );
  selected = [...visible].find((item) => item.key === selected?.key);
  if (nearby) {
    nearby = new Set(
      [...visible]
        .filter((item) => nearby.has(item.key))
        .map((item) => item.key),
    );
    if (!nearby.size) nearby = null;
  }
  const results = [...visible].filter(
    (item) => !nearby || nearby.has(item.key),
  );
  const index = results.indexOf(selected);
  if (index >= limit) limit = index + 1;
  const count = results.length;
  const status = !enabled.length
    ? 'Select a source'
    : enabled.some((s) => s.loading)
      ? 'Loading reports…'
      : enabled.every((s) => !s.at)
        ? 'Sources unavailable'
        : enabled.some((s) => s.items.length)
          ? 'No matches'
          : 'No reports returned';
  $('count').textContent =
    (count
      ? count + (nearby ? ' nearby' : count === 1 ? ' report' : ' reports')
      : status) +
    (enabled.some((s) => s.stale || s.skipped) ? ' · Check sources' : '');
  $('all').hidden = !nearby;
  $('reports').replaceChildren(
    ...results.slice(0, limit).map((item) => {
      const row = button(item.title, () => choose(item));
      row.dataset.key = item.key;
      row.style.setProperty('--source', item.source.color);
      row.setAttribute('aria-pressed', item === selected);
      row.append(
        element(
          'small',
          [
            item.source.name,
            item.ref,
            item.areas ? 'Area' : 'Point',
            item.category,
            item.source.stale && 'Previous snapshot',
            partial(item.source),
          ]
            .filter(Boolean)
            .join(' · '),
        ),
        element('small', item.time),
      );
      return row;
    }),
  );
  $('more').hidden = count <= limit;
  detail();
  if (focusedKey)
    [...$('reports').children]
      .find((row) => row.dataset.key === focusedKey)
      ?.focus({ preventScroll: true });
  if (detailFocus)
    [...$('detail').querySelectorAll('a,button')]
      .find((node) => node.textContent === detailFocus)
      ?.focus({ preventScroll: true });
  if (map) {
    try {
      map.sync(sources, visible, selected);
    } catch (error) {
      mapFailed(error);
    }
  }
}
function filter() {
  nearby = null;
  limit = pageSize;
  render();
}
$('all').onclick = () => {
  filter();
  focusReport();
};
$('more').onclick = () => {
  const start = limit;
  limit += pageSize;
  render();
  $('reports').children[start]?.focus();
};
$('search').oninput = () => {
  filter();
  panel.scrollTop = 0;
};
$('search').onkeydown = (e) => {
  if (!e.isComposing && e.key === 'Enter') $('reports').firstChild?.focus();
};
$('reset').onclick = () => {
  $('search').value = '';
  for (const s of sources) $(s.key).checked = true;
  selected = null;
  filter();
  panel.scrollTop = 0;
  $('search').focus();
};
for (const s of sources) {
  s.items = [];
  $(s.key).onchange = filter;
}
function status(s) {
  const label = $(s.key).parentElement;
  label.querySelector('output').textContent = s.at ? s.items.length : '—';
  const line = label.querySelector('small');
  line.toggleAttribute('data-error', !!(s.stale || s.skipped));
  line.textContent = [
    s.loading && 'Loading…',
    s.stale,
    partial(s),
    s.at && 'Retrieved ' + clock.format(s.at) + ' UTC',
  ]
    .filter(Boolean)
    .join(' · ');
}
async function load(s) {
  s.loading = true;
  status(s);
  let received = false;
  try {
    const response = await fetch(s.url, { signal: AbortSignal.timeout(16000) });
    if (!response.ok) throw Error('Unavailable');
    const body = await response.text();
    received = true;
    const { items, skipped } = readBatch(s, JSON.parse(body));
    s.skipped = skipped;
    s.items = items;
    s.at = Date.now();
    s.stale = '';
  } catch {
    s.stale = received
      ? 'Invalid data'
      : s.at
        ? 'Refresh failed'
        : 'Unavailable · retry';
    if (s.at) s.stale += ' · Previous snapshot';
  }
  s.loading = false;
  status(s);
  render();
}
$('reload').onclick = async () => {
  $('reload').disabled = true;
  try {
    await Promise.all(sources.map(load));
  } finally {
    $('reload').disabled = false;
  }
};
$('reload').onclick();
render();
setInterval(() => {
  let changed = false;
  for (const s of sources)
    if (s.at && !s.stale && Date.now() - s.at >= 15 * 60000) {
      s.stale = 'Over 15 min old';
      status(s);
      changed = true;
    }
  if (changed) render();
}, 30000);
function mapFailed(error) {
  $('mapStatus').hidden = false;
  console.warn('Map unavailable', error);
  map = null;
  switchPane(false);
  document.body.classList.add('noMap');
  $('mapStatus').textContent =
    'Map unavailable · Browse reports below. WebGL 2 is required for the map.';
  detail();
}
function pick(items) {
  if (!items.length) return;
  nearby = items.length > 1 ? new Set(items.map((i) => i.key)) : null;
  selected = nearby ? null : items[0];
  render();
  focusReport();
}
async function startMap() {
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) throw Error('No WebGL 2');
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  const { createMap } = await import('./map.js');
  map = await createMap(pick, mapFailed);
  $('mapStatus').hidden = true;
  $('mapTools').hidden = false;
  $('legend').onclick = () => {
    $('key').hidden = !$('key').hidden;
    $('legend').setAttribute('aria-expanded', !$('key').hidden);
  };
  for (const id of ['au', 'world', 'showMap']) $(id).disabled = false;
  for (const id of ['au', 'world'])
    $(id).onclick = () => {
      selected = null;
      nearby = null;
      render();
      switchPane(mobile.matches);
      map.home(id === 'world');
    };
  render();
  if (selected) map?.locate(selected);
}
startMap().catch(mapFailed);
