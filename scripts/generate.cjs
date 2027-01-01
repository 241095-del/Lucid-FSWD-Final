const fs = require("fs");
let seed = Number(process.argv[2] || 241095) >>> 0;
const initial = seed;
const r = (n) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed % n;
};
const atlas = {
  title: "Generated " + initial,
  weights: [1 + r(9), 1 + r(9)],
  sendAfter: 1,
  worlds: Array.from({ length: 4 }, (_, i) => ({
    id: String.fromCharCode(65 + i),
    place: "Memory " + i,
    iris: i < 2 ? "01" : "" + r(2) + r(2),
    echo: i < 2 ? "10" : "" + r(2) + r(2),
    link: i === 1 ? "lost" : "clear",
    tiles: Array.from({ length: 2 }, () =>
      Array.from({ length: 4 }, () => "+-X"[r(3)]).join(""),
    ),
  })),
};
atlas.worlds.at(-1).tiles[0] = "XXXX";
console.log(JSON.stringify(atlas, null, 2));
