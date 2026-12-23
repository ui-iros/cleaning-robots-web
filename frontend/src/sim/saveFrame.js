import { ACTIONS } from "./localSimulation.js";
import { BOARD_MARGIN, COLORS, DIRT_SCALE_LABELS, LEGEND_ITEMS, LEGEND_LABELS, boardSize, drawBoard, drawDirtScale, drawLegendMarker, rect } from "./gymRenderer.js";

// Export the map and its status/key together using the gym frame layout
// (CleaningRobotEnv._render_frame), as in Tkinter's Save PNG.
export function saveFrame(state, mode, controller) {
  const margin = 24, header = 72, gutter = BOARD_MARGIN, panelWidth = 352;
  const { cell, rows, cols } = boardSize(state);
  const gridW = cols * cell, gridH = rows * cell, mapW = Math.max(440, gridW);
  const width = margin * 3 + gutter + mapW + panelWidth;
  const height = margin * 2 + header + gutter + Math.max(gridH + 102, 720);
  const gridLeft = margin + gutter, gridTop = margin + header + gutter;

  const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  const font = (size, weight = 700) => `${weight} ${size}px "Segoe UI", sans-serif`;
  const text = (value, x, y, size = 15, color = COLORS.text, align = "left") => {
    ctx.font = font(size); ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = "top"; ctx.fillText(String(value), x, y);
  };
  const box = (x, y, w, h, fill, border = COLORS.panelLine, radius = 6) => {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, radius); ctx.fillStyle = fill; ctx.fill();
    if (border) { ctx.strokeStyle = border; ctx.lineWidth = 1; ctx.stroke(); }
  };
  const pill = (x, y, w, h, label, fill, color) => {
    box(x, y, w, h, fill, null, h / 2);
    ctx.font = font(15); ctx.fillStyle = color; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  };

  ctx.fillStyle = COLORS.bg; ctx.fillRect(0, 0, width, height);
  text("CleaningRobots-v0", margin, 11, 24);
  text("Full map", margin, 49, 15, COLORS.muted);
  pill(margin + 94, 45, 140, 24, state.render.dynamic_dirt ? "DYNAMIC DIRT" : "STATIC DIRT", COLORS.accentSoft, COLORS.accent);
  text(mode, margin, 78, 15, COLORS.muted);

  ctx.save(); ctx.translate(gridLeft, gridTop); drawBoard(ctx, state, { showEffects: true }); ctx.restore();

  const footerY = gridTop + gridH + 22;
  ctx.save(); ctx.setLineDash([6, 4]); ctx.strokeStyle = COLORS.observation; ctx.lineWidth = 2; ctx.strokeRect(gridLeft, footerY, 30, 20); ctx.restore();
  text("Local observation (3 x 3)", gridLeft + 42, footerY + 1, 18, COLORS.observation);
  text("Robot cell + 8 neighbors", gridLeft + 42, footerY + 30, 15, COLORS.muted);
  text("Outside-grid neighbors: blocked", gridLeft + 42, footerY + 54, 15, COLORS.muted);

  const panel = rect(gridLeft + mapW + margin, gridTop, panelWidth, height - gridTop - margin);
  const left = panel.x + 18, right = panel.x + panel.w - 18;
  box(panel.x, panel.y, panel.w, panel.h, COLORS.panel);
  const section = (label, y) => {
    text(label, left, y, 18);
    ctx.strokeStyle = COLORS.panelLine; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(left, y + 27.5); ctx.lineTo(right, y + 27.5); ctx.stroke();
  };

  const batteryRatio = state.battery / Math.max(state.battery_capacity, 1);
  const batteryColor = batteryRatio > 0.25 ? COLORS.battery : COLORS.danger;
  const bump = state.render.move_case === "bump", reset = state.render.manual_reset;
  const status = reset ? "RESET" : bump ? "BUMP" : state.truncated ? "HORIZON" : state.action ? "ACTIVE" : "READY";

  let y = panel.y + 18;
  section("Run Status", y);
  pill(panel.x + panel.w - 100, y - 1, 80, 22, status, reset || bump ? "rgb(254, 242, 242)" : "rgb(236, 253, 245)", reset || bump ? COLORS.danger : COLORS.battery);
  y += 44;
  text("Battery", left, y, 15, COLORS.muted);
  ctx.font = 'bold 16px Consolas, "Cascadia Mono", Menlo, monospace'; ctx.fillStyle = batteryColor; ctx.textAlign = "left";
  ctx.fillText(`${state.battery}/${state.battery_capacity}`, panel.x + panel.w - 88, y);
  box(left, y + 23, panel.w - 36, 12, "rgb(226, 232, 240)", null, 4);
  const fill = Math.max(0, Math.min(panel.w - 36, Math.floor((panel.w - 36) * batteryRatio)));
  if (fill) box(left, y + 23, fill, 12, batteryColor, null, 4);
  y += 50;

  const cardW = Math.floor((panelWidth - 58) / 2);
  const card = (x, cy, w, label, value, color = COLORS.text) => {
    box(x, cy, w, 56, COLORS.panelSoft); text(label, x + 12, cy + 8, 15, COLORS.muted); text(value, x + 12, cy + 31, 18, color);
  };
  const dirtyCells = state.grid.flat().filter((n) => n > 0).length;
  const totalDirt = state.grid.flat().reduce((a, b) => a + b, 0);
  card(left, y, cardW, "Last Action", ACTIONS[state.action] || "Reset", bump ? COLORS.danger : COLORS.accent);
  card(panel.x + 40 + cardW, y, cardW, "Position (row, col)", state.robot_pos.join(", ")); y += 66;
  card(left, y, cardW, "Dirty cells", dirtyCells, COLORS.warning);
  card(panel.x + 40 + cardW, y, cardW, "Total dirt level", totalDirt, COLORS.warning); y += 66;
  card(left, y, cardW, "Last Reward", state.reward.toFixed(1), state.reward >= 0 ? COLORS.battery : COLORS.danger);
  card(panel.x + 40 + cardW, y, cardW, "Step", `${state.step_count}/${state.render.max_steps}`); y += 66;
  card(left, y, panelWidth - 36, "Episode Return", state.episode_return.toFixed(1), COLORS.accent); y += 66;

  section("Map Key", y); y += 42;
  const legendCol = Math.floor((panelWidth - 54) / 2);
  LEGEND_ITEMS.forEach((kind, index) => {
    const x = left + (index % 2) * legendCol, iy = y + Math.floor(index / 2) * 46;
    drawLegendMarker(ctx, rect(x, iy - 9, 38, 38), kind);
    text(LEGEND_LABELS[kind], x + 44, iy + 1, 15);
  });

  const keyY = y + 96, keyW = panelWidth - 36;
  text("Dirt intensity", left, keyY, 18);
  text("Darker colour + more dots = higher level", left, keyY + 23, 15, COLORS.muted);
  const scale = rect(left + 32, keyY + 45, keyW - 64, 28);
  drawDirtScale(ctx, scale);
  DIRT_SCALE_LABELS.forEach(([label, level], index) => {
    const x = scale.x + Math.round((index * (scale.w - 1)) / 3), ty = scale.y + scale.h + 8;
    text(label, x, ty, 15, COLORS.muted, "center");
    if (level) text(level, x, ty + 15, 15, COLORS.text, "center");
  });

  const statusY = panel.y + panel.h - 76;
  const atDock = state.robot_pos.join() === state.dock.join();
  text("Controller", left, statusY, 15, COLORS.muted);
  text(controller, left, statusY + 22, 18);
  text(batteryRatio <= 0.25 ? "Low battery" : atDock ? "At charging dock" : "Away from dock", left, statusY + 46, 15, batteryColor);

  const link = document.createElement("a"); link.download = `cleaning-robots-step-${state.step_count}.png`; link.href = canvas.toDataURL("image/png"); link.click();
}
