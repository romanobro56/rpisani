// Finds the quickest trips from one spot to several places, using the real timetables.
// Works in rounds: round 1 is every place reachable on one train, round 2 on two, and so on,
// so each result comes with its number of exchanges.
(function (root) {
  const DAY = 86400, WALK = 1.25, DETOUR = 1.3, STATION_ENTRY = 60;
  const REACH = 1600, FAR_REACH = 5000, ROUNDS = 6;

  function metres(aLat, aLon, bLat, bLon) {
    const y = (aLat - bLat) * 110950, x = (aLon - bLon) * 111320 * Math.cos((aLat + bLat) * Math.PI / 360);
    return Math.hypot(x, y);
  }
  const walkSeconds = m => m * DETOUR / WALK;

  function shiftDate(ymd, days) {
    const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6) + days));
    return d.toISOString().slice(0, 10).replace(/-/g, '');
  }
  function weekday(ymd) { // Monday = 0
    return (new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6))).getUTCDay() + 6) % 7;
  }

  function createRouter(data) {
    const S = data.stations, P = data.patterns, F = data.feeds, N = S.length;
    const links = S.map(() => []), change = new Array(N).fill(180);
    for (const [a, b, t] of data.transfers) a === b ? change[a] = t : links[a].push([b, t]);
    let cache = {};

    function activeSets(feed, date) {
      const g = feed.days[date] ?? feed.days[feed.typical[weekday(date)]];
      const on = new Set(feed.groups[g]);
      return feed.sets.map(s => s.some(x => on.has(x)));
    }
    const depart = (trip, i) => i === 0 ? trip.start : trip.start + (trip.prof[1] || trip.prof[0])[i - 1];
    const arrive = (trip, i) => trip.start + trip.prof[0][i - 1];

    // Trips running near the given hour, split into chains in which no train overtakes another.
    function timetable(date, hour) {
      const key = date + ':' + hour;
      if (cache.key === key) return cache;
      const from = hour * 3600 - 5 * 3600, to = hour * 3600 + 10 * 3600;
      const active = [-1, 0, 1].map(d => F.map(f => activeSets(f, shiftDate(date, d))));
      const chains = [], at = S.map(() => []);
      P.forEach((p, pi) => {
        const trips = [];
        for (let i = 0; i < p.t.length; i += 3) {
          for (let d = 0; d < 3; d++) {
            const start = p.t[i] + (d - 1) * DAY;
            if (start >= from && start <= to && active[d][p.f][p.t[i + 2]]) trips.push({ start, prof: data.profiles[p.t[i + 1]] });
          }
        }
        if (!trips.length) return;
        trips.sort((a, b) => a.start - b.start);
        const mine = [];
        for (const t of trips) {
          let home = mine.find(c => {
            const last = c[c.length - 1];
            if (last.prof === t.prof) return true;
            for (let i = 1; i < p.s.length; i++) if (arrive(t, i) < arrive(last, i) || depart(t, i) < depart(last, i)) return false;
            return true;
          });
          home ? home.push(t) : mine.push([t]);
        }
        for (const trips of mine) {
          const ci = chains.push({ pi, line: p.l, stops: p.s, flags: p.x, trips }) - 1;
          p.s.forEach((s, i) => at[s].push(ci, i));
        }
      });
      return cache = { key, chains, at };
    }

    function nearby(lat, lon) {
      const all = S.map((s, i) => [i, metres(lat, lon, s[1], s[2])]).sort((a, b) => a[1] - b[1]);
      let near = all.filter(x => x[1] <= REACH);
      if (!near.length) near = all.slice(0, 3).filter(x => x[1] <= FAR_REACH);
      return near.map(([i, m]) => [i, walkSeconds(m) + STATION_ENTRY]);
    }

    function route(origin, targets, date, time) {
      const { chains, at } = timetable(date, Math.floor(time / 3600));
      const bestArr = new Float64Array(N).fill(Infinity), bestReady = new Float64Array(N).fill(Infinity);
      const start = nearby(origin.lat, origin.lon);
      let ready = new Map();
      for (const [s, w] of start) {
        bestArr[s] = bestReady[s] = time + w;
        ready.set(s, { s, time: time + w, walk: w, prev: null });
      }
      const ends = targets.map(t => new Map(nearby(t.lat, t.lon)));
      const found = targets.map(() => []);

      for (let round = 1; round <= ROUNDS && ready.size; round++) {
        const queue = new Map();
        for (const s of ready.keys()) {
          const a = at[s];
          for (let k = 0; k < a.length; k += 2) if (!(queue.get(a[k]) <= a[k + 1])) queue.set(a[k], a[k + 1]);
        }
        const arrived = new Map();
        for (const [ci, first] of queue) {
          const { line, stops, flags, trips } = chains[ci];
          let n = -1, board = null, boardAt = 0;
          for (let i = first; i < stops.length; i++) {
            const s = stops[i], flag = flags ? flags[i] : 0;
            if (n >= 0 && !(flag & 2)) {
              const t = arrive(trips[n], i);
              if (t < bestArr[s]) {
                bestArr[s] = t;
                arrived.set(s, { s, time: t, line, from: stops[boardAt], dep: depart(trips[n], boardAt), hops: i - boardAt, chain: stops, at: i, prev: board });
              }
            }
            if (i === stops.length - 1 || (flag & 1)) continue;
            const r = ready.get(s);
            if (!r || (n >= 0 && r.time > depart(trips[n], i))) continue;
            let lo = 0, hi = n >= 0 ? n : trips.length;
            while (lo < hi) { const mid = (lo + hi) >> 1; depart(trips[mid], i) >= r.time ? hi = mid : lo = mid + 1; }
            if (lo < trips.length && lo !== n) { n = lo; board = r; boardAt = i; }
          }
        }
        targets.forEach((_, k) => {
          let best = null;
          for (const [s, w] of ends[k]) {
            const a = arrived.get(s);
            if (a && (!best || a.time + w < best.time)) best = { time: a.time + w, walk: w, last: a, exchanges: round - 1 };
          }
          if (best && !(found[k].length && found[k][found[k].length - 1].time <= best.time)) found[k].push(best);
        });
        ready = new Map();
        const offer = (s, t, walk, prev) => {
          if (t < bestReady[s]) { bestReady[s] = t; ready.set(s, { s, time: t, walk, prev }); }
        };
        for (const a of arrived.values()) offer(a.s, a.time + change[a.s], 0, a);
        for (const a of arrived.values()) for (const [b, t] of links[a.s]) offer(b, a.time + t, t, a);
      }

      return targets.map((target, k) => {
        const options = found[k].map(o => ({ seconds: o.time - time, exchanges: o.exchanges, legs: legs(o) }));
        const onFoot = walkSeconds(metres(origin.lat, origin.lon, target.lat, target.lon));
        const quickest = options.length ? options[options.length - 1].seconds : Infinity;
        if (onFoot <= Math.min(quickest, 3600)) return [{ seconds: onFoot, exchanges: 0, legs: [{ walk: onFoot }] }];
        // Take fewer exchanges when it costs no more than two minutes.
        const pick = options.find(o => o.seconds <= quickest + 120);
        return pick ? [pick, ...options.filter(o => o.exchanges < pick.exchanges).reverse()] : [];
      });
    }

    function legs(o) {
      const out = [{ walk: o.walk }];
      for (let a = o.last; a; a = a.prev && a.prev.prev) {
        out.unshift({ line: a.line, from: a.from, to: a.s, dep: a.dep, arr: a.time, hops: a.hops, via: a.chain.slice(a.at - a.hops, a.at + 1) });
        const r = a.prev;
        if (!r.prev || r.walk) out.unshift({ walk: r.walk, to: r.s, change: !!r.prev });
      }
      return out;
    }

    // Average travel time from every part of the map to a set of places, leaving at ten-minute
    // steps through the hour after `time`. Runs the timetable backwards from each place: for a
    // rising series of arrival deadlines it finds the latest moment you can be at each station.
    const LEAVES = [0, 10, 20, 30, 40, 50], STEP = 120, HORIZON = 4 * 3600, CELL = 200;
    const WAITS = 60 + Math.ceil((walkSeconds(REACH) + STATION_ENTRY) / 60);

    // For each station and each minute after `time`, the earliest arrival at the place.
    function arrivals(place, date, time) {
      const { chains, at } = timetable(date, Math.floor(time / 3600));
      const board = new Float64Array(N).fill(-Infinity), need = new Float64Array(N).fill(-Infinity);
      const out = new Float32Array(N * WAITS).fill(Infinity), filled = new Uint8Array(N);
      const ends = nearby(place.lat, place.lon);
      for (let by = time; by <= time + HORIZON + 3600; by += STEP) {
        let marked = new Set();
        const be = (s, t) => { if (t > need[s]) { need[s] = t; marked.add(s); } };
        for (const [s, w] of ends) be(s, by - w);
        for (let round = 0; round < ROUNDS && marked.size; round++) {
          const queue = new Map(), boarded = new Set();
          for (const s of marked) for (let k = 0; k < at[s].length; k += 2) if (!(queue.get(at[s][k]) >= at[s][k + 1])) queue.set(at[s][k], at[s][k + 1]);
          for (const [ci, last] of queue) {
            const { stops, flags, trips } = chains[ci];
            let n = -1;
            for (let i = last; i >= 0; i--) {
              const s = stops[i], flag = flags ? flags[i] : 0;
              if (n >= 0 && !(flag & 1)) {
                const d = depart(trips[n], i);
                if (d > board[s]) { board[s] = d; boarded.add(s); }
              }
              if (i === 0 || (flag & 2) || (n >= 0 && need[s] < arrive(trips[n], i))) continue;
              let lo = Math.max(n, 0), hi = trips.length;
              while (lo < hi) { const mid = (lo + hi) >> 1; arrive(trips[mid], i) > need[s] ? hi = mid : lo = mid + 1; }
              if (lo - 1 > n) n = lo - 1;
            }
          }
          marked = new Set();
          for (const s of boarded) {
            be(s, board[s] - change[s]);
            for (const [q, t] of linksInto[s]) be(q, board[s] - t);
          }
        }
        for (let s = 0; s < N; s++) while (filled[s] < WAITS && time + filled[s] * 60 <= board[s]) out[s * WAITS + filled[s]++] = by;
      }
      return out;
    }

    const linksInto = S.map(() => []);
    links.forEach((list, a) => list.forEach(([b, t]) => linksInto[b].push([a, t])));

    // The grid is even in Web Mercator, so it can be laid straight onto the map.
    const mercY = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)), unmercY = y => (Math.atan(Math.exp(y)) - Math.PI / 4) * 360 / Math.PI;
    const PAD = .03, west = Math.min(...S.map(s => s[2])) - PAD, east = Math.max(...S.map(s => s[2])) + PAD;
    const north = Math.max(...S.map(s => s[1])) + PAD, south = Math.min(...S.map(s => s[1])) - PAD;
    const cols = Math.ceil((east - west) * 111320 * Math.cos(40.75 * Math.PI / 180) / CELL);
    const rows = Math.ceil((mercY(north) - mercY(south)) / ((east - west) * Math.PI / 180 / cols));
    const colOf = lon => (lon - west) / (east - west) * cols, rowOf = lat => (mercY(north) - mercY(lat)) / (mercY(north) - mercY(south)) * rows;
    const lonOf = c => west + (c + .5) / cols * (east - west), latOf = r => unmercY(mercY(north) - (r + .5) / rows * (mercY(north) - mercY(south)));

    async function heat(places, date, time, stop) {
      const total = new Float32Array(cols * rows), K = LEAVES.length;
      for (const place of places) {
        await new Promise(r => setTimeout(r));   // let the page redraw between places
        if (stop && stop()) return null;
        const from = arrivals(place, date, time), best = new Float32Array(cols * rows * K).fill(Infinity);
        S.forEach((st, s) => {
          const r0 = rowOf(st[1]), c0 = colOf(st[2]), reach = Math.ceil(REACH / CELL) + 1;
          for (let r = Math.max(0, Math.floor(r0 - reach)); r <= Math.min(rows - 1, r0 + reach); r++) {
            const lat = latOf(r);
            for (let c = Math.max(0, Math.floor(c0 - reach)); c <= Math.min(cols - 1, c0 + reach); c++) {
              const m = metres(lat, lonOf(c), st[1], st[2]);
              if (m > REACH) continue;
              const w = (walkSeconds(m) + STATION_ENTRY) / 60, cell = (r * cols + c) * K;
              for (let k = 0; k < K; k++) {
                // trains leave on whole minutes, so round the walk up
                const t = from[s * WAITS + Math.min(Math.ceil(LEAVES[k] + w), WAITS - 1)] - STEP / 2 - time - LEAVES[k] * 60;   // the deadline step overstates by half a step
                if (t < best[cell + k]) best[cell + k] = t;
                else if (best[cell + k] === Infinity) best[cell + k] = HORIZON;
              }
            }
          }
        });
        for (let i = 0; i < total.length; i++) {
          if (best[i * K] === Infinity) { total[i] = NaN; continue; }
          const foot = walkSeconds(metres(latOf(Math.floor(i / cols)), lonOf(i % cols), place.lat, place.lon));
          let sum = 0;
          for (let k = 0; k < K; k++) sum += Math.min(best[i * K + k], foot);
          total[i] += sum / K / places.length;
        }
      }
      return {
        cols, rows, seconds: total, bounds: { west, east, north, south },
        read(lat, lon) {
          const c = Math.floor(colOf(lon)), r = Math.floor(rowOf(lat));
          return c < 0 || r < 0 || c >= cols || r >= rows ? NaN : total[r * cols + c];
        }
      };
    }

    // Is a point inside an area given as polygons of [lon, lat] rings?
    function inRing(x, y, ring) {
      let odd = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, ay] = ring[i], [bx, by] = ring[j];
        if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) odd = !odd;
      }
      return odd;
    }
    const within = (lat, lon, polygons) => polygons.some(rings => inRing(lon, lat, rings[0]) && !rings.slice(1).some(r => inRing(lon, lat, r)));

    // About 80 evenly spaced points inside such an area.
    function pointsIn(polygons) {
      const kx = 111320 * Math.cos(40.7 * Math.PI / 180), ky = 110950;
      const size = r => Math.abs(r.reduce((t, p, i) => { const q = r[(i + 1) % r.length]; return t + (p[0] * q[1] - q[0] * p[1]); }, 0)) / 2 * kx * ky;
      const area = polygons.reduce((t, rings) => t + size(rings[0]), 0), gap = Math.max(60, Math.sqrt(area / 80));
      const xs = polygons.flatMap(r => r[0].map(p => p[0])), ys = polygons.flatMap(r => r[0].map(p => p[1])), out = [];
      const [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      for (let y = s + gap / ky / 2; y < n; y += gap / ky) for (let x = w + gap / kx / 2; x < e; x += gap / kx) if (within(y, x, polygons)) out.push({ lat: y, lon: x });
      return out;
    }

    // Trips from every point to every target, summed up per target.
    function spread(points, targets, date, time) {
      const trips = points.map(p => route(p, targets, date, time).map(t => t[0] && { ...t[0], start: p }));
      return targets.map((_, k) => {
        const best = trips.map(t => t[k]).filter(Boolean).sort((a, b) => a.seconds - b.seconds);
        if (!best.length) return null;
        const ways = new Map();
        for (const b of best) {
          const lines = b.legs.filter(l => l.line).map(l => l.line), key = lines.join();
          const w = ways.get(key) || { n: 0, lines, trips: [] }; w.n++; w.trips.push(b); ways.set(key, w);
        }
        // the main range leaves out the nearest and farthest tenth, which are mostly odd corners
        const most = list => [.1, .9].map(f => list[Math.round((list.length - 1) * f)]);
        const times = best.map(b => b.seconds), exchanges = best.map(b => b.exchanges).sort((a, b) => a - b);
        const common = [...ways.values()].sort((a, b) => b.n - a.n)[0];
        return { most: most(times), all: [times[0], times[times.length - 1]], exchanges: most(exchanges), usual: common.lines, example: common.trips[common.trips.length >> 1] };
      });
    }

    return { route, heat, metres, within, pointsIn, spread };
  }

  root.createRouter = createRouter;
})(typeof window === 'undefined' ? globalThis : window);
