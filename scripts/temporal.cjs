const { replay } = require("./strategy.cjs");
function correctedAtlas(atlas, corrections, sequence) {
  const a = structuredClone(atlas);
  for (const w of a.worlds)
    for (let t = 1; t <= a.weights.length; t++) {
      const newest = corrections
        .filter(
          (c) =>
            c.sequence <= sequence &&
            c.world === w.id &&
            c.start <= t &&
            t < c.end,
        )
        .sort((x, y) => y.sequence - x.sequence)[0];
      if (newest) w.tiles[t - 1] = newest.tiles[t - newest.start];
    }
  return a;
}
function interpretation(atlas, world, trace, corrections, sequence) {
  const original = atlas.worlds.find((w) => w.id === world);
  if (!original) throw Error("Unknown world");
  const effective = correctedAtlas(atlas, corrections, sequence).worlds.find(
    (w) => w.id === world,
  );
  const result = replay(atlas, effective, trace);
  result.log = result.log.map((row) => {
    const latest = corrections
      .filter(
        (c) =>
          c.sequence <= sequence &&
          c.world === world &&
          c.start <= row.beat &&
          row.beat < c.end,
      )
      .sort((x, y) => y.sequence - x.sequence)[0];
    return {
      ...row,
      effectiveTile: effective.tiles[row.beat - 1],
      source: latest
        ? {
            sequence: latest.sequence,
            start: latest.start,
            end: latest.end,
            reason: latest.reason,
          }
        : { sequence: 0, start: row.beat, end: row.beat + 1 },
    };
  });
  return { world, sequence, ...result };
}
module.exports = { correctedAtlas, interpretation };
