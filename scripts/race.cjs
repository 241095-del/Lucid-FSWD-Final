const { login, request } = require("./rehearsal.cjs"),
  { check } = require("./history-check.cjs"),
  fs = require("fs"),
  crypto = require("crypto");
const base = process.env.BASE_URL || "http://127.0.0.1:3000";
(async () => {
  const id = "race-" + Date.now(),
    path = "api/dive/" + id;
  const roles = ["keeper", "iris", "echo"],
    tokens = Object.fromEntries(
      await Promise.all(roles.map(async (role) => [role, await login(role)])),
    );
  const initial = {
    H: 3,
    phase: "Asleep",
    version: 0,
    trace: [],
    pending: {},
    receipts: [],
  };
  const history = [];
  let seq = 0;
  async function invoke(actor, cmd, key = crypto.randomUUID()) {
    const command = { ...cmd, key };
    const op = {
      opId: "op-" + ++seq,
      actor,
      client: actor,
      localOrder: seq,
      command,
      started: performance.now(),
    };
    const r = await fetch(base + "/" + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + tokens[actor],
      },
      body: JSON.stringify(command),
    });
    op.status = r.status;
    op.response = await r.json();
    op.finished = performance.now();
    history.push(op);
    return op;
  }
  await invoke("keeper", {
    action: "open",
    world: "D",
    channel: "iris",
    version: 0,
  });
  await Promise.all([
    invoke("iris", { action: "choose", seat: "iris", bit: 0, beat: 1 }),
    invoke("echo", { action: "choose", seat: "echo", bit: 0, beat: 1 }),
  ]);
  await Promise.all([
    invoke("iris", { action: "choose", seat: "iris", bit: 1, beat: 2 }),
    invoke("echo", { action: "choose", seat: "echo", bit: 0, beat: 2 }),
  ]);
  await Promise.all([
    invoke("iris", { action: "choose", seat: "iris", bit: 0, beat: 3 }),
    invoke("echo", { action: "choose", seat: "echo", bit: 1, beat: 3 }),
    invoke("keeper", { action: "publish", version: 7 }),
  ]);
  const final = await request(path, tokens.keeper),
    journal = await request(path + "/events", tokens.keeper);
  const data = {
    initial,
    history,
    final,
    journal,
    verdict: check(history, initial, final),
  };
  fs.mkdirSync("exports", { recursive: true });
  fs.writeFileSync(
    "exports/concurrent-history.json",
    JSON.stringify(data, null, 2),
  );
  const altered = structuredClone(data);
  altered.history.find((x) => x.command.action === "open").status = 409;
  altered.verdict = check(altered.history, initial, final);
  fs.writeFileSync(
    "exports/concurrent-invalid.json",
    JSON.stringify(altered, null, 2),
  );
  console.log(
    JSON.stringify(
      {
        id,
        phase: final.phase,
        version: final.version,
        verdict: data.verdict,
        alteredAccepted: altered.verdict.accepted,
      },
      null,
      2,
    ),
  );
  if (!data.verdict.accepted || altered.verdict.accepted) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
