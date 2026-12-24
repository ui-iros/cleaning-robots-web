import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { boardState, buildReplay, frameAt, trailAt, trailSteps } from "../src/sim/replay.js";

const load = (size) => JSON.parse(readFileSync(new URL(`../public/replays/${size}.json`, import.meta.url)));

for (const size of [7, 14, 20, 25, 40, 50]) {
  test(`${size}x${size} replays end on the evaluated result`, () => {
    const data = load(size);
    assert.deepEqual(data.runs.map((run) => run.algo), ["ppo", "trpo", "a2c", "dqn", "sac", "random"]);
    for (const run of data.runs) {
      const end = frameAt(buildReplay(data, run), data.steps);
      // Dirt is stored in 240 steps per cell, so allow the rounding of the evaluated value plus that error.
      assert.ok(Math.abs(end.dirtPct - run.final.dirtPct) < 0.06, `${run.algo}: ${end.dirtPct} vs ${run.final.dirtPct}`);
      assert.equal(end.depletions, run.final.depletions, run.algo);
      assert.equal(end.position, run.pos[data.steps]);
    }
  });
}

test("the trace covers about three seconds of playback, between 8 steps and three grid widths", () => {
  assert.equal(trailSteps(7, 2), 8);
  assert.equal(trailSteps(7, 10), 21);
  assert.equal(trailSteps(14, 10), 30);
  assert.equal(trailSteps(20, 1000), 60);
  assert.equal(trailSteps(50, 50), 150);
  assert.equal(trailSteps(50, 1000), 150);
});

test("the trace holds the latest moves, without stays and the carry back to the dock", () => {
  // 3 columns: move, move, stay, emptied battery (carried to the dock), move, move.
  const replay = { data: { cols: 3, steps: 6 }, run: { pos: [0, 1, 2, 2, 0, 1, 4], depletions: [4] } };
  assert.deepEqual(trailAt(replay, 0, 8), []);
  assert.deepEqual(trailAt(replay, 6, 10), [[[1, 1], [1, 2]], [[1, 2], [1, 3]], [[1, 1], [1, 2]], [[1, 2], [2, 2]]]);
  assert.deepEqual(trailAt(replay, 6, 2), [[[1, 1], [1, 2]], [[1, 2], [2, 2]]]);
});

test("a frame converts to the board state that the 7x7 renderer draws", () => {
  const data = load(14), run = data.runs[0], replay = buildReplay(data, run);
  const start = boardState(replay, 0);
  assert.equal(start.grid.length, 14);
  assert.ok(start.grid.every((row) => row.length === 14));
  assert.deepEqual(start.robot_pos, start.dock);
  assert.equal(start.obstacles.length, data.obstacles.length);
  assert.equal(start.action_label, "Reset");
  const delta = { North: [-1, 0], South: [1, 0], East: [0, 1], West: [0, -1] };
  let moves = 0;
  for (let step = 1; step <= 300; step++) {
    const state = boardState(replay, step), before = state.render.previous_robot_pos;
    if (!before) continue;
    // Guards the action order: a one-cell move must match the recorded action name.
    assert.deepEqual([state.robot_pos[0] - before[0], state.robot_pos[1] - before[1]], delta[state.action_label], `step ${step}`);
    moves++;
  }
  assert.ok(moves > 50);
});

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
