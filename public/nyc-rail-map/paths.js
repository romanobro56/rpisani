/* Traces trips along the drawn tracks, so a route can be highlighted on the map. */
function createPaths(D) {
  const KX = 84400, KY = 111000, JOIN = 120;
  const flat = c => [c[0] * KX, c[1] * KY], gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const graphs = {}, hops = {};

  // closest point of a stroke, as a distance off it and a distance along it
  function onto(stroke, p) {
    let best = { off: Infinity, pos: 0 };
    for (let i = 1; i < stroke.p.length; i++) {
      const a = stroke.p[i - 1], b = stroke.p[i], dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy;
      const t = len ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
      const off = Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
      if (off < best.off) best = { off, pos: stroke.at[i - 1] + Math.sqrt(len) * t };
    }
    return best;
  }

  // A line's strokes, joined where they meet, with its stations placed on them.
  function graph(id) {
    if (graphs[id]) return graphs[id];
    const strokes = (D.whole[id] ? D.whole[id].map(c => ({ c, o: 0, k: 'r' })) : D.feats.filter(f => f.l.includes(id)))
      .map(f => { const p = f.c.map(flat), at = [0]; for (let i = 1; i < p.length; i++) at.push(at[i - 1] + gap(p[i - 1], p[i])); return { c: f.c, o: f.o, k: f.k, p, at, nodes: [] }; });
    const nodes = [], links = [];
    const node = (s, pos) => { const n = nodes.length; nodes.push({ s, pos }); links.push([]); if (s >= 0) strokes[s].nodes.push(n); return n; };
    const link = (a, b, cost, along) => { links[a].push([b, cost, along]); links[b].push([a, cost, along]); };
    strokes.forEach((q, s) => {
      const ends = [0, q.at[q.at.length - 1]].map(pos => node(s, pos));
      if (gap(q.p[0], q.p[q.p.length - 1]) < JOIN) link(ends[0], ends[1], gap(q.p[0], q.p[q.p.length - 1]));
      [q.p[0], q.p[q.p.length - 1]].forEach((p, e) => strokes.forEach((t, k) => {
        if (k === s) return;
        const m = onto(t, p);
        if (m.off < JOIN) link(ends[e], node(k, m.pos), m.off);
      }));
    });
    const stops = new Map();
    D.stations.forEach((st, i) => {
      if (!st[4].includes(id)) return;
      const p = flat([st[2], st[1]]), on = strokes.map(t => onto(t, p)), near = Math.min(...on.map(m => m.off)), hub = node(-1, 0);
      on.forEach((m, k) => { if (m.off < near + 60) link(hub, node(k, m.pos), m.off * 2); });
      stops.set(i, hub);
    });
    strokes.forEach(q => {
      q.nodes.sort((a, b) => nodes[a].pos - nodes[b].pos);
      for (let i = 1; i < q.nodes.length; i++) link(q.nodes[i - 1], q.nodes[i], nodes[q.nodes[i]].pos - nodes[q.nodes[i - 1]].pos, true);
    });
    return graphs[id] = { strokes, nodes, links, stops };
  }

  // The stretches of track between two neighboring stops, or null if the tracks do not connect them sensibly.
  function hop(line, a, b) {
    const own = trace(line, a, b);
    if (own) return own;
    // some trains leave their usual line: borrow the shortest track of another line that serves both stops
    let best = null;
    for (const id of D.stations[a][4]) if (D.stations[b][4].includes(id) && id.split(':')[0] === line.split(':')[0]) {
      const r = trace(id, a, b);
      if (r && !(best && best.cost <= r.cost)) best = r;
    }
    return best;
  }
  function trace(id, a, b) {
    const key = `${id}|${a}|${b}`;
    if (key in hops) return hops[key];
    const { nodes, links, stops } = graph(id), from = stops.get(a), to = stops.get(b);
    if (from === undefined || to === undefined) return hops[key] = null;
    const cost = nodes.map(() => Infinity), back = [], done = new Set(); cost[from] = 0;
    for (;;) {
      let n = -1;
      for (let i = 0; i < cost.length; i++) if (!done.has(i) && cost[i] < Infinity && (n < 0 || cost[i] < cost[n])) n = i;
      if (n < 0 || n === to) break;
      done.add(n);
      if (nodes[n].s < 0 && n !== from) continue;   // stations are not shortcuts between tracks
      for (const [m, c, along] of links[n]) if (cost[n] + c < cost[m]) { cost[m] = cost[n] + c; back[m] = [n, along]; }
    }
    const A = D.stations[a], B = D.stations[b], direct = gap(flat([A[2], A[1]]), flat([B[2], B[1]]));
    if (cost[to] > direct * 2.5 + 1000) return hops[key] = null;
    const runs = [];
    for (let n = to; n !== from; n = back[n][0]) if (back[n][1]) { const m = back[n][0]; runs.push([graphs[id].strokes[nodes[n].s], Math.min(nodes[n].pos, nodes[m].pos), Math.max(nodes[n].pos, nodes[m].pos)]); }
    return hops[key] = { runs, cost: cost[to] };
  }

  function slice(q, from, to) {
    const point = pos => { let i = 1; while (i < q.at.length - 1 && q.at[i] < pos) i++; const f = (pos - q.at[i - 1]) / (q.at[i] - q.at[i - 1] || 1); return [0, 1].map(k => q.c[i - 1][k] + (q.c[i][k] - q.c[i - 1][k]) * f); };
    return [point(from), ...q.c.filter((_, i) => q.at[i] > from && q.at[i] < to), point(to)];
  }

  // Pieces of track for one ride: { c: coordinates, o: sideways offset, k: kind }, in the direction they are drawn.
  function ride(leg) {
    const runs = new Map(), out = [];
    for (let i = 1; i < leg.via.length; i++) {
      const r = hop(leg.line, leg.via[i - 1], leg.via[i]);
      if (r) for (const [q, from, to] of r.runs) runs.set(q, [...(runs.get(q) || []), [from, to]]);
      else out.push({ c: [leg.via[i - 1], leg.via[i]].map(s => [D.stations[s][2], D.stations[s][1]]), o: 0, k: 'r' });
    }
    for (const [q, list] of runs) {
      list.sort((a, b) => a[0] - b[0]);
      const joined = [];
      for (const [a, b] of list) {
        const last = joined[joined.length - 1];
        if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b); else joined.push([a, b]);
      }
      for (const [a, b] of joined) if (b - a > 1) out.push({ c: slice(q, a, b), o: q.o, k: q.k });
    }
    return out;
  }
  return { ride, hop };
}
