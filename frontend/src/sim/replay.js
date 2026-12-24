// Recorded episodes: a replay file holds the initial dirt and, per run, the robot path and every dirt change.
const KEY_EVERY = 500;

export function buildReplay(data, run) {
  const dirt = Uint8Array.from(data.dirt);
  const keys = [dirt.slice()];
  const offsets = [0];
  let i = 0;
  for (let step = 1; step <= data.steps; step++) {
    for (; i < run.changes.length && run.changes[i] === step; i += 3) dirt[run.changes[i + 1]] = run.changes[i + 2];
    if (step % KEY_EVERY === 0) {
      keys.push(dirt.slice());
      offsets.push(i);
    }
  }
  return { data, run, keys, offsets };
}

export function frameAt({ data, run, keys, offsets }, step) {
  const n = Math.max(0, Math.min(data.steps, Math.round(step)));
  const key = Math.floor(n / KEY_EVERY);
  const dirt = keys[key].slice();
  for (let i = offsets[key]; i < run.changes.length && run.changes[i] <= n; i += 3) dirt[run.changes[i + 1]] = run.changes[i + 2];
  let total = 0;
  for (const value of dirt) total += value;
  let depletions = 0;
  for (const at of run.depletions) if (at <= n) depletions++;
  return {
    step: n,
    dirt,
    position: run.pos[n],
    battery: run.battery[n],
    episodeReturn: run.returns[n],
    depletions,
    // Share of the largest dirt the grid can hold (level 3 on every cleanable cell), as in the paper figures.
    dirtPct: (100 * total) / (data.scale * 3 * data.cleanable),
  };
}
