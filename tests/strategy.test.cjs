const test = require("node:test"),
  assert = require("node:assert/strict");
const S = require("../scripts/strategy.cjs"),
  I = require("../scripts/check-certificate.cjs"),
  T = require("../scripts/temporal.cjs");
const a = require("../data/lantern.json"),
  b = require("../data/tidal.json");
const clone = structuredClone;
for (const [title, mut] of Object.entries({
  "extra atlas field": (x) => (x.bad = 1),
  "zero weight": (x) => (x.weights[0] = 0),
  "noninteger weight": (x) => (x.weights[0] = 1.5),
  "invalid H": (x) => x.weights.push(1),
  "out of range send": (x) => (x.sendAfter = 3),
  "empty world set": (x) => (x.worlds = []),
  "duplicate identifier": (x) => (x.worlds[1].id = x.worlds[0].id),
  "lowercase id": (x) => (x.worlds[0].id = "a"),
  "empty place": (x) => (x.worlds[0].place = " "),
  "bad link": (x) => (x.worlds[0].link = "maybe"),
  "bad cue": (x) => (x.worlds[0].iris = "002"),
  "tile length": (x) => (x.worlds[0].tiles[0] = "+++"),
  "tile alphabet": (x) => (x.worlds[0].tiles[0] = "++?+"),
  "unknown world field": (x) => (x.worlds[0].unknown = true),
  "wrong signal type": (x) => (x.worlds[0].echo = 1),
})) {
  test("reject " + title, () => {
    const x = clone(a);
    mut(x);
    assert.throws(() => S.validate(x));
  });
}
test("accept repeated signals", () => assert.equal(S.validate(a), a));
test("stable revision under key order", () =>
  assert.equal(S.revision(a), S.revision(JSON.parse(S.canonical(a)))));
test("revision changes if tile changes", () => {
  const x = clone(a);
  x.worlds[0].tiles[0] = "++++";
  assert.notEqual(S.revision(x), S.revision(a));
});
test("score first exercise", () => {
  const x = { weights: [2, 5] },
    w = { tiles: ["+--+", "-++X"] };
  const r = S.replay(x, w, [
    { iris: 1, echo: 0 },
    { iris: 0, echo: 1 },
  ]);
  assert.equal(r.total, 5);
  assert.equal(r.broken, false);
  assert.deepEqual(
    r.log.map((x) => x.position),
    [2, 1],
  );
});
test("score changed choice fractures", () => {
  const r = S.replay({ weights: [2, 5] }, { tiles: ["+--+", "-++X"] }, [
    { iris: 1, echo: 0 },
    { iris: 1, echo: 1 },
  ]);
  assert.equal(r.eligibleScore, null);
  assert.equal(r.firstFracture.beat, 2);
});
test("consecutive misses fracture", () =>
  assert.equal(
    S.replay({ weights: [2, 5] }, { tiles: ["----", "----"] }, [
      { iris: 0, echo: 0 },
      { iris: 0, echo: 0 },
    ]).broken,
    true,
  ));
test("plus clears previous miss", () =>
  assert.equal(
    S.replay(
      { weights: [1, 2, 3] },
      { tiles: ["----", "++++", "----"] },
      [0, 0, 0].map(() => ({ iris: 0, echo: 0 })),
    ).broken,
    false,
  ));
test("fracture irreversible", () =>
  assert.equal(
    S.replay(
      { weights: [1, 2] },
      { tiles: ["XXXX", "++++"] },
      [0, 0].map(() => ({ iris: 0, echo: 0 })),
    ).broken,
    true,
  ));
test("sender has no acknowledgement", () =>
  assert.equal(
    S.key(
      a,
      a.worlds[0],
      "iris",
      [
        { iris: 1, echo: 0 },
        { iris: 1, echo: 1 },
      ],
      "iris",
    )
      .split("/")
      .at(-1),
    "_",
  ));
test("receiver clear sees actual bit", () =>
  assert.equal(
    S.key(
      a,
      a.worlds[0],
      "echo",
      [
        { iris: 1, echo: 0 },
        { iris: 1, echo: 1 },
      ],
      "iris",
    )
      .split("/")
      .at(-1),
    "1",
  ));
test("receiver loss sees ?", () =>
  assert.equal(
    S.key(b, b.worlds[1], "echo", [{ iris: 1, echo: 0 }], "iris")
      .split("/")
      .at(-1),
    "?",
  ));
test("receiver no premature message", () =>
  assert.equal(
    S.key(a, a.worlds[0], "echo", [{ iris: 1, echo: 0 }], "iris")
      .split("/")
      .at(-1),
    "_",
  ));
test("keeper ceiling", () =>
  assert.equal(Math.min(...S.keeper(a).map((x) => x.best.total)), 9));
test("case coordinates stay distinct", () =>
  assert.deepEqual(
    S.cases(a).map((x) => x.case),
    ["A", "B", "C", "D"],
  ));
test("amended expands clear worlds only", () =>
  assert.equal(S.cases(b, true).length, 11));
for (const [name, atlas, mode, amended, value, count] of [
  ["lantern silent", a, "silent", false, "15/2", 32],
  ["lantern iris", a, "iris", false, "9", 60],
  ["lantern echo", a, "echo", false, "9", 60],
  ["tidal silent", b, "silent", false, "25/3", 174],
  ["tidal iris", b, "iris", false, "17/2", 364],
  ["tidal echo", b, "echo", false, "17/2", 364],
  ["lantern amended iris", a, "iris", true, "15/2", 280],
  ["lantern amended echo", a, "echo", true, "15/2", 280],
  ["tidal amended iris", b, "iris", true, "25/3", 1568],
  ["tidal amended echo", b, "echo", true, "25/3", 1054],
]) {
  test("exact " + name, () => {
    const found = S.enumerate(atlas, mode, amended);
    assert.equal(found.count, count);
    const cert = S.solve(atlas, mode, amended, found);
    assert.equal(cert.value, value);
    assert.equal(I.check(atlas, cert).accepted, true);
  });
}
test("certificate tampering rejected", () => {
  const c = S.solve(a, "silent");
  c.value = "9";
  assert.throws(() => I.check(a, c));
});
test("impossibility differs from zero", () => {
  const x = clone(a);
  x.worlds[0].tiles[0] = "XXXX";
  assert.equal(S.solve(x, "silent").status, "No safe policy");
});
test("archive overlapping correction retains older answer", () => {
  const pairs = [
      { iris: 0, echo: 0 },
      { iris: 1, echo: 0 },
      { iris: 0, echo: 1 },
    ],
    c = [
      {
        sequence: 1,
        world: "D",
        start: 1,
        end: 3,
        tiles: ["----", "++++"],
        reason: "first",
      },
      {
        sequence: 2,
        world: "D",
        start: 2,
        end: 4,
        tiles: ["XXXX", "++++"],
        reason: "second",
      },
    ];
  const old = T.interpretation(a, "D", pairs, c.slice(0, 1), 1);
  assert.deepEqual(old, T.interpretation(a, "D", pairs, c, 1));
  assert.equal(T.interpretation(a, "D", pairs, c, 2).log[1].source.sequence, 2);
});
test("information map retains parallel worlds", () => {
  const s = S.enumerate(a, "silent");
  assert.equal(S.infoMap(a, s.best.policy, "silent", 1).length, 4);
});
