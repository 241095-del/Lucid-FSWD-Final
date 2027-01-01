"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const modes = ["silent", "iris", "echo"],
  seats = ["iris", "echo"];
const fail = (m) => {
  throw Error(m);
};
const exactFields = (o, keys) =>
  o &&
  typeof o === "object" &&
  !Array.isArray(o) &&
  Object.keys(o).sort().join("|") === keys.slice().sort().join("|");
const canonical = (o) =>
  Array.isArray(o)
    ? "[" + o.map(canonical).join(",") + "]"
    : o && typeof o === "object"
      ? "{" +
        Object.keys(o)
          .sort()
          .map((k) => JSON.stringify(k) + ":" + canonical(o[k]))
          .join(",") +
        "}"
      : JSON.stringify(o);
function validate(a) {
  if (
    !exactFields(a, ["title", "weights", "sendAfter", "worlds"]) ||
    typeof a.title !== "string" ||
    !a.title.trim()
  )
    fail("Invalid atlas fields/title");
  const h = a.weights?.length;
  if (
    !Array.isArray(a.weights) ||
    ![2, 3].includes(h) ||
    a.weights.some((x) => !Number.isInteger(x) || x < 1 || x > 9) ||
    !Number.isInteger(a.sendAfter) ||
    a.sendAfter < 1 ||
    a.sendAfter >= h
  )
    fail("Invalid weights/sendAfter");
  if (!Array.isArray(a.worlds) || a.worlds.length < 2 || a.worlds.length > 8)
    fail("Expected 2–8 worlds");
  const ids = new Set();
  for (const w of a.worlds) {
    if (
      !exactFields(w, ["id", "place", "iris", "echo", "link", "tiles"]) ||
      typeof w.id !== "string" ||
      !/^[A-Z]$/.test(w.id) ||
      ids.has(w.id) ||
      typeof w.place !== "string" ||
      !w.place.trim() ||
      !["clear", "lost"].includes(w.link)
    )
      fail("Invalid world fields, id, place or link");
    for (const seat of seats)
      if (
        typeof w[seat] !== "string" ||
        w[seat].length !== h ||
        !/^[01]+$/.test(w[seat])
      )
        fail("Invalid " + seat + " signal");
    if (
      !Array.isArray(w.tiles) ||
      w.tiles.length !== h ||
      w.tiles.some((t) => typeof t !== "string" || !/^[+X-]{4}$/.test(t))
    )
      fail("Invalid tiles");
    ids.add(w.id);
  }
  return a;
}
function revision(a) {
  return crypto.createHash("sha256").update(canonical(a)).digest("hex");
}
function readAtlas(file) {
  const raw = fs.readFileSync(file);
  if (raw.length > 65536) fail("Atlas exceeds 64KiB");
  const atlas = validate(JSON.parse(raw));
  return {
    atlas,
    revision: revision(atlas),
    canonical: canonical(atlas),
    originalBase64: raw.toString("base64"),
  };
}
function cases(a, amended = false) {
  return [...a.worlds]
    .sort((x, y) => (x.id < y.id ? -1 : 1))
    .flatMap((w) =>
      amended && w.link === "clear"
        ? [
            { ...w, case: w.id + ":clear" },
            { ...w, link: "lost", case: w.id + ":lost" },
          ]
        : [{ ...w, case: amended ? w.id + ":" + w.link : w.id }],
    );
}
function key(a, w, seat, trace, mode) {
  const t = trace.length;
  const msg =
    mode !== "silent" && mode !== seat && t >= a.sendAfter
      ? w.link === "lost"
        ? "?"
        : String(trace[a.sendAfter - 1][mode])
      : "_";
  return [
    seat,
    w[seat].slice(0, t + 1),
    trace.map((f) => f[seat]).join(""),
    msg,
  ].join("/");
}
function replay(a, w, trace) {
  let total = 0,
    miss = false,
    broken = false,
    firstFracture = null;
  const log = [];
  for (let t = 0; t < trace.length; t++) {
    const f = trace[t],
      position = 2 * f.iris + f.echo,
      tile = w.tiles[t][position];
    if (tile === "X" || (tile === "-" && miss)) {
      if (!broken)
        firstFracture = {
          beat: t + 1,
          reason: tile === "X" ? "X" : "consecutive misses",
        };
      broken = true;
    }
    miss = tile === "-";
    const points = tile === "+" ? a.weights[t] : 0;
    total += points;
    log.push({
      beat: t + 1,
      iris: f.iris,
      echo: f.echo,
      position,
      tile,
      points,
      total,
      broken,
    });
  }
  return {
    total,
    broken,
    eligibleScore: broken ? null : total,
    firstFracture,
    log,
  };
}
function simulate(a, w, policy, mode) {
  const trace = [],
    keys = [];
  for (let t = 0; t < a.weights.length; t++) {
    const f = {};
    for (const seat of seats) {
      const k = key(a, w, seat, trace, mode);
      keys.push(k);
      if (policy[k] !== 0 && policy[k] !== 1)
        return { need: k, trace, keys, ...replay(a, w, trace) };
      f[seat] = policy[k];
    }
    trace.push(f);
  }
  return { need: null, trace, keys, ...replay(a, w, trace) };
}
function canonicalTable(p) {
  return Object.keys(p)
    .sort()
    .map((k) => k + "=" + p[k])
    .join("\n");
}
function evaluate(a, p, mode, amended = false) {
  if (!modes.includes(mode)) fail("Invalid mode");
  const rows = cases(a, amended).map((w) => ({
    world: w.case,
    ...simulate(a, w, p, mode),
  }));
  const pay = rows.map((r) => r.total);
  return {
    rows,
    pay,
    safe: rows.every((r) => !r.broken && !r.need),
    floor: Math.min(...pay),
    sum: pay.reduce((s, x) => s + x, 0),
  };
}
function enumerate(a, mode, amended = false) {
  validate(a);
  if (!modes.includes(mode)) fail("Invalid mode");
  const ws = cases(a, amended),
    h = a.weights.length,
    n = ws.length,
    traces = ws.map(() => []),
    totals = ws.map(() => 0),
    misses = ws.map(() => false),
    p = {},
    vectors = new Map();
  let explored = 0,
    excluded = 0,
    leaves = 0;
  const start = performance.now();
  function beat(t) {
    if (t === h) {
      leaves++;
      const id = totals.join(","),
        old = vectors.get(id);
      // Retain canonical lexicographically earliest reachable table for this vector.
      const c = canonicalTable(p);
      if (!old || c < old.canonical)
        vectors.set(id, {
          pay: totals.slice(),
          floor: Math.min(...totals),
          sum: totals.reduce((s, x) => s + x, 0),
          policy: { ...p },
          canonical: c,
        });
      return;
    }
    const pairs = ws.map((w, i) =>
      seats.map((s) => key(a, w, s, traces[i], mode)),
    );
    const incident = new Map();
    for (let i = 0; i < n; i++)
      for (const k of pairs[i]) {
        if (!incident.has(k)) incident.set(k, []);
        incident.get(k).push(i);
      }
    const keys = [...incident.keys()].sort(
      (x, y) =>
        incident.get(y).length - incident.get(x).length || (x < y ? -1 : 1),
    );
    function branch(j) {
      explored++;
      if (j === keys.length) {
        const old = misses.slice();
        for (let i = 0; i < n; i++) {
          const [ik, ek] = pairs[i],
            f = { iris: p[ik], echo: p[ek] },
            tile = ws[i].tiles[t][2 * f.iris + f.echo];
          traces[i].push(f);
          misses[i] = tile === "-";
          if (tile === "+") totals[i] += a.weights[t];
        }
        beat(t + 1);
        for (let i = 0; i < n; i++) {
          const f = traces[i].pop();
          if (ws[i].tiles[t][2 * f.iris + f.echo] === "+")
            totals[i] -= a.weights[t];
          misses[i] = old[i];
        }
        return;
      }
      const k = keys[j];
      for (let b = 0; b < 2; b++) {
        p[k] = b;
        let ok = true;
        for (const i of incident.get(k)) {
          const [ik, ek] = pairs[i];
          if (p[ik] === undefined || p[ek] === undefined) continue;
          const tile = ws[i].tiles[t][2 * p[ik] + p[ek]];
          if (tile === "X" || (tile === "-" && misses[i])) {
            ok = false;
            break;
          }
        }
        if (ok) branch(j + 1);
        else excluded++;
      }
      delete p[k];
    }
    branch(0);
  }
  beat(0);
  const catalogue = [...vectors.values()].sort(
    (x, y) =>
      y.floor - x.floor ||
      y.sum - x.sum ||
      (x.canonical < y.canonical ? -1 : x.canonical > y.canonical ? 1 : 0),
  );
  return {
    mode,
    amended,
    revision: revision(a),
    caseOrder: ws.map((w) => w.case),
    explored,
    excluded,
    leaves,
    count: catalogue.length,
    ms: performance.now() - start,
    heapBytes: process.memoryUsage().heapUsed,
    catalogue,
    leaders: catalogue
      .slice(0, 12)
      .map((x) => ({ ...x, ...evaluate(a, x.policy, mode, amended) })),
    best: catalogue[0] || null,
  };
}
const gcd = (a, b) => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) {
    [a, b] = [b, a % b];
  }
  return a || 1n;
};
class F {
  constructor(n, d = 1n) {
    n = BigInt(n);
    d = BigInt(d);
    if (d === 0n) fail("Zero denominator");
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcd(n, d);
    this.n = n / g;
    this.d = d / g;
  }
  add(b) {
    return new F(this.n * b.d + b.n * this.d, this.d * b.d);
  }
  sub(b) {
    return new F(this.n * b.d - b.n * this.d, this.d * b.d);
  }
  mul(b) {
    return new F(this.n * b.n, this.d * b.d);
  }
  div(b) {
    return new F(this.n * b.d, this.d * b.n);
  }
  cmp(b) {
    const x = this.n * b.d - b.n * this.d;
    return x < 0n ? -1 : x > 0n ? 1 : 0;
  }
  str() {
    return this.d === 1n ? String(this.n) : this.n + "/" + this.d;
  }
}
const Z = new F(0),
  O = new F(1);
const lcm = (a, b) => (a / gcd(a, b)) * b;
function parseF(s) {
  const v = String(s).split("/");
  if (v.length > 2 || !v.every((x) => /^-?[0-9]+$/.test(x)))
    fail("Invalid fraction");
  return new F(v[0], v[1] || 1);
}
function solve(a, mode, amended = false, found) {
  const s = found || enumerate(a, mode, amended);
  if (!s.count)
    return {
      mode,
      amended,
      revision: s.revision,
      caseOrder: s.caseOrder,
      status: "No safe policy",
      count: 0,
      explored: s.explored,
      excluded: s.excluded,
    };
  // Dominated vectors cannot improve the guarantee. Complement payoff so a packing LP has only one row per world.
  const all = s.catalogue;
  const cand = all.filter(
    (v, i) =>
      !all.some(
        (u, j) =>
          i !== j &&
          u.pay.every((x, k) => x >= v.pay[k]) &&
          u.pay.some((x, k) => x > v.pay[k]),
      ),
  );
  const n = s.caseOrder.length,
    m = cand.length,
    cols = m + n,
    M = a.weights.reduce((s, x) => s + x, 0) + 1;
  const tab = Array.from({ length: n + 1 }, (_, i) =>
    Array.from(
      { length: cols + 1 },
      (_, j) =>
        new F(
          i === n
            ? j < m
              ? -1
              : 0
            : j < m
              ? M - cand[j].pay[i]
              : j === m + i || j === cols
                ? 1
                : 0,
        ),
    ),
  );
  const basis = Array.from({ length: n }, (_, i) => m + i);
  let pivots = 0;
  for (;;) {
    let enter = -1;
    for (let j = 0; j < cols; j++)
      if (tab[n][j].n < 0n) {
        enter = j;
        break;
      }
    if (enter < 0) break;
    let out = -1;
    for (let i = 0; i < n; i++)
      if (
        tab[i][enter].n > 0n &&
        (out < 0 ||
          tab[i][cols]
            .div(tab[i][enter])
            .cmp(tab[out][cols].div(tab[out][enter])) < 0 ||
          (tab[i][cols]
            .div(tab[i][enter])
            .cmp(tab[out][cols].div(tab[out][enter])) === 0 &&
            basis[i] < basis[out]))
      )
        out = i;
    if (out < 0) fail("Unexpected unbounded LP");
    const pivot = tab[out][enter];
    tab[out] = tab[out].map((x) => x.div(pivot));
    for (let i = 0; i <= n; i++)
      if (i !== out && tab[i][enter].n !== 0n) {
        const f = tab[i][enter];
        tab[i] = tab[i].map((x, j) => x.sub(f.mul(tab[out][j])));
      }
    basis[out] = enter;
    if (++pivots > 20000) fail("Pivot limit exceeded");
  }
  const scale = tab[n][cols],
    value = new F(M).sub(O.div(scale));
  const prob = Array(m).fill(Z);
  for (let i = 0; i < n; i++)
    if (basis[i] < m) prob[basis[i]] = tab[i][cols].div(scale);
  const q = Array.from({ length: n }, (_, i) => tab[n][m + i].div(scale));
  const support = prob.map((p, j) => ({ p, j })).filter((x) => x.p.n > 0n);
  const den = support.reduce((d, x) => lcm(d, x.p.d), 1n);
  const entries = support.map(({ p, j }) => ({
    probability: p.str(),
    weight: String(p.n * (den / p.d)),
    policy: cand[j].policy,
    pay: cand[j].pay,
  }));
  const pay = Array.from({ length: n }, (_, i) =>
    support.reduce((x, { p, j }) => x.add(p.mul(new F(cand[j].pay[i]))), Z),
  );
  const upper = all.reduce((max, row) => {
    const u = q.reduce((t, p, i) => t.add(p.mul(new F(row.pay[i]))), Z);
    return u.cmp(max) > 0 ? u : max;
  }, Z);
  if (
    upper.cmp(value) !== 0 ||
    pay.some((x) => x.cmp(value) < 0) ||
    q.reduce((t, x) => t.add(x), Z).cmp(O) !== 0
  )
    fail("Internal certificate failure");
  return {
    status: "certified",
    mode,
    amended,
    revision: s.revision,
    caseOrder: s.caseOrder,
    count: s.count,
    explored: s.explored,
    excluded: s.excluded,
    entries,
    tickets: String(den),
    worldWeights: q.map((x) => x.str()),
    expectations: pay.map((x) => x.str()),
    value: value.str(),
    upper: upper.str(),
    tightWorlds: s.caseOrder.filter((_, i) => pay[i].cmp(value) === 0),
    pivots,
  };
}
function keeper(a) {
  return cases(a).map((w) => {
    let best = null;
    const walk = (trace) => {
      if (trace.length === a.weights.length) {
        const r = replay(a, w, trace);
        if (!r.broken && (!best || r.total > best.total))
          best = { trace: trace.slice(), ...r };
        return;
      }
      for (let i = 0; i < 4; i++)
        walk([...trace, { iris: i >> 1, echo: i & 1 }]);
    };
    walk([]);
    return { world: w.id, best };
  });
}
function infoMap(a, policy, mode, beat) {
  return cases(a).map((w) => {
    const r = simulate(a, w, policy, mode),
      trace = r.trace.slice(0, beat - 1),
      prev = replay(a, w, trace);
    return {
      world: w.id,
      iris: key(a, w, "iris", trace, mode),
      echo: key(a, w, "echo", trace, mode),
      allowed: [0, 1, 2, 3]
        .filter(
          (i) =>
            !prev.broken &&
            !replay(a, w, [...trace, { iris: i >> 1, echo: i & 1 }]).broken,
        )
        .map((i) => "" + (i >> 1) + (i & 1)),
    };
  });
}
module.exports = {
  validate,
  readAtlas,
  revision,
  canonical,
  cases,
  key,
  replay,
  simulate,
  evaluate,
  enumerate,
  solve,
  keeper,
  infoMap,
  canonicalTable,
  F,
  parseF,
};
