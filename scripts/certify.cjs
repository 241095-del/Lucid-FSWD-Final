const fs = require("node:fs"),
  C = require("./strategy.cjs");
const [file = "data/lantern.json", mode = "silent", action = "compare", extra] =
  process.argv.slice(2);
const { atlas, revision, canonical, originalBase64 } = C.readAtlas(file);
const amended = extra === "amended";
function stats(s) {
  const { catalogue, leaders, ...rest } = s;
  return {
    ...rest,
    best: s.best && {
      ...s.best,
      floorWorlds: s.caseOrder.filter((_, i) => s.best.pay[i] === s.best.floor),
    },
  };
}
function comparison() {
  const rows = [];
  for (const m of ["silent", "iris", "echo"]) {
    const s = C.enumerate(atlas, m);
    rows.push({
      mode: m,
      search: stats(s),
      certificate: C.solve(atlas, m, false, s),
    });
  }
  for (const m of ["iris", "echo"]) {
    const s = C.enumerate(atlas, m, true);
    rows.push({
      mode: m,
      amended: true,
      search: stats(s),
      certificate: C.solve(atlas, m, true, s),
    });
  }
  return { revision, keeper: C.keeper(atlas), results: rows };
}
let result;
if (action === "compare") result = comparison();
else if (action === "catalogue") result = C.enumerate(atlas, mode, amended);
else if (action === "certificate") result = C.solve(atlas, mode, amended);
else if (action === "validate")
  result = { revision, canonical, originalBase64 };
else if (action === "keeper") result = C.keeper(atlas);
else throw Error("Use compare, catalogue, certificate, validate or keeper");
console.log(JSON.stringify(result, null, 2));
