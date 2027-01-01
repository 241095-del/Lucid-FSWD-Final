const fs = require("fs"),
  { login, request } = require("./rehearsal.cjs"),
  { randomUUID } = require("crypto");
const base = process.env.BASE_URL || "http://127.0.0.1:3000",
  seed = 241095,
  os = require("os");
(async () => {
  const tokens = Object.fromEntries(
    await Promise.all(
      ["keeper", "iris", "echo"].map(async (r) => [r, await login(r)]),
    ),
  );
  const suffix = Date.now().toString(36),
    paths = Array.from(
      { length: 150 },
      (_, i) => "api/dive/load-" + suffix + "-" + i,
    );
  for (const p of paths)
    await request(p, tokens.keeper, {
      action: "open",
      world: "D",
      channel: "iris",
      version: 0,
      key: randomUUID(),
    });
  // exactly 100 warmups before starting measurement.
  for (let i = 0; i < 100; i++) await request(paths[i], tokens.iris);
  const result = [];
  async function op(kind, client, path, role, body, expected = [200]) {
    const start = performance.now();
    let status = 0,
      error = null;
    try {
      const r = await fetch(base + "/" + path, {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: "Bearer " + tokens[role],
          "Content-Type": "application/json",
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
      status = r.status;
      await r.arrayBuffer();
    } catch (e) {
      error = String(e);
    }
    result.push({
      kind,
      client,
      path,
      status,
      durationMs: performance.now() - start,
      expected: expected.includes(status),
      error,
    });
    return status;
  }
  const commands = paths.map((p, i) => ({
    iris: {
      action: "choose",
      seat: "iris",
      beat: 1,
      bit: i % 2,
      key: randomUUID(),
    },
    echo: {
      action: "choose",
      seat: "echo",
      beat: 1,
      bit: i % 2,
      key: randomUUID(),
    },
  }));
  let index = 0;
  await Promise.all(
    Array.from({ length: 15 }, (_, client) =>
      (async () => {
        for (;;) {
          const i = index++;
          if (i >= 150) break;
          await Promise.all([
            op("pair", client * 2, paths[i], "iris", commands[i].iris),
            op("pair", client * 2 + 1, paths[i], "echo", commands[i].echo),
          ]);
        }
      })(),
    ),
  );
  const jobs = [
    ...Array.from(
      { length: 100 },
      (_, i) => () => op("retry", i % 30, paths[i], "iris", commands[i].iris),
    ),
    ...Array.from(
      { length: 100 },
      (_, i) => () => op("historical", i % 30, paths[i] + "?at=1", "keeper"),
    ),
    ...Array.from(
      { length: 20 },
      (_, i) => () =>
        op(
          "policy",
          i % 30,
          paths[i] + "/certificate?channel=silent",
          "keeper",
        ),
    ),
    ...Array.from(
      { length: 980 },
      (_, i) => () =>
        op("live-read", i % 30, paths[i % 150], i % 2 ? "iris" : "echo"),
    ),
  ];
  index = 0;
  await Promise.all(
    Array.from({ length: 30 }, async () => {
      for (;;) {
        const i = index++;
        if (i >= jobs.length) break;
        await jobs[i]();
      }
    }),
  );
  const durations = result
      .filter((x) => x.kind === "live-read" && x.status === 200)
      .map((x) => x.durationMs)
      .sort((a, b) => a - b),
    errors = result.filter((x) => !x.expected).length;
  const summary = {
    seed,
    hardware: {
      cpus: os.cpus().length,
      model: os.cpus()[0]?.model,
      memory: os.totalmem(),
    },
    base,
    measured: result.length,
    warmups: 100,
    clients: 30,
    p95Live: durations[Math.ceil(0.95 * durations.length) - 1],
    unexpected: errors,
    unexpectedRate: errors / result.length,
    mix: Object.fromEntries(
      [...new Set(result.map((x) => x.kind))].map((k) => [
        k,
        result.filter((x) => x.kind === k).length,
      ]),
    ),
  };
  fs.mkdirSync("exports", { recursive: true });
  fs.writeFileSync(
    "exports/workload-" + suffix + ".json",
    JSON.stringify({ summary, observations: result }, null, 2),
  );
  console.log(summary);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
