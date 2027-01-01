// Independent verifier: no import of production scoring/search.
const fs = require("node:fs"),
  crypto = require("node:crypto");
const die = (m) => {
  throw new Error(m);
};
function normalize(x) {
  if (x === null || typeof x !== "object") return x;
  if (Array.isArray(x)) return x.map(normalize);
  return Object.fromEntries(
    Object.keys(x)
      .sort()
      .map((k) => [k, normalize(x[k])]),
  );
}
function gcd(a, b) {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a || 1n;
}
function rat(v) {
  if (typeof v !== "string" || !/^-?\d+(\/\d+)?$/.test(v)) die("Bad rational");
  let [n, d = "1"] = v.split("/").map(BigInt);
  d = BigInt(d);
  if (d <= 0n || gcd(n, d) !== 1n) die("Nonreduced rational");
  return [n, d];
}
function check(a, c) {
  const rev = crypto
    .createHash("sha256")
    .update(JSON.stringify(normalize(a)))
    .digest("hex");
  if (rev !== c.revision) die("Atlas revision mismatch");
  if (!["silent", "iris", "echo"].includes(c.mode)) die("Unknown channel");
  const w = [...a.worlds]
    .sort((a, b) => a.id.localeCompare(b.id))
    .flatMap((x) =>
      c.amended && x.link === "clear"
        ? [
            { ...x, label: x.id + ":clear" },
            { ...x, link: "lost", label: x.id + ":lost" },
          ]
        : [{ ...x, label: c.amended ? x.id + ":" + x.link : x.id }],
    );
  if (JSON.stringify(w.map((x) => x.label)) !== JSON.stringify(c.caseOrder))
    die("Case order mismatch");
  const H = a.weights.length;
  function simulate(world, policy) {
    let earned = 0,
      miss = false,
      iris = "",
      echo = "",
      keys = [];
    for (let t = 0; t < H; t++) {
      let symbol = "_";
      const after = t >= a.sendAfter;
      if (after && c.mode !== "silent")
        symbol =
          world.link === "lost"
            ? "?"
            : (c.mode === "iris" ? iris : echo)[a.sendAfter - 1];
      const k1 = [
        "iris",
        world.iris.substring(0, t + 1),
        iris,
        c.mode === "echo" ? symbol : "_",
      ].join("/");
      const k2 = [
        "echo",
        world.echo.substring(0, t + 1),
        echo,
        c.mode === "iris" ? symbol : "_",
      ].join("/");
      if (![0, 1].includes(policy[k1]))
        return {
          need: k1,
          upper: earned + a.weights.slice(t).reduce((x, y) => x + y, 0),
        };
      if (![0, 1].includes(policy[k2]))
        return {
          need: k2,
          upper: earned + a.weights.slice(t).reduce((x, y) => x + y, 0),
        };
      keys.push(k1, k2);
      const i = policy[k1],
        e = policy[k2];
      iris += i;
      echo += e;
      const tile = world.tiles[t].charAt(2 * i + e);
      if (tile === "X" || (tile === "-" && miss)) return { broken: true };
      if (tile === "+") earned += a.weights[t];
      miss = tile === "-";
    }
    return { earned, upper: earned, keys };
  }
  const no = c.status === "No safe policy";
  let weights = null,
    bound = null,
    scale = null;
  if (!no) {
    if (
      c.status !== "certified" ||
      !Array.isArray(c.entries) ||
      !c.entries.length
    )
      die("Missing supported lottery");
    const [vn, vd] = rat(c.value),
      qq = c.worldWeights.map(rat);
    if (c.worldWeights.length !== w.length || qq.some(([n]) => n < 0n))
      die("Invalid world weights");
    scale = qq.reduce((x, [, d]) => (x / gcd(x, d)) * d, vd);
    weights = qq.map(([n, d]) => n * (scale / d));
    if (weights.reduce((x, y) => x + y, 0n) !== scale)
      die("World weights do not sum to one");
    bound = vn * (scale / vd);
    const tickets = BigInt(c.tickets);
    if (tickets <= 0n) die("Invalid ticket count");
    let total = 0n;
    const expectations = w.map(() => 0n);
    for (const entry of c.entries) {
      const k = BigInt(entry.weight);
      if (k <= 0n) die("Invalid ticket weight");
      total += k;
      const [pn, pd] = rat(entry.probability);
      if (pn * tickets !== k * pd) die("Ticket probability mismatch");
      const rows = w.map((world) => simulate(world, entry.policy));
      if (rows.some((x) => x.broken || x.need))
        die("Supported policy is unsafe or incomplete");
      const pay = rows.map((x) => x.earned),
        keys = new Set(rows.flatMap((x) => x.keys));
      if (Object.keys(entry.policy).some((k) => !keys.has(k)))
        die("Policy has unreachable keys");
      if (JSON.stringify(pay) !== JSON.stringify(entry.pay))
        die("Supported score vector mismatch");
      const u = pay.reduce((s, x, i) => s + BigInt(x) * weights[i], 0n);
      if (u !== bound)
        die("Supported policy does not attain claimed upper bound");
      pay.forEach((p, i) => (expectations[i] += BigInt(p) * k));
    }
    if (total !== tickets) die("Ticket counts do not sum");
    if (expectations.some((x) => x * vd < vn * tickets))
      die("Lottery below claimed value");
    if (c.expectations.length !== w.length) die("Expectation count mismatch");
    c.expectations.forEach((v, i) => {
      const [n, d] = rat(v);
      if (n * tickets !== expectations[i] * d) die("Expectation mismatch");
    });
    const [un, ud] = rat(c.upper);
    if (un * vd !== vn * ud) die("Upper/lower mismatch");
  }
  // Independent exhaustive branch-and-bound: first missing local action, never branch on unreachable histories.
  // An irreversible fracture eliminates every extension. The remaining positive weights bound every possible completion.
  let visited = 0,
    pruned = 0;
  const table = {};
  function visit() {
    visited++;
    const r = w.map((world) => simulate(world, table));
    if (r.some((x) => x.broken)) {
      pruned++;
      return;
    }
    if (
      !no &&
      r.reduce((s, x, i) => s + BigInt(x.upper) * weights[i], 0n) <= bound
    ) {
      pruned++;
      return;
    }
    const need = r.find((x) => x.need)?.need;
    if (!need)
      die(
        no
          ? "Safe policy contradicts impossibility"
          : "A safe policy exceeds the claimed upper bound",
      );
    for (const bit of [0, 1]) {
      table[need] = bit;
      visit();
    }
    delete table[need];
  }
  visit();
  return {
    accepted: true,
    value: no ? null : c.value,
    caseOrder: c.caseOrder,
    visited,
    pruned,
  };
}
module.exports = { check };
if (require.main === module) {
  try {
    const a = JSON.parse(fs.readFileSync(process.argv[2])),
      c = JSON.parse(fs.readFileSync(process.argv[3]));
    console.log(JSON.stringify(check(a, c), null, 2));
  } catch (e) {
    console.error("REJECTED:", e.message);
    process.exitCode = 1;
  }
}
