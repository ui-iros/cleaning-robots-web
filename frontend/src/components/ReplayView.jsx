import React, { useEffect, useMemo, useRef, useState } from "react";
import { buildReplay, frameAt } from "../sim/replay.js";

const GRIDS = [14, 20, 25, 40, 50];
const RATES = [10, 50, 200, 1000];
const TRAIL = 150;
const LEVELS = [[255, 255, 255], [247, 205, 69], [222, 78, 79], [112, 49, 150]];
const NAMES = { ppo: "PPO", trpo: "TRPO", a2c: "A2C", dqn: "DQN", sac: "SAC" };
const KEY = [["#ffffff", "Clean"], ["#f7cd45", "Dirt 1"], ["#de4e4f", "Dirt 2"], ["#703196", "Dirt 3"], ["#434950", "Obstacle"], ["#3ea66b", "Charging dock"], ["#1f6fe0", `Robot and last ${TRAIL} steps`]];

function dirtColor(value) {
  const i = Math.min(2, Math.floor(value));
  const t = Math.min(value, 3) - i;
  return `rgb(${LEVELS[i].map((low, k) => Math.round(low + (LEVELS[i + 1][k] - low) * t)).join(",")})`;
}

function draw(canvas, { data, run }, frame) {
  const context = canvas.getContext("2d");
  const size = canvas.width / data.cols;
  const x = (index) => (index % data.cols) * size;
  const y = (index) => Math.floor(index / data.cols) * size;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const gap = data.cols <= 25 ? 1 : 0;
  frame.dirt.forEach((value, index) => {
    if (!value && !gap) return;
    context.fillStyle = value ? dirtColor(value / data.scale) : "#f4f6f9";
    context.fillRect(x(index) + gap, y(index) + gap, size - gap * 2, size - gap * 2);
  });
  context.fillStyle = "#434950";
  for (const index of data.obstacles) context.fillRect(x(index) + gap, y(index) + gap, size - gap * 2, size - gap * 2);
  context.fillStyle = "#3ea66b";
  context.fillRect(x(data.dock), y(data.dock), size, size);

  const center = (index) => [x(index) + size / 2, y(index) + size / 2];
  context.lineWidth = Math.max(2, size / 6);
  for (let step = Math.max(1, frame.step - TRAIL); step <= frame.step; step++) {
    const from = run.pos[step - 1], to = run.pos[step];
    // A relocation to the dock after an empty battery is a jump, not a move.
    if (from === to || Math.abs((from % data.cols) - (to % data.cols)) + Math.abs(Math.floor(from / data.cols) - Math.floor(to / data.cols)) !== 1) continue;
    context.strokeStyle = `rgba(31,111,224,${0.12 + 0.7 * (1 - (frame.step - step) / TRAIL)})`;
    context.beginPath();
    context.moveTo(...center(from));
    context.lineTo(...center(to));
    context.stroke();
  }
  context.strokeStyle = "#2d69aa";
  context.lineWidth = 2;
  context.setLineDash([5, 3]);
  context.strokeRect(x(frame.position) - size, y(frame.position) - size, size * 3, size * 3);
  context.setLineDash([]);
  context.fillStyle = "#1f6fe0";
  context.beginPath();
  context.arc(...center(frame.position), Math.max(6, size * 0.4), 0, Math.PI * 2);
  context.fill();
}

function ReplayCard({ replay, step }) {
  const canvas = useRef(null);
  const frame = useMemo(() => frameAt(replay, step), [replay, step]);
  const { data, run } = replay;
  useEffect(() => { draw(canvas.current, replay, frame); }, [replay, frame]);
  const cell = Math.max(10, Math.floor(600 / data.cols));
  return <article className="benchmark-card replay-card" data-algorithm={run.algo} aria-label={`${NAMES[run.algo]} recorded episode`}>
    <header><h2>{NAMES[run.algo]}</h2><span className="replay-source">{run.checkpoint} steps · seed {run.seed}</span></header>
    <canvas ref={canvas} width={data.cols * cell} height={data.rows * cell} role="img" aria-label={`${NAMES[run.algo]} map`} />
    <dl className="benchmark-metrics"><div><dt>Dirt left</dt><dd>{(frame.step === data.steps ? run.final.dirtPct : frame.dirtPct).toFixed(1)}%</dd></div><div><dt>Battery</dt><dd>{frame.battery}/{data.capacity}</dd></div><div><dt>Return</dt><dd>{frame.episodeReturn.toLocaleString("en-US")}</dd></div></dl>
    <p className="benchmark-card-footer">Battery ran out {frame.depletions}×</p>
  </article>;
}

export default function ReplayView() {
  const [grid, setGrid] = useState(GRIDS[0]);
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(50);
  const cache = useRef(new Map());

  useEffect(() => {
    let canceled = false;
    setPlaying(false); setStep(0); setError("");
    const ready = cache.current.get(grid);
    if (ready) { setLoaded(ready); return undefined; }
    setLoaded(null);
    fetch(`${import.meta.env.BASE_URL}replays/${grid}.json`).then(async (response) => {
      if (!response.ok) throw new Error(`Cannot load the ${grid}×${grid} episodes (HTTP ${response.status}).`);
      const data = await response.json();
      const next = { grid, steps: data.steps, replays: data.runs.map((run) => buildReplay(data, run)) };
      cache.current.set(grid, next);
      if (!canceled) setLoaded(next);
    }).catch((err) => { if (!canceled) setError(err.message); });
    return () => { canceled = true; };
  }, [grid, attempt]);

  const current = loaded?.grid === grid ? loaded : null;
  const total = current?.steps || 0;

  useEffect(() => {
    if (!playing || !total) return undefined;
    let frame, last = performance.now(), pending = 0;
    function tick(now) {
      pending += (Math.max(0, now - last) / 1000) * rate;
      last = now;
      const advance = Math.floor(pending);
      if (advance) {
        pending -= advance;
        setStep((previous) => Math.min(total, previous + advance));
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, rate, total]);

  useEffect(() => { if (total && step >= total) setPlaying(false); }, [step, total]);

  function toggle() {
    if (!playing && step >= total) setStep(0);
    setPlaying(!playing);
  }

  return <section className="replay-view" aria-label="Large grids">
    <div className="toolbar-row main-row">
      <div className="grid-picker" role="group" aria-label="Grid size">{GRIDS.map((size) => <button key={size} aria-pressed={grid === size} onClick={() => setGrid(size)}>{size}×{size}</button>)}</div>
      <button className="primary" disabled={!current} onClick={toggle}>{playing ? "Pause" : "Play"}</button>
      <button disabled={!current} onClick={() => { setPlaying(false); setStep(0); }}>Reset</button>
      <button disabled={!current} onClick={() => { setPlaying(false); setStep(total); }}>Final state</button>
      <label className="inline-label">Speed<select aria-label="Replay speed" value={rate} onChange={(e) => setRate(Number(e.target.value))}>{RATES.map((value) => <option key={value} value={value}>{value} steps/s</option>)}</select></label>
    </div>
    <div className="replay-timeline">
      <input type="range" aria-label="Timeline" min="0" max={total} value={step} disabled={!current} onChange={(e) => { setPlaying(false); setStep(Number(e.target.value)); }} />
      <span className="replay-step">Step {step.toLocaleString("en-US")} / {total.toLocaleString("en-US")}</span>
    </div>
    <p className="benchmark-description">Recorded episodes of the trained policies on the same initial map: the best of 10 training seeds per algorithm, sampled actions (DQN: greedy).</p>
    {error && <p className="viewer-error" role="alert">{error} <button onClick={() => setAttempt((n) => n + 1)}>Retry</button></p>}
    {!current && !error && <p role="status">Loading {grid}×{grid} episodes…</p>}
    {current && <div className="replay-grids">
      {current.replays.map((replay) => <ReplayCard key={`${grid}-${replay.run.algo}`} replay={replay} step={step} />)}
      <aside className="benchmark-card replay-key" aria-label="Map key"><h2>Map Key</h2><ul>{KEY.map(([color, label]) => <li key={label}><span style={{ background: color }} />{label}</li>)}<li><span className="dashed-key" />Local observation (3 × 3)</li></ul></aside>
    </div>}
  </section>;
}
