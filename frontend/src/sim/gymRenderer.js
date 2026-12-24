// Canvas port of CleaningRobotEnv._render_frame (cleaning-robots-gym, pygame).
// Geometry is expressed in the gym's pixel units and scaled to fit, so the web
// board matches the gym frame tile for tile. Like the gym, the cell size
// shrinks with the grid (76px at 7x7 down to 28px at 19x19 and larger, e.g.
// 50x50). Keep in sync with cleaning_robots_gym/envs/cleaning_robot_env.py
// when the gym renderer changes.

/** Gym: cell_size = max(28, min(76, 532 // max(rows, cols))). */
export function cellSizeFor(rows, cols) {
  return Math.max(28, Math.min(76, Math.floor(532 / Math.max(rows, cols, 1))));
}
// Cell contents are drawn inside the cell inset by 9px; icon geometry is defined
// at this size and scaled so legend markers reuse the same drawers.
const ICON_REF_SIZE = 67;

const rgb = (r, g, b) => `rgb(${r}, ${g}, ${b})`;
const rgba = (r, g, b, a) => `rgba(${r}, ${g}, ${b}, ${a / 255})`;

// Reversed magma samples: low dirt is yellow and the highest level is purple.
// `bg` is the cell tint at its lower edge; `dot` is the dot colour.
export const DIRT_LEVELS = {
  1: { dot: [220, 166, 26], bg: [247, 205, 69] },
  2: { dot: [199, 55, 62], bg: [222, 78, 79] },
  3: { dot: [81, 18, 124], bg: [112, 49, 150] },
};

export const COLORS = {
  bg: rgb(246, 247, 249),
  board: rgb(246, 248, 251),
  tile: rgb(255, 255, 255),
  tileAlt: rgb(249, 250, 252),
  tileSeen: rgb(225, 239, 255),
  tileShadow: rgb(214, 223, 235),
  grid: rgb(198, 208, 222),
  text: rgb(17, 24, 39),
  muted: rgb(67, 79, 97),
  dock: rgb(211, 239, 220),
  dockLine: rgb(34, 113, 74),
  robot: rgb(38, 46, 56),
  robotDark: rgb(12, 18, 25),
  robotHalo: rgb(224, 230, 236),
  robotShadow: rgb(145, 158, 178),
  obstacle: rgb(67, 73, 80),
  panel: rgb(255, 255, 255),
  panelSoft: rgb(248, 250, 252),
  panelLine: rgb(220, 227, 236),
  battery: rgb(30, 170, 91),
  warning: rgb(217, 119, 6),
  danger: rgb(220, 38, 38),
  accent: rgb(43, 100, 179),
  accentSoft: rgb(228, 239, 253),
  // Blue denotes an information boundary rather than map state, so it does not
  // compete with the yellow-to-purple dirt scale.
  observation: rgb(45, 105, 170),
  white: rgb(255, 255, 255),
};

const MONO_FONT = 'bold 14px Consolas, "Cascadia Mono", Menlo, monospace';
const LABEL_FONT = 'bold 14px "Segoe UI", sans-serif';

// ---------------------------------------------------------------------------
// Primitive helpers mirroring pygame.draw semantics.

const rect = (x, y, w, h) => ({ x, y, w, h });
const center = (r) => [r.x + r.w / 2, r.y + r.h / 2];
const inflate = (r, dw, dh = dw) => rect(r.x - dw / 2, r.y - dh / 2, r.w + dw, r.h + dh);
const union = (a, b) => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return rect(x, y, Math.max(a.x + a.w, b.x + b.w) - x, Math.max(a.y + a.h, b.y + b.h) - y);
};

function roundRectPath(ctx, r, radius) {
  const radii = Array.isArray(radius) ? radius : [radius];
  const max = Math.min(r.w, r.h) / 2;
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, radii.map((value) => Math.max(0, Math.min(value, max))));
}

function fillRect(ctx, r, color, radius = 0) {
  if (r.w <= 0 || r.h <= 0) return;
  ctx.fillStyle = color;
  roundRectPath(ctx, r, radius);
  ctx.fill();
}

// pygame draws rect borders inside the rect bounds.
function strokeRect(ctx, r, color, width, radius = 0) {
  const inset = inflate(r, -width);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  roundRectPath(ctx, inset, Math.max(0, radius - width / 2));
  ctx.stroke();
}

function circle(ctx, [cx, cy], radius, color) {
  if (radius <= 0) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
}

// pygame circle borders also sit inside the radius.
function ring(ctx, [cx, cy], radius, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(0, radius - width / 2), 0, Math.PI * 2);
  ctx.stroke();
}

function polygon(ctx, points, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y], index) => (index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

function line(ctx, [x1, y1], [x2, y2], color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function centeredText(ctx, text, r, color, font = MONO_FONT) {
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const [cx, cy] = center(r);
  ctx.fillText(text, cx, cy + 1);
}

// pygame-style dashed outline (draw_dashed_rect): 2px segments along each edge.
function dashedRect(ctx, r, color, dash = 10, gap = 6) {
  const right = r.x + r.w, bottom = r.y + r.h;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = "butt";
  ctx.beginPath();
  for (let x = r.x; x < right; x += dash + gap) {
    for (const y of [r.y, bottom]) { ctx.moveTo(x, y); ctx.lineTo(Math.min(x + dash, right), y); }
  }
  for (let y = r.y; y < bottom; y += dash + gap) {
    for (const x of [r.x, right]) { ctx.moveTo(x, y); ctx.lineTo(x, Math.min(y + dash, bottom)); }
  }
  ctx.stroke();
}

const offset = (value, r) => Math.round((value * r.w) / ICON_REF_SIZE);
const scaled = (value, r, minimum = 1) => Math.max(minimum, offset(value, r));

// ---------------------------------------------------------------------------
// Cell drawers (draw_battery, draw_dock, draw_obstacle, draw_robot, draw_dirt...).

function drawBattery(ctx, [cx, cy], bodyWidthRaw, outline = COLORS.dockLine, fill = COLORS.battery) {
  const bodyWidth = Math.max(10, Math.floor(bodyWidthRaw));
  const bodyHeight = Math.max(6, Math.floor(bodyWidth * 0.58));
  const nubWidth = Math.max(2, Math.floor(bodyWidth * 0.12));
  const nubHeight = Math.max(3, Math.floor(bodyHeight * 0.44));
  const lineWidth = Math.max(1, Math.round(bodyWidth / 16));
  const body = rect(cx - Math.floor(nubWidth / 2) - bodyWidth / 2, cy - bodyHeight / 2, bodyWidth, bodyHeight);
  const nub = rect(body.x + body.w - 1, cy - nubHeight / 2, nubWidth + 1, nubHeight);
  const corner = Math.max(2, Math.floor(bodyHeight / 5));
  const nubRadius = Math.max(1, Math.floor(nubWidth / 2));
  fillRect(ctx, nub, outline, [0, nubRadius, nubRadius, 0]);
  fillRect(ctx, body, COLORS.white, corner);
  strokeRect(ctx, body, outline, lineWidth, corner);
  const charge = inflate(body, -4 * lineWidth);
  fillRect(ctx, charge, fill, Math.max(1, corner - lineWidth));
  const boltW = Math.floor(charge.h * 0.72);
  const [chx, chy] = center(charge);
  const bolt = rect(chx - boltW / 2, chy - charge.h / 2, boltW, charge.h);
  const shape = [[0.62, 0], [0.12, 0.58], [0.46, 0.58], [0.36, 1], [0.88, 0.4], [0.54, 0.4]];
  polygon(ctx, shape.map(([fx, fy]) => [bolt.x + fx * bolt.w, bolt.y + fy * bolt.h]), COLORS.white);
}

function drawDock(ctx, r, occupied = false) {
  const radius = scaled(9, r, 3);
  fillRect(ctx, r, COLORS.dock, radius);
  strokeRect(ctx, r, COLORS.dockLine, scaled(2, r), radius);
  const [cx, cy] = center(r);
  drawBattery(ctx, [cx, cy - scaled(5, r)], r.w * 0.58);
  if (r.w >= 50 && !occupied) centeredText(ctx, "DOCK", rect(r.x, r.y + r.h - 20, r.w, 18), COLORS.dockLine, LABEL_FONT);
}

// Keeps the charging station recognisable while the robot covers it.
function drawDockBadge(ctx, r) {
  if (r.w < 40) { drawBattery(ctx, [r.x + r.w - 5, r.y + 5], 10); return; }
  const badge = rect(r.x, r.y + r.h - 19, r.w, 20);
  fillRect(ctx, badge, COLORS.white, 4);
  strokeRect(ctx, badge, COLORS.dockLine, 1, 4);
  drawBattery(ctx, [badge.x + 11, badge.y + 10], 14);
  centeredText(ctx, "DOCK", rect(badge.x + 23, badge.y, badge.w - 26, 20), COLORS.dockLine, LABEL_FONT);
}

function drawObstacle(ctx, r) {
  fillRect(ctx, r, COLORS.obstacle, scaled(9, r, 3));
  const inset = scaled(16, r, 4), marker = inflate(r, -2 * inset);
  line(ctx, [marker.x, marker.y], [marker.x + marker.w, marker.y + marker.h], COLORS.panelLine, scaled(3, r));
  line(ctx, [marker.x + marker.w, marker.y], [marker.x, marker.y + marker.h], COLORS.panelLine, scaled(3, r));
}

function drawRobot(ctx, r, { shadow = true, centerOverride = null } = {}) {
  const [cx, cy] = centerOverride || center(r);
  const radius = scaled(16, r, 4);
  if (shadow) circle(ctx, [cx + 2, cy + 4], radius + 3, COLORS.robotShadow);
  circle(ctx, [cx, cy], radius + scaled(4, r), COLORS.robotHalo);
  circle(ctx, [cx, cy], radius, COLORS.robot);
  ring(ctx, [cx, cy], radius, COLORS.robotDark, scaled(3, r));
  circle(ctx, [cx, cy], scaled(5, r, 2), rgb(242, 246, 250));
}

// draw_dirt_tint: a vertical gradient from a light tint (42% of the colour) at
// the top to the level colour at the bottom, eased with amount ** 0.85.
// Gradients are built in tile-local coordinates and cached per context/size.
const tintCache = new WeakMap();
function dirtTint(ctx, level, height) {
  let cache = tintCache.get(ctx);
  if (!cache) { cache = new Map(); tintCache.set(ctx, cache); }
  const id = `${level}:${height}`;
  if (!cache.has(id)) {
    const end = DIRT_LEVELS[level].bg;
    const start = end.map((channel) => Math.round(255 - (255 - channel) * 0.42));
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    for (let i = 0; i <= 8; i++) {
      const amount = (i / 8) ** 0.85;
      gradient.addColorStop(i / 8, rgb(...start.map((a, k) => Math.round(a + (end[k] - a) * amount))));
    }
    cache.set(id, gradient);
  }
  return cache.get(id);
}

// Central dot clusters: more dots for a higher level. The pattern is fixed so
// screenshots and recordings are reproducible.
const DIRT_DOTS = {
  1: [[-12, -8], [10, -12], [-3, 9]],
  2: [[-14, -13], [5, -15], [15, -4], [-8, -2], [-16, 10], [7, 13]],
  3: [[-16, -15], [-3, -17], [11, -13], [-11, -6], [4, -3], [18, 1], [-18, 8], [-5, 10], [9, 12], [1, 19]],
};

function drawDirt(ctx, r, level) {
  const radius = scaled(10, r, 3);
  if (level > 0 && level < 1) {
    fillRect(ctx, r, COLORS.tile, radius);
    ctx.save();
    ctx.globalAlpha = 0.25 + 0.75 * level;
    drawDirt(ctx, r, 1);
    ctx.restore();
    return;
  }
  const clamped = Math.max(0, Math.min(3, Math.round(level)));
  if (clamped === 0) {
    fillRect(ctx, r, COLORS.tile, radius);
    return;
  }
  ctx.save();
  ctx.translate(r.x, r.y);
  fillRect(ctx, rect(0, 0, r.w, r.h), dirtTint(ctx, clamped, r.h), radius);
  ctx.restore();
  const [cx, cy] = center(r);
  const dotColor = rgb(...DIRT_LEVELS[clamped].dot);
  const dotRadius = scaled(clamped === 1 ? 3 : 4, r, 2);
  for (const [dx, dy] of DIRT_DOTS[clamped]) circle(ctx, [cx + offset(dx, r), cy + offset(dy, r)], dotRadius, dotColor);
}

function drawBoom(ctx, baseRect, phase) {
  const c = center(baseRect);
  const [cx, cy] = c;
  const scale = 0.92 + 0.22 * Math.sin(Math.PI * phase);
  const r = inflate(baseRect, Math.trunc(baseRect.w * (scale - 1)), Math.trunc(baseRect.h * (scale - 1)));
  const left = r.x;
  const right = r.x + r.w;
  const top = r.y;
  const bottom = r.y + r.h;
  const burst = [
    [cx, top + 1], [cx + 9, cy - 15], [right - 3, cy - 12], [cx + 16, cy],
    [right - 1, cy + 13], [cx + 7, cy + 12], [cx, bottom - 1], [cx - 8, cy + 12],
    [left + 1, cy + 13], [cx - 16, cy], [left + 3, cy - 12], [cx - 9, cy - 15],
  ];
  const alphaRing = Math.max(30, Math.floor(150 * (1 - phase)));
  circle(ctx, c, Math.floor(r.w / 2) + Math.floor(16 * phase), rgba(239, 68, 68, alphaRing));
  circle(ctx, c, Math.floor(r.w / 2), rgb(248, 113, 113));
  polygon(ctx, burst, rgb(239, 68, 68));
  polygon(ctx, burst.filter((_, index) => index % 2 === 0), rgb(255, 214, 10));
  circle(ctx, c, Math.max(12, Math.floor(r.w / 5)), COLORS.white);
  centeredText(ctx, "BOOM", rect(r.x - 4, cy - 10, r.w + 8, 22), COLORS.danger);
}

function drawCollision(ctx, r, phase) {
  const c = center(r);
  const [cx, cy] = c;
  const ringRadius = 12 + Math.floor(18 * phase);
  const alpha = Math.max(35, Math.floor(190 * (1 - phase)));
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  ring(ctx, c, ringRadius, rgba(220, 38, 38, alpha), 4);
  ctx.restore();
  const jitter = Math.trunc(4 * Math.sin(phase * Math.PI * 6));
  for (let angle = 0; angle < 360; angle += 45) {
    const rad = (angle * Math.PI) / 180;
    const inner = [cx + Math.trunc(Math.cos(rad) * (8 + jitter)), cy + Math.trunc(Math.sin(rad) * (8 + jitter))];
    const outer = [cx + Math.trunc(Math.cos(rad) * (18 + 10 * phase)), cy + Math.trunc(Math.sin(rad) * (18 + 10 * phase))];
    line(ctx, inner, outer, rgb(255, 214, 10), 3);
  }
  const badge = rect(cx - 24, cy - 24 - 10, 48, 20);
  fillRect(ctx, badge, rgb(254, 242, 242), 10);
  strokeRect(ctx, badge, COLORS.danger, 1, 10);
  centeredText(ctx, "BUMP", badge, COLORS.danger);
}

// Trace of the latest moves, older ones fainter. The fade uses solid colours, not
// transparency, so that joints and cells crossed twice do not turn darker.
const TRAIL_FROM = [184, 205, 234];
const TRAIL_TO = [43, 100, 179];

function drawTrail(ctx, moves, cell, cellRect) {
  const bands = Math.min(8, moves.length);
  ctx.save();
  // A thin line: a twelfth of a cell, but at least 2 screen pixels where a large grid is scaled down.
  ctx.lineWidth = Math.max(cell / 12, 2 / ctx.getTransform().a);
  ctx.lineCap = "round";
  for (let band = 0; band < bands; band++) {
    ctx.strokeStyle = rgb(...TRAIL_FROM.map((from, k) => Math.round(from + ((TRAIL_TO[k] - from) * (band + 1)) / bands)));
    ctx.beginPath();
    for (const [from, to] of moves.slice(Math.floor((band * moves.length) / bands), Math.floor(((band + 1) * moves.length) / bands))) {
      ctx.moveTo(...center(cellRect(from)));
      ctx.lineTo(...center(cellRect(to)));
    }
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Board.

const sameCell = (a, b) => Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1];

// The gym's axis gutter; also leaves room for BUMP badges drawn past the edge.
export const BOARD_MARGIN = 24;

// The nine local status features (the robot cell first), as in the gym.
const LOCAL_OFFSETS = [[0, 0], [-1, 0], [0, 1], [1, 0], [0, -1], [-1, -1], [-1, 1], [1, 1], [1, -1]];

export function boardSize(state) {
  const rows = state.grid.length;
  const cols = state.grid[0]?.length || 1;
  const cell = cellSizeFor(rows, cols);
  return {
    rows,
    cols,
    cell,
    width: cols * cell + BOARD_MARGIN * 2,
    height: rows * cell + BOARD_MARGIN * 2,
  };
}

function isInterpolating(state, progress) {
  const meta = state.render || {};
  return (
    Array.isArray(meta.previous_robot_pos) &&
    !sameCell(meta.previous_robot_pos, state.robot_pos) &&
    !meta.manual_reset &&
    progress < 0.999
  );
}

// Grids above 20 cells label 1 and every fifth line; scaled down in a browser,
// a number on every 28px cell would be unreadable.
const showAxisLabel = (index, count) => count <= 20 || index === 1 || index % 5 === 0;

/**
 * Draws the board with its top-left grid cell at (0, 0) in gym pixel units.
 * `robotProgress` and `effectPhase` match the gym's robot_progress and
 * boom/collision phases (0..1). `showEffects: false` hides BUMP/BOOM markers,
 * which read as noise in still snapshots.
 */
export function drawBoard(ctx, state, { robotProgress = 1, effectPhase = 1, showEffects = true } = {}) {
  const { rows, cols, cell } = boardSize(state);
  const meta = state.render || {};
  const robotPos = state.robot_pos;
  const previousPos = Array.isArray(meta.previous_robot_pos) ? meta.previous_robot_pos : null;
  const obstacles = new Set((state.obstacles || []).map(([row, col]) => `${row},${col}`));
  const cellRect = ([row, col]) => rect((col - 1) * cell, (row - 1) * cell, cell, cell);
  const interpolating = isInterpolating(state, robotProgress);
  // While a move is being animated its own line is drawn further down.
  const trail = (interpolating ? state.trail?.slice(0, -1) : state.trail) || [];
  const observed = new Set(robotPos ? LOCAL_OFFSETS.map(([dr, dc]) => `${robotPos[0] + dr},${robotPos[1] + dc}`) : []);

  const gridW = cols * cell;
  const gridH = rows * cell;
  const boardBg = rect(-2, -2, gridW + 4, gridH + 4);
  fillRect(ctx, rect(boardBg.x, boardBg.y + 4, boardBg.w, boardBg.h), rgba(15, 23, 42, 24), 16);
  fillRect(ctx, boardBg, COLORS.board, 16);
  strokeRect(ctx, boardBg, COLORS.panelLine, 1, 16);

  for (let col = 1; col <= cols; col++) if (showAxisLabel(col, cols)) centeredText(ctx, String(col), rect((col - 1) * cell, -BOARD_MARGIN, cell, BOARD_MARGIN), COLORS.muted);
  for (let row = 1; row <= rows; row++) if (showAxisLabel(row, rows)) centeredText(ctx, String(row), rect(-BOARD_MARGIN, (row - 1) * cell, BOARD_MARGIN, cell), COLORS.muted);

  const observationTint = rgba(45, 105, 170, 14);
  for (let row = 1; row <= rows; row += 1) {
    for (let col = 1; col <= cols; col += 1) {
      const pos = [row, col];
      const r = cellRect(pos);
      fillRect(ctx, rect(r.x + 1, r.y + 2, r.w, r.h), COLORS.tileShadow, 11);
      fillRect(ctx, r, (row + col) % 2 === 0 ? COLORS.tileAlt : COLORS.tile, 11);
      const inner = inflate(r, -9);
      if (sameCell(pos, previousPos) && !sameCell(pos, robotPos)) fillRect(ctx, inner, COLORS.tileSeen, 10);
      if (sameCell(pos, state.dock)) drawDock(ctx, inner, sameCell(pos, robotPos));
      else if (obstacles.has(`${row},${col}`)) drawObstacle(ctx, inner);
      else drawDirt(ctx, inner, state.grid[row - 1][col - 1]);
      // A light information tint keeps the 3x3 field visible without obscuring
      // the dirt-scale colours underneath it.
      if (observed.has(`${row},${col}`)) fillRect(ctx, inner, observationTint);
      strokeRect(ctx, r, COLORS.grid, 1, 11);
      if (sameCell(pos, robotPos)) {
        strokeRect(ctx, inflate(r, -4), COLORS.accent, 3, 12);
        if (!interpolating && !trail.length) {
          drawRobot(ctx, inner);
          if (sameCell(pos, state.dock)) drawDockBadge(ctx, inner);
        }
      }
      if (showEffects && sameCell(meta.boom_pos, pos)) drawBoom(ctx, inflate(r, -12), effectPhase);
    }
  }

  if (showEffects && meta.move_case === "bump" && Array.isArray(meta.collision_pos) && robotPos) {
    const [targetRow, targetCol] = meta.collision_pos;
    const inside = targetRow >= 1 && targetRow <= rows && targetCol >= 1 && targetCol <= cols;
    let collisionRect;
    if (inside) {
      collisionRect = inflate(cellRect(meta.collision_pos), -10);
    } else {
      const current = inflate(cellRect(robotPos), -10);
      collisionRect = { ...current };
      if (targetRow < 1) collisionRect.y = current.y + 4 - current.h / 2;
      else if (targetRow > rows) collisionRect.y = current.y + current.h - 4 - current.h / 2;
      else if (targetCol < 1) collisionRect.x = current.x + 4 - current.w / 2;
      else if (targetCol > cols) collisionRect.x = current.x + current.w - 4 - current.w / 2;
    }
    drawCollision(ctx, collisionRect, effectPhase);
  }

  if (trail.length) {
    drawTrail(ctx, trail, cell, cellRect);
    // The robot goes on top of its trace.
    if (!interpolating && robotPos) {
      const inner = inflate(cellRect(robotPos), -9);
      drawRobot(ctx, inner);
      if (sameCell(robotPos, state.dock)) drawDockBadge(ctx, inner);
    }
  }

  if (interpolating) {
    const start = center(inflate(cellRect(previousPos), -9));
    const endRect = inflate(cellRect(robotPos), -9);
    const end = center(endRect);
    const moving = [
      Math.trunc(start[0] + (end[0] - start[0]) * robotProgress),
      Math.trunc(start[1] + (end[1] - start[1]) * robotProgress),
    ];
    line(ctx, start, end, COLORS.accentSoft, 8);
    line(ctx, start, moving, COLORS.accent, 3);
    drawRobot(ctx, endRect, { centerOverride: moving });
  }

  // The same nine local features shown by the gym viewer, clipped to the map.
  if (robotPos) {
    const visible = LOCAL_OFFSETS
      .map(([dr, dc]) => [robotPos[0] + dr, robotPos[1] + dc])
      .filter(([r, c]) => r >= 1 && r <= rows && c >= 1 && c <= cols);
    const view = visible.slice(1).reduce((acc, pos) => union(acc, cellRect(pos)), cellRect(visible[0]));
    dashedRect(ctx, inflate(view, -4), COLORS.observation, 9, 5);
  }
}

/** The gym side panel's Map Key: these icons, then the dirt intensity scale. */
export const LEGEND_ITEMS = ["dock", "robot", "obstacle"];
export const LEGEND_LABELS = { dock: "Charging dock", robot: "Robot", obstacle: "Obstacle", clean: "Clean" };
export const DIRT_SCALE_LABELS = [["Clean", ""], ["Dirt level", "1"], ["Dirt level", "2"], ["Dirt level", "3"]];

export function drawLegendMarker(ctx, r, kind) {
  // Reuse the grid drawers at legend size so each icon matches the board exactly.
  if (kind === "dock") {
    drawDock(ctx, r);
    return;
  }
  if (kind === "robot") {
    drawDirt(ctx, r, 0);
    drawRobot(ctx, r, { shadow: false });
  } else if (kind === "obstacle") {
    drawObstacle(ctx, r);
  } else {
    drawDirt(ctx, r, { clean: 0, dirt_1: 1, dirt_2: 2, dirt_3: 3 }[kind] ?? 0);
  }
  strokeRect(ctx, r, COLORS.grid, 1, scaled(10, r, 3));
}

/** CSS form of the dirt scale: white, then the dot colour of levels 1, 2 and 3. */
export const DIRT_SCALE_GRADIENT = `linear-gradient(to right, ${[[255, 255, 255], ...[1, 2, 3].map((l) => DIRT_LEVELS[l].dot)].map((c) => rgb(...c)).join(", ")})`;

/** draw_dirt_scale: continuous heatmap with ticks at the discrete levels. */
export function drawDirtScale(ctx, r) {
  const stops = [[255, 255, 255], ...[1, 2, 3].map((level) => DIRT_LEVELS[level].dot)];
  const gradient = ctx.createLinearGradient(r.x, 0, r.x + r.w, 0);
  stops.forEach((color, index) => gradient.addColorStop(index / 3, rgb(...color)));
  ctx.fillStyle = gradient;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  strokeRect(ctx, r, COLORS.grid, 1, 5);
  for (let index = 0; index < 4; index++) {
    const x = r.x + Math.round((index * (r.w - 1)) / 3);
    line(ctx, [x, r.y + r.h - 4], [x, r.y + r.h + 4], index >= 2 ? COLORS.white : COLORS.muted, 2);
  }
}

export { rect };
