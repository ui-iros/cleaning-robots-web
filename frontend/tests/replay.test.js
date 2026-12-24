import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildReplay, frameAt } from "../src/sim/replay.js";

const load = (size) => JSON.parse(readFileSync(new URL(`../public/replays/${size}.json`, import.meta.url)));

for (const size of [14, 20, 25, 40, 50]) {
  test(`${size}x${size} replays end on the evaluated result`, () => {
    const data = load(size);
    assert.deepEqual(data.runs.map((run) => run.algo), ["ppo", "trpo", "a2c", "dqn", "sac"]);
    for (const run of data.runs) {
      const end = frameAt(buildReplay(data, run), data.steps);
      // Dirt is stored in 240 steps per cell, so allow the rounding of the evaluated value plus that error.
      assert.ok(Math.abs(end.dirtPct - run.final.dirtPct) < 0.06, `${run.algo}: ${end.dirtPct} vs ${run.final.dirtPct}`);
      assert.equal(end.depletions, run.final.depletions, run.algo);
      assert.equal(end.position, run.pos[data.steps]);
    }
  });
}

test("seeking to any step gives the same dirt as playing every change up to it", () => {
  const data = load(14), run = data.runs[0], replay = buildReplay(data, run);
  for (const step of [0, 1, 499, 500, 501, 1234, data.steps]) {
    const expected = Uint8Array.from(data.dirt);
    for (let i = 0; i < run.changes.length && run.changes[i] <= step; i += 3) expected[run.changes[i + 1]] = run.changes[i + 2];
    assert.deepEqual(frameAt(replay, step).dirt, expected, `step ${step}`);
  }
  assert.equal(frameAt(replay, -5).step, 0);
  assert.equal(frameAt(replay, data.steps + 99).step, data.steps);
});
