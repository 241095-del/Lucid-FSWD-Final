const fs = require("node:fs"),
  C = require("./strategy.cjs");
const [
  file = "data/lantern.json",
  channel = "silent",
  action = "catalogue",
  arg,
] = process.argv.slice(2);
const { atlas } = C.readAtlas(file);
let out;
switch (action) {
  case "catalogue":
    out = C.enumerate(atlas, channel);
    break;
  case "lottery":
    out = C.solve(atlas, channel);
    break;
  case "check":
    out = require("./check-certificate.cjs").check(
      atlas,
      JSON.parse(fs.readFileSync(arg)),
    );
    break;
  default:
    throw Error("Use catalogue, lottery or check");
}
console.log(JSON.stringify(out, null, 2));
