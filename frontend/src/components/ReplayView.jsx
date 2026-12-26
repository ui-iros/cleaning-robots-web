import React, { useEffect, useMemo, useRef, useState } from "react";
import SimBoard, { BoardLegend, DirtScale } from "./SimBoard.jsx";
import RunPanel, { StatusCards } from "./RunPanel.jsx";
import { boardSize } from "../sim/gymRenderer.js";
import { boardState, buildReplay, trailAt, trailSteps } from "../sim/replay.js";

const GRIDS = [7, 14, 20, 25, 40, 50];
const RATES = [2, 10, 50, 200, 1000];
const NAMES = { ppo: "PPO", trpo: "TRPO", a2c: "A2C", dqn: "DQN", sac: "SAC", random: "Random" };
const ORDER_KEY = "cleaning-robots-benchmark-order";

function savedOrder() {
  const defaults = Object.keys(NAMES);
  try {
    const saved = JSON.parse(localStorage.getItem(ORDER_KEY));
    if (Array.isArray(saved) && saved.length) {
      return [...new Set([...saved.filter((id) => defaults.includes(id)), ...defaults])];
    }
  } catch { /* Use the default order if browser storage is unavailable. */ }
  return defaults;
}

const aspect = (state) => {
  const board = boardSize(state);
  return { aspectRatio: `${board.width} / ${board.height}` };
};
const dirtLeft = (replay, state) => `${(state.step_count === replay.data.steps ? replay.run.final.dirtPct : state.dirt_pct).toFixed(1)}%`;

// Label, value and colour of each reading, shared by the single view and the comparison cards.
function readings(replay, state) {
  return {
    action: ["Last Action", state.action_label, "blue"],
    position: ["Position (row, col)", state.robot_pos.join(", "), ""],
    ranOut: ["Battery ran out", `${state.depletions}×`, state.depletions ? "red" : "green"],
    dirtLeft: ["Dirt left", dirtLeft(replay, state), "orange"],
    battery: ["Battery", `${state.battery}/${state.battery_capacity}`, state.battery / state.battery_capacity <= 0.25 ? "red" : "green"],
    episodeReturn: ["Episode Return", state.episode_return.toFixed(1), "blue"],
  };
}

// The board state at a step, with the trace of the latest `trail` steps (0: none).
function useBoardState(replay, step, trail) {
  return useMemo(() => ({ ...boardState(replay, step), trail: trail ? trailAt(replay, step, trail) : [] }), [replay, step, trail]);
}

function Board({ replay, state, animate, rate, className }) {
  return <SimBoard state={state} style={aspect(state)} showLegend={false} animate={animate} showEffects={false} stepIntervalMs={1000 / rate} className={className} canvasClassName="tk-canvas" ariaLabel={`${NAMES[replay.run.algo]} map`} />;
}

// Same stage as the 7x7 view: board on the left, Run Status and Map Key on the right.
function SingleRun({ replay, step, animate, rate, trail }) {
  const state = useBoardState(replay, step, trail);
  const { data, run } = replay;
  const status = step === data.steps ? "HORIZON" : state.depleted_now ? "RESET" : step ? "ACTIVE" : "READY";
  const { action, position, ranOut, dirtLeft: left, episodeReturn } = readings(replay, state);
  const cards = [
    action, position,
    ["Dirty cells", state.dirty_cells, "orange"], ["Total dirt level", state.total_dirt.toFixed(1), "orange"],
    left, ranOut,
    ["Last Reward", state.reward.toFixed(1), state.reward < 0 ? "red" : "green"], ["Step", `${step}/${data.steps}`, ""],
    episodeReturn,
  ];
  const random = run.algo === "random";
  return <div className="viewer-stage">
    <div className="map-heading"><h1>CleaningRobots-v1</h1><div><strong>Full map</strong><span className="dirt-pill">DYNAMIC DIRT</span></div><p>Paper benchmark {data.grid}×{data.grid}</p></div>
    <div className="viewer-map">
      <Board replay={replay} state={state} animate={animate} rate={rate} className="tk-board" />
      <div className="observation-key"><span className="dashed-key" /><div><strong>Local observation (3 × 3)</strong><p>Robot cell + 8 neighbors</p><p>Outside-grid neighbors: blocked</p><p>Faded dirt: less than level 1</p></div></div>
    </div>
    <RunPanel status={status} battery={state.battery} capacity={state.battery_capacity} cards={cards} atDock={state.robot_pos.join() === state.dock.join()}
      controller={`${NAMES[run.algo]} policy`} note={random ? "Moves only: never cleans or charges" : `Trained checkpoint ${run.checkpoint} · seed ${run.seed}`} />
  </div>;
}

function CompareCard({ replay, step, animate, rate, trail, grip, dragClass }) {
  const state = useBoardState(replay, step, trail);
  const { run } = replay;
  const { action, position, ranOut, dirtLeft: left, battery, episodeReturn } = readings(replay, state);
  return <article className={`benchmark-card replay-card ${dragClass}`} data-algorithm={run.algo} aria-label={`${NAMES[run.algo]} recorded episode`}>
    <header>
      <div className="benchmark-card-title">
        <button className="card-drag-handle" type="button" aria-label={`Move ${NAMES[run.algo]} grid`} {...grip}>⠿</button>
        <h2>{NAMES[run.algo]}</h2>
      </div>
      <span className="replay-source">{run.algo === "random" ? "moves only" : `${run.checkpoint} steps · seed ${run.seed}`}</span>
    </header>
    <Board replay={replay} state={state} animate={animate} rate={rate} className="replay-board" />
    <StatusCards cards={[action, position, ranOut, left, battery, episodeReturn]} />
  </article>;
}

export default function ReplayView() {
  const [grid, setGrid] = useState(GRIDS[0]);
  const [algorithm, setAlgorithm] = useState("ppo");
  const [multiGrid, setMultiGrid] = useState(false);
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(10);
  const [trace, setTrace] = useState(false);
  const [order, setOrder] = useState(savedOrder);
  const [dragging, setDragging] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [announcement, setAnnouncement] = useState("");
  const drag = useRef(null);
  const cache = useRef(new Map());

  useEffect(() => {
    try { localStorage.setItem(ORDER_KEY, JSON.stringify(order)); } catch { /* Keep the current order in memory. */ }
  }, [order]);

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

  const single = current?.replays.find((replay) => replay.run.algo === algorithm);
  const trail = trace ? trailSteps(grid, rate) : 0;
  // Robot movement is animated like the 7x7 view; faster playback redraws without tweening.
  const animate = playing && rate <= 10;
  const orderedRuns = order.flatMap((id) => current?.replays.filter(({ run }) => run.algo === id) ?? []);

  function moveCard(source, target) {
    const from = order.indexOf(source);
    const to = order.indexOf(target);
    if (from === to || to < 0) return;
    const next = order.filter((id) => id !== source);
    next.splice(to, 0, source);
    setOrder(next);
    setAnnouncement(`${NAMES[source]} moved ${from < to ? "after" : "before"} ${NAMES[target]}.`);
  }

  function targetAt(event) {
    return document.elementFromPoint(event.clientX, event.clientY)
      ?.closest(".replay-card")?.dataset.algorithm;
  }

  function finishDrag(event, drop) {
    const active = drag.current;
    if (active?.pointer !== event.pointerId) return;
    if (drop && active.moved) moveCard(active.id, targetAt(event));
    drag.current = null;
    setDragging(null);
    setDropTarget(null);
  }

  function gripFor(id) {
    return {
      onPointerDown(event) {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id, pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
      },
      onPointerMove(event) {
        const active = drag.current;
        if (active?.pointer !== event.pointerId) return;
        if (!active.moved && Math.hypot(event.clientX - active.x, event.clientY - active.y) < 5) return;
        active.moved = true;
        setDragging(id);
        setDropTarget(targetAt(event));
      },
      onPointerUp: (event) => finishDrag(event, true),
      onLostPointerCapture: (event) => finishDrag(event, false),
      onKeyDown(event) {
        const direction = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
        if (!direction) return;
        event.preventDefault();
        const index = orderedRuns.findIndex(({ run }) => run.algo === id);
        moveCard(id, orderedRuns[index + direction]?.run.algo);
      },
    };
  }

  return <section className={`replay-view ${multiGrid ? "is-compare" : ""}`} aria-label="Policy replays">
    <div className="toolbar-row main-row">
      <div className="grid-picker" role="group" aria-label="Grid size">{GRIDS.map((size) => <button key={size} aria-pressed={grid === size} onClick={() => setGrid(size)}>{size}×{size}</button>)}</div>
      <button className="primary" disabled={!current} onClick={toggle}>{playing ? "Pause" : "Play"}</button>
      <button disabled={!current} onClick={() => { setPlaying(false); setStep(0); }}>Reset</button>
      <button disabled={!current} onClick={() => { setPlaying(false); setStep(total); }}>Final state</button>
      <button className="multi-grid-toggle" type="button" aria-pressed={multiGrid} onClick={() => setMultiGrid((on) => !on)}>Multi-grid</button>
      {!multiGrid && <label className="inline-label">Algorithm<select aria-label="Replay algorithm" value={algorithm} onChange={(e) => setAlgorithm(e.target.value)}>{Object.entries(NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
      <label className="inline-label">Speed<select aria-label="Replay speed" value={rate} onChange={(e) => setRate(Number(e.target.value))}>{RATES.map((value) => <option key={value} value={value}>{value} steps/s</option>)}</select></label>
    </div>
    <div className="replay-timeline">
      <input type="range" aria-label="Timeline" min="0" max={total} value={step} disabled={!current} onChange={(e) => { setPlaying(false); setStep(Number(e.target.value)); }} />
      <span className="replay-step">Step {step.toLocaleString("en-US")} / {total.toLocaleString("en-US")}</span>
      <button className="trace-toggle" aria-pressed={trace} onClick={() => setTrace((on) => !on)}>Trace: {trace ? "On" : "Off"}</button>
    </div>
    <p className="benchmark-description">Recorded episodes of the trained policies on the same initial map: the best of 10 training seeds per algorithm, sampled actions (DQN: greedy). Random: one random walk that never cleans or charges.</p>
    {error && <p className="viewer-error" role="alert">{error} <button onClick={() => setAttempt((n) => n + 1)}>Retry</button></p>}
    {!current && !error && <p role="status">Loading {grid}×{grid} episodes…</p>}
    {!multiGrid && single && <SingleRun key={`${grid}-${algorithm}`} replay={single} step={step} animate={animate} rate={rate} trail={trail} />}
    {current && multiGrid && <>
      <p className="benchmark-reorder-help">Drag a grid by its handle or use the arrow keys to reorder it.</p>
      <div className="reorder-announcement" role="status">{announcement}</div>
      <div className="replay-grids">{orderedRuns.map((replay) => {
        const id = replay.run.algo;
        const dragClass = id === dragging ? "is-dragging" : dragging && id === dropTarget ? "is-drop-target" : "";
        return <CompareCard key={`${grid}-${id}`} replay={replay} step={step} animate={animate} rate={rate} trail={trail} grip={gripFor(id)} dragClass={dragClass} />;
      })}</div>
      <div className="benchmark-legend"><h2>Map Key</h2><div className="legend-groups"><BoardLegend iconSize={24} /><DirtScale compact /></div></div>
    </>}
  </section>;
}
