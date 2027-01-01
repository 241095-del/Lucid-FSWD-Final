const test = require("node:test"),
  assert = require("node:assert/strict");
const { opening, decide, project } = require("../dist/dive");
const { visible } = require("../dist/mail");
const start = () =>
  decide(
    opening(),
    { action: "open", version: 0, world: "D", channel: "iris" },
    "keeper",
  );
const choose = (s, seat, bit, beat = 1) =>
  decide(s, { action: "choose", seat, beat, bit }, seat);
test("both seats use same beat reference", () => {
  const a = choose(choose(start(), "iris", 0), "echo", 1);
  assert.equal(a.trace.length, 1);
  assert.deepEqual(a.trace[0], { iris: 0, echo: 1 });
});
test("reversed arrivals produce same resolved pair", () => {
  assert.deepEqual(
    choose(choose(start(), "iris", 0), "echo", 1).trace,
    choose(choose(start(), "echo", 1), "iris", 0).trace,
  );
});
test("partner sealed choice is invisible", () => {
  const a = start();
  assert.deepEqual(project(a, "iris"), project(choose(a, "echo", 0), "iris"));
});
test("other guide cannot substitute seat", () =>
  assert.throws(() =>
    decide(
      start(),
      { action: "choose", seat: "echo", beat: 1, bit: 0 },
      "iris",
    ),
  ));
test("overwrite rejected", () =>
  assert.throws(() => choose(choose(start(), "iris", 0), "iris", 1)));
test("stale beat rejected", () =>
  assert.throws(() =>
    choose(choose(choose(start(), "iris", 0), "echo", 0), "iris", 0),
  ));
test("early publication rejected", () =>
  assert.throws(() =>
    decide(start(), { action: "publish", version: 1 }, "keeper"),
  ));
test("open official pinned draw", () => {
  const s = decide(
    opening(),
    {
      action: "open",
      version: 0,
      world: "A",
      channel: "iris",
      kind: "official",
    },
    "keeper",
  );
  assert.ok(s.drawn.id);
  const p = project(s, "iris");
  assert.ok([0, 1].includes(p.prescribed));
  assert.equal(p.drawn, undefined);
  assert.ok(Object.keys(p.localPolicy).every((k) => k.startsWith("iris/")));
});
test("wrong prescribed choice rejected", () => {
  const s = decide(
    opening(),
    {
      action: "open",
      version: 0,
      world: "A",
      channel: "iris",
      kind: "official",
    },
    "keeper",
  );
  assert.throws(() => choose(s, "iris", 1 - project(s, "iris").prescribed));
});
test("OR-set remove-before-add", () => {
  const add = { tag: "a", op: "add", text: "x", seen: [] },
    rm = { tag: "r", op: "remove", text: "x", seen: ["a"] };
  assert.deepEqual(visible([rm, add]), []);
});
test("OR-set concurrent unseen add survives", () => {
  const a = { tag: "a", op: "add", text: "x", seen: [] },
    b = { tag: "b", op: "add", text: "x", seen: [] },
    r = { tag: "r", op: "remove", text: "x", seen: ["a"] };
  assert.deepEqual(visible([r, b, a]), [b]);
});
