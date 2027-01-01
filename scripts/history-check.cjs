const fs = require("node:fs");
function model(s, op) {
  const c = op.command,
    a = op.actor;
  const old = s.receipts.find((r) => r.actor === a && r.key === c.key);
  if (old)
    return JSON.stringify(old.command) === JSON.stringify(c)
      ? { code: 200, state: s, receipt: old.version }
      : { code: 409, state: s };
  if (a !== (c.action === "choose" ? c.seat : "keeper"))
    return { code: 403, state: s };
  const n = structuredClone(s);
  if (c.action === "open") {
    if (s.phase !== "Asleep" || c.version !== s.version)
      return { code: 409, state: s };
    n.phase = "Dreaming";
  } else if (c.action === "choose") {
    if (
      s.phase !== "Dreaming" ||
      c.beat !== s.trace.length + 1 ||
      s.pending[a] !== undefined
    )
      return { code: 409, state: s };
    n.pending[a] = c.bit;
    if (n.pending.iris !== undefined && n.pending.echo !== undefined) {
      n.trace.push(n.pending);
      n.pending = {};
      if (n.trace.length === n.H) n.phase = "Awake";
    }
  } else if (c.action === "publish") {
    if (s.phase !== "Awake" || c.version !== s.version)
      return { code: 409, state: s };
    n.phase = "Published";
  } else return { code: 400, state: s };
  n.version++;
  n.receipts.push({ actor: a, key: c.key, command: c, version: n.version });
  return { code: 200, state: n, receipt: n.version };
}
function check(history, initial, final) {
  const entries = history
    .slice()
    .sort((a, b) => a.started - b.started || a.opId.localeCompare(b.opId));
  const contradictions = [];
  function attempt(list, checkFinal) {
    function walk(s, remaining, order) {
      if (!remaining.length) {
        if (
          checkFinal &&
          final &&
          (s.version !== final.version ||
            s.phase !== final.phase ||
            JSON.stringify(s.trace.map((f) => [f.iris, f.echo])) !==
              JSON.stringify(final.trace.map((f) => [f.iris, f.echo])))
        )
          return null;
        return order;
      }
      for (const op of remaining) {
        if (
          remaining.some(
            (other) => other.opId !== op.opId && other.finished < op.started,
          )
        )
          continue;
        const r = model(s, op);
        if (r.code !== op.status) {
          contradictions.push({
            order,
            op: op.opId,
            expected: r.code,
            observed: op.status,
            version: s.version,
          });
          continue;
        }
        if (
          r.code === 200 &&
          op.response?.version !== undefined &&
          op.actor === "keeper" &&
          op.response.version !== r.receipt
        ) {
          contradictions.push({
            order,
            op: op.opId,
            expected: r.receipt,
            observed: op.response.version,
          });
          continue;
        }
        const legal = walk(
          r.state,
          remaining.filter((x) => x.opId !== op.opId),
          [...order, op.opId],
        );
        if (legal) return legal;
      }
      return null;
    }
    return walk(structuredClone(initial), list, []);
  }
  const order = attempt(entries, true);
  if (order) return { accepted: true, order };
  let prefix = entries.length;
  for (let i = 1; i <= entries.length; i++)
    if (!attempt(entries.slice(0, i), false)) {
      prefix = i;
      break;
    }
  return {
    accepted: false,
    prefix: entries.slice(0, prefix),
    contradictions: contradictions.slice(0, 100),
  };
}
module.exports = { check };
if (require.main === module) {
  const d = JSON.parse(fs.readFileSync(process.argv[2]));
  const r = check(d.history, d.initial, d.final);
  console.log(JSON.stringify(r, null, 2));
  if (!r.accepted) process.exitCode = 1;
}
