(function () {
  const D = window.TRANSIT, router = createRouter(D), paths = createPaths(D), rents = createRents(window.RENTS, HOODS, router.within);
  const LINE = Object.fromEntries(D.lines.map(l => [l.id, l]));
  const GROUPS = [['subway', 'Subway and Staten Island Railway'], ['path', 'PATH'], ['jfk', 'AirTrain JFK'], ['ferry', 'Staten Island Ferry'],
    ['lirr', 'Long Island Rail Road'], ['mnr', 'Metro-North'], ['njt', 'NJ Transit']];
  const SUBWAY_ORDER = '1 2 3 4 5 6 7 A C E B D F M G J Z L N Q R W GS FS H SI'.split(' ');
  const $ = id => document.getElementById(id);
  const STORE = 'nyc-rail-places';

  const state = { spot: null, line: null, also: [], places: load(), open: null, now: true, naming: false, trips: [], view: null, size: 0, change: false };

  function load() {
    try { const v = JSON.parse(localStorage.getItem(STORE)); return Array.isArray(v) ? v : []; } catch { return []; }
  }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(state.places)); } catch { /* private window */ } }

  function el(tag, props = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== false) n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...kids.filter(k => k != null && k !== false));
    return n;
  }

  // ---------- lines ----------
  function inkOn(hex) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    return r * .299 + g * .587 + b * .114 > 160 ? '#000' : '#fff';
  }
  const shortName = l => l.label || l.name.replace(/ (Branch|Line)$/, '').replace(/^Staten Island Ferry$/, 'Ferry');
  function bullet(id, extra = '', tag = 'span', props = {}) {
    const l = LINE[id], long = !(l.label && l.label.length === 1);
    const text = extra.includes('big') && long ? '' : shortName(l);
    const n = el(tag, { class: `bullet ${long ? 'long' : ''} ${extra}`, title: l.name, ...props }, text);
    n.style.background = l.color; n.style.color = inkOn(l.color);
    return n;
  }
  const sortLines = ids => [...ids].sort((a, b) => order(a) - order(b));
  const order = id => { const i = SUBWAY_ORDER.indexOf(id.split(':')[1]); return LINE[id].feed === 'subway' ? i : 100 + D.lines.indexOf(LINE[id]); };

  // ---------- time, always New York's ----------
  function nyNow() {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date()).map(x => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  }
  function departure() {
    if (state.now || !$('time').value) $('time').value = nyNow();
    const [d, t] = $('time').value.split('T'), [h, m] = t.split(':');
    return { date: d.replace(/-/g, ''), time: h * 3600 + m * 60 };
  }
  function clock(s) {
    const m = Math.floor((((s % 86400) + 86400) % 86400) / 60), h = Math.floor(m / 60);
    return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
  }
  const mins = s => Math.max(1, Math.round(s / 60));
  const changes = n => n === 0 ? 'No exchanges' : n === 1 ? '1 exchange' : `${n} exchanges`;

  // ---------- Google Maps ----------
  const mapsUrl = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);

  // ---------- panel ----------
  function drawSign() {
    const box = $('sign');
    if (state.line) {
      const l = LINE[state.line];
      box.replaceChildren(
        el('div', { class: 'head' }, bullet(l.id, 'big'), el('div', {}, el('h1', {}, l.name),
          l.ends[0] !== l.ends[1] && el('p', {}, `${l.ends[0]} to ${l.ends[1]}`))),
        state.also.length > 1 && el('p', {}, 'Also on this track:'),
        state.also.length > 1 && el('div', { class: 'bullets' }, ...state.also.filter(id => id !== l.id)
          .map(id => bullet(id, '', 'button', { type: 'button', onclick: () => pickLine(id, state.also) }))),
        el('div', { class: 'acts' }, el('button', { type: 'button', onclick: () => pickLine(null) }, 'Show all lines')));
      return;
    }
    if (state.spot) {
      const s = state.spot;
      const close = s.area ? t => s.points.some(p => router.metres(p.lat, p.lon, t[1], t[2]) < 300) : t => router.metres(s.lat, s.lon, t[1], t[2]) < 500;
      const near = sortLines(new Set(D.stations.filter(close).flatMap(t => t[4])));
      const saved = placeAt(s), hood = s.area || hoodAt(s);
      const input = el('input', { value: s.name, 'aria-label': 'Name for this place', maxlength: 60 });
      box.replaceChildren(
        el('h1', {}, saved ? saved.name : s.name),
        saved && saved.name !== s.name && el('p', {}, s.name),
        hood && el('p', {}, s.area ? hood.b : `${hood.n}, ${hood.b}`),
        (state.view === 'rent' || (state.view === 'mix' && grid)) && el('p', {}, state.view === 'rent' ? rentLine(s) : mixLine(s)),
        near.length > 0 && el('div', { class: 'bullets' }, ...near.map(id => bullet(id, '', 'button', { type: 'button', onclick: () => pickLine(id) }))),
        near.length === 0 && el('p', {}, s.area ? 'No station in or beside this neighborhood.' : 'No station within a 10-minute walk.'),
        s.area && state.places.length > 0 && el('p', {}, 'Time ranges leave out the nearest and farthest tenth of the neighborhood.'),
        state.naming
          ? el('form', { onsubmit: e => { e.preventDefault(); addPlace(input.value.trim() || s.name); } }, input, el('button', {}, 'Save'))
          : el('div', { class: 'acts' },
            el('a', { href: mapsUrl(s.query || `${s.lat.toFixed(6)},${s.lon.toFixed(6)}`), target: '_blank', rel: 'noopener' }, 'Open in Google Maps'),
            s.area && el('button', { type: 'button', class: 'plain', onclick: clearSpot }, 'Clear outline'),
            !saved && !s.area && el('button', { type: 'button', class: 'plain', onclick: () => { state.naming = true; drawSign(); $('sign').querySelector('input').select(); } }, 'Save place')));
      return;
    }
    box.replaceChildren(el('h1', {}, 'New York rail lines'),
      el('p', {}, 'Click a line to highlight it. Click anywhere else for travel times to your places.'));
  }
  // drop falsy children that replaceChildren would print
  const replace = Element.prototype.replaceChildren;
  $('sign').replaceChildren = function (...k) { replace.apply(this, k.filter(x => x != null && x !== false)); };

  const placeAt = s => s.area ? undefined : state.places.find(p => router.metres(p.lat, p.lon, s.lat, s.lon) < 30);

  // ---------- heatmap ----------
  // Darkest is nearest. EDGES are the minutes where one band ends and the next begins.
  const RAMP = ['#151837', '#263283', '#0f65ba', '#2698b0', '#5cc69a', '#c9d438', '#f4edc0'], EDGES = [20, 30, 40, 50, 60, 75], SHADE = .88;
  const bandOf = s => { const i = EDGES.findIndex(e => s < e * 60); return i < 0 ? EDGES.length : i; };
  const bandName = i => i === 0 ? `0–${EDGES[0]}` : i === EDGES.length ? `${EDGES[i - 1]}+` : `${EDGES[i - 1]}–${EDGES[i]}`;
  let streets = [], grid = null, gridKey = '', heatTurn = 0;

  function drawHeat() {
    const box = $('heat'), n = state.places.length;
    if (!n && state.view !== 'rent') state.view = null;
    box.hidden = $('mix').hidden = !n;
    const when = departure(), from = Math.floor(when.time / 600) * 600;
    const key = JSON.stringify([state.places.map(p => [p.lat, p.lon]), when.date, from]);
    box.replaceChildren(el('button', { type: 'button', 'aria-pressed': String(state.view === 'heat'), onclick: () => { setView('heat'); box.firstChild.focus(); } }, state.view === 'heat' ? 'Hide heatmap' : 'Show travel time heatmap'),
      ...(state.view === 'heat' ? [
        el('p', {}, `Average time to ${n === 1 ? state.places[0].name : `your ${n} places`}, leaving between ${clock(from)} and ${clock(from + 3600)}`)] : []));
    drawScale();
    if (state.view !== 'heat' && state.view !== 'mix') { heatTurn++; if (grid || gridKey) { gridKey = ''; grid = null; showHeat(); } if (!n) { drawMix(); showRent(); } return; }
    if (key === gridKey) return;
    gridKey = key;
    const mine = ++heatTurn;
    router.heat(state.places, when.date, from, () => mine !== heatTurn).then(g => { if (g && mine === heatTurn) { grid = g; drawMix(); showHeat(); showRent(); drawSign(); } });
  }

  function showHeat() {
    tip.hidden = true;
    if (!map.getSource('lines')) return;
    if (map.getLayer('heat')) map.removeLayer('heat');
    if (map.getSource('heat')) map.removeSource('heat');
    if (grid && state.view === 'heat') {
      const c = document.createElement('canvas'); c.width = grid.cols; c.height = grid.rows;
      const x = c.getContext('2d'), img = x.createImageData(c.width, c.height);
      const rgb = RAMP.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
      grid.seconds.forEach((s, i) => { if (s === s) img.data.set([...rgb[bandOf(s)], 255], i * 4); });
      x.putImageData(img, 0, 0);
      const { west, east, north, south } = grid.bounds;
      map.addSource('heat', { type: 'image', url: c.toDataURL(), coordinates: [[west, north], [east, north], [east, south], [west, south]] });
      // under the water and streets, so the shoreline stays readable
      map.addLayer({ id: 'heat', type: 'raster', source: 'heat', paint: { 'raster-opacity': SHADE, 'raster-fade-duration': 0 } }, map.getLayer('water') ? 'water' : 'rail');
    }
    fade();
  }
  // The key on the map, for whichever heatmap is showing.
  function drawScale() {
    const rows = state.view === 'mix' ? MIX.map((c, i) => [c, MIXNAME[i]]) : state.view === 'rent' ? (state.change ? CHANGE.map((c, i) => [c, changeName(i)]) : RENT.map((c, i) => [c, rentName(i)])).reverse()
      : state.view === 'heat' ? RAMP.map((c, i) => [c, bandName(i)]) : [];
    scale.hidden = !rows.length;
    replace.call(scale, el('h2', {}, state.view === 'mix' ? 'Rent and travel time together' : state.view === 'rent' ? (state.change ? 'Rent change in a year' : `Monthly rent, ${SIZES[state.size][1]}`) : 'Minutes to your places'),
      el('ol', {}, ...rows.map(([c, name]) => { const s = el('i'); s.style.background = c; s.style.opacity = SHADE; return el('li', {}, s, name); })));
  }
  const shaded = () => state.view === 'rent' || !!(grid && state.view);
  function fade() {
    for (const [id, prop, was] of streets) map.setPaintProperty(id, prop, shaded() ? .18 : was);
    showLine();
  }

  // ---------- rent ----------
  const SIZES = [['All', 'all sizes'], ['Studio', 'studios'], ['1 bed', '1 bedroom'], ['2 bed', '2 bedrooms'], ['3+ bed', '3 or more bedrooms']];
  // Darkest is dearest. For change, blue is falling and red is rising.
  const RENT = ['#cff8d7', '#deda32', '#f49d36', '#ed5635', '#ca2376', '#81225b', '#461686', '#141b3f'];
  // where one rent band ends and the next begins, for each apartment size
  const STEPS = [[2000, 2500, 3000, 3500, 4000, 5000, 6000], [2000, 2250, 2500, 3000, 3500, 4000, 4500], [2000, 2500, 3000, 3500, 4000, 5000, 6000],
    [2500, 3000, 3500, 4000, 5000, 6000, 7500], [3500, 4000, 5000, 6000, 8000, 10000, 15000]];
  const CHANGE = ['#17529c', '#5a94d0', '#a9cdf0', '#e4e4e4', '#f7b08f', '#dd5f45', '#8f1414'], SWINGS = [-10, -5, -1, 1, 5, 10];
  const step = (edges, v) => edges.filter(e => v >= e).length;
  const rentName = i => { const e = STEPS[state.size]; return i === 0 ? `Under ${money(e[0])}` : i === e.length ? `${money(e[i - 1])} or more` : `${money(e[i - 1])} to ${money(e[i])}`; };
  const changeName = i => ['Down 10% or more', 'Down 5 to 10%', 'Down 1 to 5%', 'About the same', 'Up 1 to 5%', 'Up 5 to 10%', 'Up 10% or more'][i];
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const money = v => '$' + v.toLocaleString('en-US'), percent = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}%`;
  const monthName = m => new Date(m + '-15').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const painted = {};
  function rentLine(s) {
    const r = (s.area && rents.hood(s.area, state.size)) || rents.at(s.lat, s.lon, state.size), city = rents.whole.city[state.size][0];
    if (!r) return state.size ? `No rent figure here for ${SIZES[state.size][1]}.` : 'No rent figure here.';
    if (r.zillow) return `Typical rent in ${r.name}: ${money(r.rent)}`;
    const gap = Math.round((r.rent / city - 1) * 100);
    return `Median asking rent, ${SIZES[state.size][1]}: ${money(r.rent)}, ${gap ? `${Math.abs(gap)}% ${gap > 0 ? 'above' : 'below'} the city median` : 'the same as the city median'}`;
  }
  // one heatmap at a time; asking for the one that is showing turns it off
  function setView(view) {
    state.view = state.view === view ? null : view;
    drawHeat(); drawRent(); drawMix(); showHeat(); showRent(); if (!state.naming) drawSign();
  }
  function drawRent() {
    const box = $('rent');
    const set = (id, change) => () => { Object.assign(state, change); drawRent(); showRent(); if (!state.naming) drawSign(); $(id).focus(); };
    const choice = (id, text, on, change) => el('button', { type: 'button', id, 'aria-pressed': String(on), onclick: set(id, change) }, text);
    box.replaceChildren(el('button', { type: 'button', id: 'rent-on', 'aria-pressed': String(state.view === 'rent'), onclick: () => { setView('rent'); $('rent-on').focus(); } }, state.view === 'rent' ? 'Hide rent heatmap' : 'Show rent heatmap'));
    drawScale();
    if (state.view !== 'rent') return;
    const value = r => r && r[state.change ? 1 : 0] != null ? (state.change ? percent(r[1]) : money(r[0])) : 'Too few listings';
    box.append(
      el('div', { class: 'pick', role: 'group', 'aria-label': 'Apartment size' }, ...SIZES.map(([name], i) => choice(`size-${i}`, name, state.size === i, { size: i }))),
      el('div', { class: 'pick', role: 'group', 'aria-label': 'What to show' }, choice('rent-now', 'Rent', !state.change, { change: false }), choice('rent-change', 'Change in a year', state.change, { change: true })),
      el('p', {}, `${state.change ? 'Change in median asking rent since a year earlier' : 'Median asking rent per month'}, ${SIZES[state.size][1]}, three months to ${monthName(rents.month)}`),
      el('p', {}, state.size ? 'Blank areas had too few listings. Rents by apartment size cover the five boroughs only.'
        : 'Suburbs, and city areas with few StreetEasy listings, use Zillow’s typical rent, which can run lower than asking rent. Blank areas have no figure.'),
      el('table', {}, el('tbody', {}, ...[['New York City', 'city'], ...['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island'].map(b => [b === 'Bronx' ? 'The Bronx' : b, b])]
        .map(([name, k]) => el('tr', {}, el('td', {}, name), el('td', {}, value(rents.whole[k] && rents.whole[k][state.size])))))));
  }

  // ---------- rent and travel time together ----------
  // Rent and average travel time each score 0 to 100: the share of city neighborhoods they beat.
  // The overlap score is the square root of the two multiplied, so a place must do well on both.
  const MIX = ['#004d29', '#219a52', '#a5e05c', '#dcdde2'], MIXNAME = ['Best 10% of neighborhoods', 'Next 15%', 'Next 25%', 'Lower half'];
  let mix = null;
  function beats(sorted, v) {
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] <= v) lo = m + 1; else hi = m; }
    let same = lo; while (same > 0 && sorted[same - 1] === v) same--;
    return 100 * (1 - (same + lo) / 2 / sorted.length);
  }
  function mixTable() {
    if (mix && mix.grid === grid && mix.size === state.size) return mix;
    const up = (a, b) => a - b, rows = [];
    for (const { h, rent } of rents.list(state.size)) {
      h.points ||= router.pointsIn(h.g);
      const t = h.points.map(p => grid.read(p.lat, p.lon)).filter(x => x === x);
      if (t.length >= 5) rows.push({ h, rent, time: t.reduce((a, b) => a + b) / t.length });
    }
    const R = rows.map(r => r.rent).sort(up), T = rows.map(r => r.time).sort(up);
    const score = (rent, time) => ({ rent: beats(R, rent), time: beats(T, time), all: Math.sqrt(beats(R, rent) * beats(T, time)) });
    for (const r of rows) r.score = score(r.rent, r.time);
    rows.sort((a, b) => b.score.all - a.score.all);
    const cuts = [.1, .25, .5].map(f => rows[Math.max(0, Math.ceil(rows.length * f) - 1)].score.all);
    return mix = { grid, size: state.size, rows, score, cuts };
  }
  function mixPictures() {
    const { score, cuts } = mixTable(), colors = MIX.map(rgb);
    return rents.surface(state.size, 0, (rent, lat, lon) => {
      const t = grid.read(lat, lon);
      if (t !== t) return null;
      const s = score(rent, t).all, i = cuts.findIndex(c => s >= c);
      return colors[i < 0 ? 3 : i];
    });
  }
  function mixAt(lat, lon) {
    const r = rents.at(lat, lon, state.size), t = grid.read(lat, lon);
    return r && t === t ? { name: r.name, rent: r.rent, time: t, score: mixTable().score(r.rent, t) } : null;
  }
  function mixLine(s) {
    const m = (s.area && mixTable().rows.find(r => r.h === s.area)) || mixAt(s.lat, s.lon);
    return m ? `Overlap score ${Math.round(m.score.all)} of 100. Rent of ${money(m.rent)} beats ${Math.round(m.score.rent)}% of neighborhoods; ${mins(m.time)} min average travel beats ${Math.round(m.score.time)}%.`
      : 'No overlap score here: rent or travel time is missing.';
  }
  function drawMix() {
    const box = $('mix'), on = state.view === 'mix';
    box.hidden = !state.places.length;
    box.replaceChildren(el('button', { type: 'button', id: 'mix-on', 'aria-pressed': String(on), onclick: () => { setView('mix'); $('mix-on').focus(); } }, on ? 'Hide rent and travel overlap' : 'Show rent and travel overlap'));
    drawScale();
    if (!on) return;
    box.append(el('div', { class: 'pick', role: 'group', 'aria-label': 'Apartment size' }, ...SIZES.map(([name], i) => el('button', { type: 'button', id: `mix-${i}`, 'aria-pressed': String(state.size === i),
      onclick: () => { state.size = i; drawMix(); showRent(); if (!state.naming) drawSign(); $(`mix-${i}`).focus(); } }, name))),
      el('p', {}, 'Highlights places that are both cheap and close to your places. Each neighborhood is scored on rent and on average travel time by the share of city neighborhoods it beats. The overlap score is the square root of the two multiplied.'));
    if (!grid) { box.append(el('p', {}, 'Working out travel times…')); return; }
    box.append(el('table', {}, el('thead', {}, el('tr', {}, ...['Best overlap', 'Rent', 'Travel', 'Score'].map(t => el('th', { scope: 'col' }, t)))),
      el('tbody', {}, ...mixTable().rows.slice(0, 10).map(r => el('tr', {}, el('td', {}, el('button', { type: 'button', class: 'link', onclick: () => pickHood(r.h) }, r.h.n)),
        el('td', {}, money(r.rent)), el('td', {}, `${mins(r.time)} min`), el('td', {}, String(Math.round(r.score.all))))))));
  }
  let parkHome = null;
  function showRent() {
    tip.hidden = true;
    if (!map.getSource('lines')) return;
    for (const id of ['rent-0', 'rent-1']) { if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id); }
    const park = map.getLayer('park') && map.getLayer('water');
    let pictures = null;
    if (state.view === 'mix' && grid) pictures = mixPictures();
    if (state.view === 'rent') {
      const colors = (state.change ? CHANGE : RENT).map(rgb), edges = state.change ? SWINGS : STEPS[state.size];
      pictures = painted[`${state.size}${state.change}`] ||= rents.surface(state.size, state.change ? 1 : 0, v => colors[step(edges, v)]);
    }
    if (pictures) {
      const under = map.getLayer('water') ? 'water' : 'rail';
      pictures.forEach((p, i) => {
        map.addSource(`rent-${i}`, { type: 'image', ...p });
        map.addLayer({ id: `rent-${i}`, type: 'raster', source: `rent-${i}`, paint: { 'raster-opacity': SHADE, 'raster-fade-duration': 0 } }, under);
      });
      // parks go on top of the rent colors, since nobody rents there
      if (park) { if (!parkHome) { const ids = map.getStyle().layers.map(l => l.id); parkHome = ids[ids.indexOf('park') + 1]; } map.moveLayer('park', 'water'); }
    } else if (park && parkHome) map.moveLayer('park', parkHome);
    fade();
  }

  function drawPlaces() {
    drawHeat();
    const list = $('list'), when = departure();
    if (!state.places.length) {
      showTrips([]);
      list.replaceChildren(el('li', { class: 'empty' }, 'Type an address or click the map, then choose Save place. Travel times to it appear here.'));
      return;
    }
    if (state.spot && state.spot.area) {
      list.replaceChildren(...areaRows(when));
      showTrips(state.places.map((p, i) => areaTimes[i] && { ...areaTimes[i].example, place: p }));
      return;
    }
    const results = state.spot ? router.route(state.spot, state.places, when.date, when.time) : [];
    showTrips(state.places.map((p, i) => results[i] && results[i][0] && placeAt(state.spot) !== p && { ...results[i][0], start: state.spot, place: p }));
    list.replaceChildren(...state.places.map((p, i) => {
      const here = state.spot && placeAt(state.spot) === p, options = !here && results[i];
      const best = options && options[0], alt = options && options[1];
      const rides = best ? best.legs.filter(l => l.line) : [];
      const open = state.open === p.id && best;
      return el('li', {},
        el('button', { type: 'button', class: 'place', 'aria-expanded': best ? String(!!open) : undefined,
          onclick: () => { if (best) { state.open = open ? null : p.id; drawPlaces(); } else map.flyTo({ center: [p.lon, p.lat], zoom: 14 }); } },
          el('b', {}, p.name),
          best ? el('span', { class: 'mins' }, String(mins(best.seconds)), el('small', {}, ' min')) : el('span', {}, here ? 'You are here' : state.spot ? 'No rail route' : ''),
          best && el('span', { class: 'bullets' }, ...(rides.length ? rides.map(l => bullet(l.line)) : ['Walk'])),
          best && el('span', { class: 'x' }, changes(best.exchanges)),
          alt && el('span', { class: 'alt' }, `Or ${mins(alt.seconds)} min with ${changes(alt.exchanges).toLowerCase()}`)),
        dropButton(p),
        open && steps(best, when.time, p));
    }));
  }

  // ---------- paths to the saved places ----------
  // Opening one place's steps shows only the path to that place.
  function showTrips(trips) {
    trips = trips.filter(Boolean);
    const only = trips.filter(t => t.place.id === state.open);
    state.trips = only.length ? only : trips;
    showLine();
  }
  function tripShapes() {
    const rides = new Map(), walks = [], stops = new Map(), at = s => [D.stations[s][2], D.stations[s][1]];
    for (const t of state.trips) {
      let here = [t.start.lon, t.start.lat];
      for (const l of t.legs) {
        if (l.line) {
          for (const p of paths.ride(l)) rides.set(JSON.stringify([l.line, p.c[0], p.c[p.c.length - 1], p.c.length]), feature(p.c, { o: p.o, k: p.k, color: LINE[l.line].color }));
          for (const s of [l.from, l.to]) stops.set(D.stations[s][0] + at(s).map(c => c.toFixed(3)), s);
          here = at(l.to);
        } else {
          const to = l.to === undefined ? [t.place.lon, t.place.lat] : at(l.to);
          if (router.metres(here[1], here[0], to[1], to[0]) > 40) walks.push(feature([here, to], {}));
          here = to;
        }
      }
    }
    return { rides: [...rides.values()], walks, stops: [...stops.values()] };
  }

  const dropButton = p => el('button', { type: 'button', class: 'drop', 'aria-label': `Remove ${p.name}`, title: 'Remove', onclick: () => removePlace(p) }, '×');

  // One row per saved place, with the range of times from across the neighborhood.
  let areaKey = '', areaTimes = [];
  const range = (a, b) => a === b ? `${a}` : `${a}–${b}`;
  function areaRows(when) {
    const { area, points } = state.spot, key = JSON.stringify([area.n, area.b, when, state.places.map(p => [p.lat, p.lon])]);
    if (key !== areaKey) { areaKey = key; areaTimes = router.spread(points, state.places, when.date, when.time); }
    return state.places.map((p, i) => {
      const t = areaTimes[i];
      return el('li', {},
        el('button', { type: 'button', class: 'place', onclick: () => map.flyTo({ center: [p.lon, p.lat], zoom: 14 }) },
          el('b', {}, p.name),
          t ? el('span', { class: 'mins' }, range(...t.most.map(mins)), el('small', {}, ' min')) : el('span', {}, 'No rail route'),
          t && el('span', { class: 'bullets', title: 'Most common trip' }, ...(t.usual.length ? t.usual.map(l => bullet(l)) : ['Walk'])),
          t && el('span', { class: 'x' }, t.exchanges[0] === t.exchanges[1] ? changes(t.exchanges[0]) : `${range(...t.exchanges)} exchanges`),
          t && el('span', { class: 'range' }, `Quickest spot ${mins(t.all[0])} min, slowest ${mins(t.all[1])} min`)),
        dropButton(p));
    });
  }

  function steps(trip, start, place) {
    const name = s => D.stations[s][0], rows = [];
    let at = start;
    trip.legs.forEach((l, i) => {
      if (l.line) {
        rows.push(el('li', {}, el('time', {}, clock(l.dep)), el('span', {}, bullet(l.line), `${name(l.from)} to ${name(l.to)}, ${l.hops} ${l.hops === 1 ? 'stop' : 'stops'}`)));
        at = l.arr;
      } else {
        const to = l.to === undefined ? place.name : name(l.to);
        rows.push(el('li', {}, el('time', {}, clock(at)), el('span', {}, `Walk ${mins(l.walk)} min to ${to}`)));
      }
    });
    rows.push(el('li', {}, el('time', {}, clock(start + trip.seconds)), el('span', {}, 'Arrive')));
    return el('ol', { class: 'steps' }, ...rows);
  }

  function drawKey() {
    $('key').className = state.line ? 'picked' : '';
    $('key').replaceChildren(el('h2', {}, 'Lines'), ...GROUPS.flatMap(([feed, title]) => {
      const ids = sortLines(D.lines.filter(l => l.feed === feed).map(l => l.id));
      return [el('h3', {}, title), el('div', { class: 'bullets' }, ...ids.map(id =>
        bullet(id, '', 'button', { type: 'button', 'aria-pressed': String(state.line === id), 'aria-label': [LINE[id].label, LINE[id].name].filter(Boolean).join(', '), onclick: () => pickLine(state.line === id ? null : id, [], true) })))];
    }));
  }
  const draw = () => { drawSign(); drawPlaces(); drawKey(); drawMarkers(); };

  // ---------- actions ----------
  function addPlace(name) {
    const { lat, lon } = state.spot;
    state.places.push({ id: Date.now().toString(36), name, lat, lon });
    state.naming = false; save(); draw();
  }
  function removePlace(p) { state.places = state.places.filter(x => x !== p); save(); draw(); }

  let asked = 0;
  function pickSpot(spot, fly) {
    state.spot = spot; state.naming = false; state.open = null; state.line = null; state.also = []; showLine(); showArea(); draw();
    $('panel').scrollTop = 0;
    if (spot.area) {
      const b = new maplibregl.LngLatBounds();
      spot.area.g.forEach(rings => rings[0].forEach(c => b.extend(c)));
      map.fitBounds(b, { padding: 50, maxZoom: 15 });
    } else if (fly) map.flyTo({ center: [spot.lon, spot.lat], zoom: Math.max(map.getZoom(), 13.5) });
    const turn = ++asked;
    if (!spot.name) {
      spot.name = `${spot.lat.toFixed(4)}, ${spot.lon.toFixed(4)}`;
      drawSign();
      fetch(`https://geosearch.planninglabs.nyc/v2/reverse?point.lat=${spot.lat}&point.lon=${spot.lon}&size=1`).then(r => r.json()).then(j => {
        const f = j.features && j.features[0];
        if (!f || turn !== asked) return;
        const [lon, lat] = f.geometry.coordinates;
        if (router.metres(lat, lon, spot.lat, spot.lon) > 150) return;
        spot.name = 'Near ' + tidy(f.properties.name);
        if (!state.naming && !state.line) drawSign();
      }).catch(() => { /* keep the coordinates */ });
    }
  }
  function clearSpot() { asked++; state.spot = null; state.naming = false; state.open = null; showArea(); draw(); }
  function pickLine(id, also = [], frame) {
    state.line = id; state.also = also; showLine(); drawSign(); drawKey();
    if (id && frame) {
      const b = new maplibregl.LngLatBounds();
      shape(id).features.forEach(f => f.geometry.coordinates.forEach(c => b.extend(c)));
      map.fitBounds(b, { padding: 50 });
    }
  }

  // ---------- address search ----------
  const tidy = s => s.toLowerCase().replace(/(^|[\s\-/(])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  const BOX = { w: -75.3, s: 39.9, e: -71.8, n: 41.8 };
  async function lookup(text) {
    const q = encodeURIComponent(text);
    const nyc = fetch(`https://geosearch.planninglabs.nyc/v2/autocomplete?text=${q}`).then(r => r.json()).then(j => j.features.slice(0, 4).map(f => {
      const p = f.properties, name = tidy(p.name), area = [p.borough || p.locality, p.region_a, p.postalcode].filter(Boolean).join(', ');
      return { name, area, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] };
    }));
    const wide = fetch(`https://photon.komoot.io/api/?q=${q}&limit=5&lat=40.74&lon=-73.97&bbox=${BOX.w},${BOX.s},${BOX.e},${BOX.n}`).then(r => r.json()).then(j => j.features.map(f => {
      const p = f.properties, street = [p.housenumber, p.street].filter(Boolean).join(' '), name = p.name || street;
      return { name, area: [name !== street && street, p.city || p.county, p.state, p.postcode].filter(Boolean).join(', '), lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] };
    }).filter(p => p.name));
    const [a, b] = (await Promise.allSettled([nyc, wide])).map(r => r.status === 'fulfilled' ? r.value : null);
    if (!a && !b) throw new Error('offline');
    const all = /^\d/.test(text) ? [...(a || []), ...(b || [])] : [...(b || []), ...(a || [])], out = [];
    for (const p of all) if (!out.some(o => router.metres(o.lat, o.lon, p.lat, p.lon) < 40)) out.push(p);
    return out.slice(0, 6);
  }

  // ---------- neighborhoods ----------
  const words = s => s.toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(), squash = s => words(s).replace(/ /g, '');
  // Areas from the city set carry `part`: they are found by the names the main set lacks.
  const NAMES = HOODS.flatMap(h => (h.part ? [...h.a, h.n] : [h.n, ...h.a]).map(n => ({ h, words: ' ' + words(n), squash: squash(n) })));
  function hoodsFor(text) {
    const full = words(text), bare = words(text.replace(/[,\s]+(manhattan|brooklyn|queens|(the\s+)?bronx|staten island|new york|nyc?)\b.*$/i, ''));
    if (bare.length < 3 || bare === 'the') return [];
    const best = new Map(), tight = bare.replace(/ /g, '');
    for (const n of NAMES) {
      let score = n.squash === tight ? 0 : n.squash.startsWith(tight) ? 1 : n.words.includes(' ' + bare) ? 2 : 9;
      if (score === 9) continue;
      if (n.h.part) score += .5;
      if (full !== bare && full.endsWith(words(n.h.b))) score -= 3;
      if (!(best.get(n.h) <= score)) best.set(n.h, score);
    }
    return [...best].sort((a, b) => a[1] - b[1]).slice(0, 3).map(([h, score]) => ({ name: h.n, area: `Neighborhood in ${h.b === 'Bronx' ? 'the Bronx' : h.b}`, hood: h, sure: score < 2 }));
  }
  // The everyday names first, then the city's areas. Outlines leave slivers along some boundary streets, so look up to 100 m around too.
  function hoodAt(s) {
    for (const r of [0, 25, 50, 100]) for (let a = 0; a < (r ? 8 : 1); a++) {
      const lat = s.lat + r * Math.sin(a * Math.PI / 4) / 110950, lon = s.lon + r * Math.cos(a * Math.PI / 4) / 84400;
      const h = [false, true].map(part => HOODS.find(x => !!x.part === part && router.within(lat, lon, x.g))).find(Boolean);
      if (h) return h;
    }
  }
  function pickHood(h) {
    const points = router.pointsIn(h.g), mid = k => points.reduce((t, p) => t + p[k], 0) / points.length;
    pickSpot({ name: h.n, lat: mid('lat'), lon: mid('lon'), query: `${h.n}, ${h.b}, NY`, area: h, points });
  }
  function showArea() {
    const h = state.spot && state.spot.area;
    if (map.getSource('area')) map.getSource('area').setData({ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: h ? h.g : [] } });
  }

  let timer, turn = 0, matches = [], matchesFor = '';
  function choose(p) {
    $('q').value = [p.name, p.hood ? p.hood.b : p.area].filter(Boolean).join(', ');
    $('matches').hidden = true; clearTimeout(timer); turn++;
    if (p.hood) { pickHood(p.hood); return; }
    pickSpot({ name: p.name, lat: p.lat, lon: p.lon, query: $('q').value }, true);
  }
  function showMatches(text, note) {
    $('matches').replaceChildren(
      ...matches.map(p => el('button', { type: 'button', onclick: () => choose(p) }, p.name, el('small', {}, p.area))),
      ...(note ? [el('p', {}, note)] : []),
      el('a', { class: 'maps', href: mapsUrl(text), target: '_blank', rel: 'noopener' }, 'Open in Google Maps', el('small', {}, text)));
    $('matches').hidden = false;
  }
  async function search(text) {
    const mine = ++turn;
    try {
      const found = await lookup(text);
      if (mine !== turn) return;
      matches = [...hoodsFor(text), ...found].slice(0, 7); matchesFor = text;
      showMatches(text, matches.length ? '' : 'No match. Add a borough or town.');
    } catch {
      if (mine !== turn) return;
      matches = hoodsFor(text); showMatches(text, 'Address search is not responding. Check your connection.');
    }
  }
  $('q').addEventListener('input', () => {
    const text = $('q').value.trim(); clearTimeout(timer); turn++; matches = hoodsFor(text); matchesFor = '';
    if (text.length < 3) { $('matches').hidden = true; return; }
    showMatches(text); timer = setTimeout(() => search(text), 300);
  });
  $('q').addEventListener('focus', () => { $('q').select(); if (matches.length) $('matches').hidden = false; });
  $('search').addEventListener('submit', async e => {
    e.preventDefault();
    const text = $('q').value.trim(); if (!text) return;
    clearTimeout(timer);
    if (matches[0] && matches[0].sure) { choose(matches[0]); return; }
    if (matchesFor !== text) await search(text);
    if (matches[0] && (matchesFor === text || matches[0].hood)) choose(matches[0]);
  });
  $('search').addEventListener('keydown', e => {
    if (e.key === 'Escape') { $('matches').hidden = true; e.stopPropagation(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [$('q'), ...$('matches').querySelectorAll('button, a')], i = items.indexOf(document.activeElement);
    const next = items[i + (e.key === 'ArrowDown' ? 1 : -1)];
    if (next && !$('matches').hidden) { e.preventDefault(); next.focus(); }
  });
  document.addEventListener('pointerdown', e => { if (!$('search').contains(e.target)) $('matches').hidden = true; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && state.line) pickLine(null); });

  $('time').addEventListener('change', () => { state.now = false; $('now').setAttribute('aria-pressed', 'false'); drawPlaces(); });
  $('now').addEventListener('click', () => { state.now = true; $('now').setAttribute('aria-pressed', 'true'); drawPlaces(); });
  setInterval(() => { if (state.now && document.activeElement !== $('time')) drawPlaces(); }, 60000);

  // ---------- map ----------
  const feature = (coords, props) => ({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: coords } });
  const collect = features => ({ type: 'FeatureCollection', features });
  const allLines = collect(D.feats.map(f => feature(f.c, { ids: f.l.join(' '), o: f.o, k: f.k, color: f.t || LINE[f.l[0]].color })));
  function shape(id) {
    if (!id) return collect([]);
    if (D.whole[id]) return collect(D.whole[id].map(c => feature(c, { o: 0, k: 'r', color: LINE[id].color })));
    return collect(D.feats.filter(f => f.l[0] === id).map(f => feature(f.c, { o: f.o, k: f.k, color: LINE[id].color })));
  }
  const stationDots = collect(D.stations.map((s, i) => ({ type: 'Feature', properties: { i, name: s[0], ids: ' ' + s[4].join(' ') + ' ', rail: /lirr|mnr|njt/.test(s[3]) }, geometry: { type: 'Point', coordinates: [s[2], s[1]] } })));

  const map = new maplibregl.Map({
    container: 'map', center: [-73.965, 40.735], zoom: 11.2, minZoom: 7.5, maxZoom: 18, hash: false,
    attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false,
    style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#eef0f1' } }] }
  });
  window.railMap = map;
  const tip = el('div', { class: 'tip', hidden: true });
  const scale = el('div', { class: 'scale', hidden: true, role: 'group', 'aria-label': 'Heatmap key' });
  map.getContainer().append(tip, scale);
  map.touchZoomRotate.disableRotation();
  window.addEventListener('resize', () => map.resize());
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

  const byZoom = (stops, f = x => x) => ['interpolate', ['linear'], ['zoom'], ...stops.flatMap(([z, w]) => [z, f(w)])];
  const METRO = [[8, .8], [10, 1.4], [12, 2.6], [14, 4.4], [16, 6.5], [18, 9]];
  const RAIL = [[8, 1.1], [10, 1.6], [12, 2.4], [14, 3.4], [16, 5], [18, 7]];
  const offset = byZoom(METRO, w => ['*', ['get', 'o'], w * 1.3]);

  function addLayers(under, fonts) {
    const line = (id, source, filter, stops, extra = {}) => map.addLayer({ id, source, type: 'line', filter,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': byZoom(stops), ...extra } }, under);
    map.addSource('lines', { type: 'geojson', data: allLines });
    map.addSource('picked', { type: 'geojson', data: collect([]) });
    map.addSource('walks', { type: 'geojson', data: collect([]) });
    map.addSource('stops', { type: 'geojson', data: collect([]) });
    map.addSource('stations', { type: 'geojson', data: stationDots });
    map.addSource('area', { type: 'geojson', data: collect([]) });
    map.addLayer({ id: 'area-fill', source: 'area', type: 'fill', paint: { 'fill-color': '#000', 'fill-opacity': .08 } }, under);
    map.addLayer({ id: 'area-edge', source: 'area', type: 'line', layout: { 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 6 } }, under);
    map.addLayer({ id: 'area-line', source: 'area', type: 'line', layout: { 'line-join': 'round' }, paint: { 'line-color': '#000', 'line-width': 2.5 } }, under);
    const is = k => ['==', ['get', 'k'], k];
    // white edges that keep the lines readable over a heatmap
    line('rail-edge', 'lines', is('r'), RAIL.map(([z, w]) => [z, w + 2]), { 'line-color': '#fff' });
    line('metro-edge', 'lines', is('m'), METRO.map(([z, w]) => [z, w + 2]), { 'line-color': '#fff', 'line-offset': offset });
    line('rail', 'lines', is('r'), RAIL);
    line('ferry', 'lines', is('f'), METRO, { 'line-dasharray': [1.5, 2] });
    line('metro', 'lines', is('m'), METRO, { 'line-offset': offset });
    line('picked-edge', 'picked', ['has', 'k'], METRO.map(([z, w]) => [z, w * 2 + 3]), { 'line-color': '#fff', 'line-offset': offset });
    line('picked', 'picked', ['has', 'k'], METRO.map(([z, w]) => [z, w * 1.5 + 1]), { 'line-offset': offset });
    map.addLayer({ id: 'walks-edge', source: 'walks', type: 'line', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': 6 } }, under);
    map.addLayer({ id: 'walks', source: 'walks', type: 'line', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#000', 'line-width': 3, 'line-dasharray': [.1, 1.8] } }, under);
    map.addLayer({ id: 'dots', source: 'stations', type: 'circle', minzoom: 11.5,
      paint: { 'circle-radius': byZoom([[11.5, 1.6], [13, 3], [15, 5], [18, 9]]), 'circle-color': '#fff', 'circle-stroke-color': '#000', 'circle-stroke-width': byZoom([[11.5, .8], [15, 1.8]]) } });
    if (fonts) map.addLayer({ id: 'names', source: 'stations', type: 'symbol', minzoom: 13,
      layout: { 'text-field': ['get', 'name'], 'text-font': fonts, 'text-size': byZoom([[13, 11], [16, 14]]), 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': .8, 'text-justify': 'auto', 'text-max-width': 9 },
      paint: { 'text-color': '#000', 'text-halo-color': '#fff', 'text-halo-width': 1.6 } });
    // where the highlighted trips board, change and get off, at any zoom
    map.addLayer({ id: 'stops', source: 'stops', type: 'circle', paint: { 'circle-radius': byZoom([[9, 3], [13, 5], [18, 10]]), 'circle-color': '#fff', 'circle-stroke-color': '#000', 'circle-stroke-width': 2 } });
    if (fonts) map.addLayer({ id: 'stop-names', source: 'stops', type: 'symbol', minzoom: 11,
      layout: { 'text-font': fonts, 'text-field': ['get', 'name'], 'text-size': byZoom([[11, 11], [16, 14]]), 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': .9, 'text-justify': 'auto', 'text-max-width': 9 },
      paint: { 'text-color': '#000', 'text-halo-color': '#fff', 'text-halo-width': 1.8 } });
    showArea(); showHeat(); showRent();
  }

  function showLine() {
    if (!map.getSource('picked')) return;
    const id = state.line, trips = !id && state.trips.length ? tripShapes() : null, dim = id || trips;
    map.getSource('picked').setData(trips ? collect(trips.rides) : shape(id));
    map.getSource('walks').setData(collect(trips ? trips.walks : []));
    map.getSource('stops').setData(collect(trips ? trips.stops.map(i => stationDots.features[i]) : []));
    for (const l of ['rail', 'ferry', 'metro']) map.setPaintProperty(l, 'line-opacity', id ? .16 : trips ? .25 : 1);
    for (const l of ['rail-edge', 'metro-edge']) map.setLayoutProperty(l, 'visibility', !dim && shaded() ? 'visible' : 'none');
    const mine = id ? ['in', ` ${id} `, ['get', 'ids']] : trips ? ['!', ['in', ['get', 'i'], ['literal', trips.stops]]] : null;
    for (const l of ['dots', 'names']) if (map.getLayer(l)) {
      map.setFilter(l, mine);
      map.setLayerZoomRange(l, l === 'dots' ? (id ? 0 : 11.5) : (id ? 10.5 : 13), 24);
    }
  }

  // Start on the free OpenFreeMap street map; without it the lines still draw on a plain background.
  let ready = false;
  function begin(style) {
    if (ready) return; ready = true;
    if (style) {
      style.layers = style.layers.filter(l => !/rail|transit|aeroway_label|subway/.test(l.id));
      // water goes above the other land fills so the heatmap can sit between them
      const water = style.layers.findIndex(l => l.id === 'water'), wood = style.layers.findIndex(l => l.id === 'landcover_wood');
      if (water >= 0 && wood > water) style.layers.splice(wood, 0, ...style.layers.splice(water, 1));
      streets = style.layers.filter(l => l.type === 'line' ? /^(highway|tunnel|road)/.test(l.id) : l.id === 'building')
        .map(l => [l.id, `${l.type}-opacity`, l.paint && l.paint[`${l.type}-opacity`]]);
      map.setStyle(style, { diff: false });
    }
    const go = () => {
      if (map.getSource('lines')) return;
      const layers = map.getStyle().layers, label = layers.find(l => l.type === 'symbol' && !/oneway|shield/.test(l.id));
      const font = layers.map(l => l.layout && l['layout']['text-font']).find(f => Array.isArray(f) && f.every(x => typeof x === 'string'));
      addLayers(label && label.id, font && ['Noto Sans Bold']);
    };
    map.once('style.load', go);
    if (!style) map.isStyleLoaded() ? go() : map.once('load', go);
  }
  const limit = new AbortController(); setTimeout(() => limit.abort(), 6000);
  fetch('https://tiles.openfreemap.org/styles/positron', { signal: limit.signal }).then(r => { if (!r.ok) throw 0; return r.json(); }).then(begin, () => begin(null));

  const LINES = ['picked', 'metro', 'rail', 'ferry'];
  function hit(point, layers, reach) {
    layers = layers.filter(l => map.getLayer(l));
    if (!layers.length) return [];
    for (let r = 0; r <= reach; r += 1.5) {
      const q = map.queryRenderedFeatures([[point.x - r, point.y - r], [point.x + r, point.y + r]], { layers });
      if (q.length) return q;
    }
    return [];
  }
  map.on('click', e => {
    const stop = hit(e.point, ['stops', 'dots'], 4)[0];
    if (stop) {
      const s = D.stations[stop.properties.i];
      pickSpot({ name: s[0], lat: s[1], lon: s[2], query: `${s[1]},${s[2]}` });
      return;
    }
    const lines = hit(e.point, ['metro', 'rail', 'ferry'], 6);
    if (lines.length) {
      const ids = lines[0].properties.ids.split(' ');
      const next = ids.includes(state.line) ? ids[(ids.indexOf(state.line) + 1) % ids.length] : ids[0];
      pickLine(next, ids);
      return;
    }
    pickSpot({ name: '', lat: e.lngLat.lat, lon: e.lngLat.lng });
  });
  map.on('mousemove', e => {
    map.getCanvas().style.cursor = hit(e.point, ['stops', 'dots', ...LINES], 4.5).length ? 'pointer' : 'crosshair';
  });

  function showTip(e) {
    if (state.view === 'mix') {
      const m = grid && mixAt(e.lngLat.lat, e.lngLat.lng);
      tip.hidden = !m;
      if (m) { tip.textContent = `${m.name}: score ${Math.round(m.score.all)} (${money(m.rent)}, ${mins(m.time)} min)`; placeTip(e, 330); }
      return;
    }
    if (state.view === 'rent') {
      const r = rents.at(e.lngLat.lat, e.lngLat.lng, state.size), v = r && (state.change ? r.change : r.rent);
      tip.hidden = v == null;
      if (!tip.hidden) { tip.textContent = `${r.name}: ${state.change ? percent(v) : money(v)}`; placeTip(e, 260); }
      return;
    }
    const s = grid ? grid.read(e.lngLat.lat, e.lngLat.lng) : NaN;
    tip.hidden = !(s === s);
    if (tip.hidden) return;
    tip.textContent = s >= 4 * 3600 - 60 ? 'Over 4 hours' : `${mins(s)} min${state.places.length > 1 ? ' average' : ''}`;
    placeTip(e, 130);
  }
  function placeTip(e, room) {
    const right = e.point.x > map.getContainer().clientWidth - room;
    tip.style.left = `${e.point.x + (right ? -14 : 14)}px`; tip.style.top = `${e.point.y + 14}px`;
    tip.style.transform = right ? 'translateX(-100%)' : '';
  }
  map.on('mousemove', showTip);
  map.on('mouseout', () => { tip.hidden = true; });

  let spotMark, favMarks = [];
  function drawMarkers() {
    if (spotMark) spotMark.remove();
    favMarks.forEach(m => m.remove());
    favMarks = state.places.map(p => new maplibregl.Marker({ anchor: 'bottom', offset: [0, -8],
      element: el('button', { type: 'button', class: 'fav', onclick: e => { e.stopPropagation(); pickSpot({ name: p.name, lat: p.lat, lon: p.lon }); } }, p.name) }).setLngLat([p.lon, p.lat]).addTo(map));
    spotMark = state.spot && !state.spot.area && new maplibregl.Marker({ element: el('button', { type: 'button', class: 'spot', title: 'Clear this spot', 'aria-label': 'Clear this spot', onclick: e => { e.stopPropagation(); clearSpot(); } }) }).setLngLat([state.spot.lon, state.spot.lat]).addTo(map);
  }

  $('notes').append(`Times use the published timetables (loaded ${D.built}) and include walking and waiting. Buses and live delays are not included. PATH, AirTrain and ferry times are approximate. Neighborhood outlines come from Pediacities/BetaNYC and NYC City Planning; the city has no official boundaries. Rents come from StreetEasy and the Zillow Observed Rent Index.`);
  drawRent(); drawMix(); draw();
})();
