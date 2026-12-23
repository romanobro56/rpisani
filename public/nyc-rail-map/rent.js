/* Rent by area: looks up a point, and paints one flat color per area for the map. */
function createRents(R, HOODS, within) {
  const open = new Set(R.open), key = h => h.n + '|' + h.b;
  const box = g => {
    const p = g.flatMap(rings => rings[0]), x = p.map(c => c[0]), y = p.map(c => c[1]);
    return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
  };
  const hoods = HOODS.filter(h => R.hoods[key(h)] && !open.has(key(h))).map(h => ({ name: h.n, g: h.g, box: box(h.g), r: R.hoods[key(h)], h, part: !!h.part, key: key(h) }))
    .sort((a, b) => a.part - b.part);
  const closed = HOODS.filter(h => open.has(key(h))).map(h => ({ g: h.g, box: box(h.g) }));
  const zips = R.zips.map(z => ({ name: z.nyc ? `ZIP code ${z.z}` : `${z.n} ${z.z}`, g: z.g, box: box(z.g), r: [z.r], nyc: !!z.nyc, zillow: true }));
  const holds = (a, lat, lon) => lon >= a.box[0] && lat >= a.box[1] && lon <= a.box[2] && lat <= a.box[3] && within(lat, lon, a.g);
  // [rent, change] in slot k; which: 0 rent, 1 change over a year
  const pick = (a, size, which) => a.r[size] && a.r[size][which] != null ? a.r[size][which] : null;
  const pack = (a, size) => ({ name: a.name, rent: a.r[size][0], change: a.r[size][1], zillow: !!a.zillow });

  function at(lat, lon, size) {
    if (closed.some(a => holds(a, lat, lon))) return null;
    const a = hoods.find(h => h.r[size] && holds(h, lat, lon)) || zips.find(z => z.r[size] && holds(z, lat, lon));
    return a ? pack(a, size) : null;
  }
  function hood(h, size) { const a = hoods.find(x => x.key === key(h)); return a && a.r[size] ? pack(a, size) : null; }

  // city neighborhoods with a figure for this size
  const list = size => hoods.filter(a => a.r[size]).map(a => ({ h: a.h, rent: a.r[size][0] }));

  const merc = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * 180 / Math.PI;
  function paint(bounds, step, layers, color) {
    const [w, s, e, n] = bounds, top = merc(n), cols = Math.round((e - w) / step), rows = Math.round((top - merc(s)) / step);
    const v = new Float32Array(cols * rows).fill(NaN);
    for (const [polygons, value] of layers) for (const rings of polygons) {
      const edges = rings.map(r => r.map(([lon, lat]) => [(lon - w) / step - .5, (top - merc(lat)) / step - .5]));
      let lo = Infinity, hi = -Infinity;
      for (const [, y] of edges[0]) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
      for (let y = Math.max(0, Math.ceil(lo)); y <= Math.min(rows - 1, hi); y++) {
        const cross = [];
        for (const r of edges) for (let i = 0, j = r.length - 1; i < r.length; j = i++)
          if (r[i][1] > y !== r[j][1] > y) cross.push(r[i][0] + (y - r[i][1]) / (r[j][1] - r[i][1]) * (r[j][0] - r[i][0]));
        cross.sort((a, b) => a - b);
        for (let i = 0; i + 1 < cross.length; i += 2)
          for (let x = Math.max(0, Math.ceil(cross[i])); x <= Math.min(cols - 1, cross[i + 1]); x++) v[y * cols + x] = value;
      }
    }
    const c = document.createElement('canvas'); c.width = cols; c.height = rows;
    const x = c.getContext('2d'), img = x.createImageData(cols, rows);
    const lats = Array.from({ length: rows }, (_, r) => Math.atan(Math.exp((top - (r + .5) * step) * Math.PI / 180)) * 360 / Math.PI - 90);
    v.forEach((q, i) => { const rgb = q === q && color(q, lats[Math.floor(i / cols)], w + (i % cols + .5) * step); if (rgb) img.data.set([...rgb, 255], i * 4); });
    x.putImageData(img, 0, 0);
    return { url: c.toDataURL(), coordinates: [[w, n], [e, n], [e, s], [w, s]] };
  }

  // Two pictures: a coarse one for the suburbs and a fine one for the city.
  function surface(size, which, color) {
    const layer = a => [a.g, pick(a, size, which)], known = a => pick(a, size, which) != null;
    const out = [paint([-74.27, 40.48, -73.68, 40.93], .0005, [...zips.filter(z => z.nyc && known(z)), ...hoods.filter(known).reverse()].map(layer).concat(closed.map(a => [a.g, NaN])), color)];
    const wide = zips.filter(z => !z.nyc && known(z));
    if (wide.length) out.unshift(paint([0, 1, 2, 3].map(i => Math[i < 2 ? 'min' : 'max'](...wide.map(z => z.box[i]))), .0015, wide.map(layer), color));
    return out;
  }
  return { at, hood, list, surface, month: R.month, whole: R.whole };
}
