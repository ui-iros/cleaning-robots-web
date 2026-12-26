import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

// Run from frontend/: node tests/viewer.browser.mjs
const server = await createServer({ server: { host: "127.0.0.1", port: 5182, strictPort: true } });
const screenshots = await mkdtemp(join(tmpdir(), "cleaning-robots-viewer-"));
await server.listen();
let browser;
try {
  browser = await chromium.launch({ headless: true, channel: "msedge" });
  const page = await browser.newPage({ viewport: { width: 1100, height: 1100 } });
  const errors = [], external = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (request) => { if (/^https?:/.test(request.url()) && !request.url().startsWith("http://127.0.0.1:5182/")) external.push(request.url()); });
  await page.goto("http://127.0.0.1:5182/");
  const view = page.locator(".replay-view");
  await view.locator(".viewer-map .tk-canvas").waitFor();
  // One page only: the replay page, with 7x7 next to the large grids and every model on CleaningRobots-v1.
  assert.equal(await page.title(), "CleaningRobots-v1 | Policy viewer");
  for (const name of ["Single grid", "Multi-grid benchmark", "Large grids"]) assert.equal(await page.getByRole("button", { name, exact: true }).count(), 0);
  assert.deepEqual(await page.locator(".grid-picker button").allTextContents(), ["7\u00d77", "14\u00d714", "20\u00d720", "25\u00d725", "40\u00d740", "50\u00d750"]);
  assert.equal(await page.getByRole("button", { name: "7\u00d77", exact: true }).getAttribute("aria-pressed"), "true");
  assert.equal(await view.locator(".map-heading h1").innerText(), "CleaningRobots-v1");
  assert.equal(await view.locator(".legend-item").count(), 3);
  assert.equal(await view.locator(".dirt-scale-labels li").count(), 4);
  assert.equal(await view.locator(".observation-key").count(), 1);
  const panelValue = (label) => view.locator(".status-card").filter({ has: page.getByText(label, { exact: true }) }).locator("dd");
  const algorithm = page.getByLabel("Replay algorithm", { exact: true });
  const multiGrid = page.getByRole("button", { name: "Multi-grid", exact: true });
  const setMultiGrid = async (on) => {
    if ((await multiGrid.getAttribute("aria-pressed")) !== String(on)) await multiGrid.click();
    assert.equal(await multiGrid.getAttribute("aria-pressed"), String(on));
  };
  assert.equal(await multiGrid.isVisible(), true);
  assert.equal(await algorithm.inputValue(), "ppo");
  assert.deepEqual(await algorithm.locator("option").allTextContents(), ["PPO", "TRPO", "A2C", "DQN", "SAC", "Random"]);
  const load = async (size) => {
    const data = JSON.parse(await readFile(new URL(`../public/replays/${size}.json`, import.meta.url), "utf8"));
    await page.getByRole("button", { name: `${size}\u00d7${size}`, exact: true }).click();
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await page.waitForFunction((label) => document.querySelector(".replay-step")?.textContent === label, `Step 0 / ${data.steps.toLocaleString("en-US")}`);
    await page.getByRole("button", { name: "Final state", exact: true }).click();
    return data;
  };
  const colour = (locator) => locator.evaluate((node) => getComputedStyle(node).color);
  // The comparison widgets must reuse the colours of the single view, so read those first.
  const WIDGETS = ["Last Action", "Position (row, col)", "Battery ran out", "Dirt left", "Battery", "Episode Return"];
  const single = {};
  for (const size of [7, 14, 50]) {
    const { runs } = await load(size);
    for (const id of ["ppo", "random"]) {
      await algorithm.selectOption(id);
      const { final } = runs.find((run) => run.algo === id);
      assert.equal(await panelValue("Dirt left").innerText(), `${final.dirtPct.toFixed(1)}%`);
      assert.equal(await panelValue("Battery ran out").innerText(), `${final.depletions}\u00d7`);
      assert.equal(await panelValue("Episode Return").innerText(), final.episodeReturn.toFixed(1));
      if (size === 7) {
        single[id] = {};
        for (const label of WIDGETS) single[id][label] = await colour(label === "Battery" ? view.locator(".battery-panel strong") : panelValue(label));
      }
      await page.screenshot({ path: join(screenshots, `replay-single-${size}-${id}.png`), fullPage: true });
    }
    assert.equal(await view.locator(".controller-status strong").innerText(), "Random policy");
    assert.match(await view.locator(".controller-status small").innerText(), /Moves only/);
    await algorithm.selectOption("ppo");
  }
  await algorithm.selectOption("sac");
  await setMultiGrid(true);
  assert.equal(await algorithm.count(), 0);
  await page.waitForFunction(() => document.querySelectorAll(".replay-card canvas").length === 6);
  assert.deepEqual(await page.locator(".replay-card h2").allTextContents(), ["PPO", "TRPO", "A2C", "DQN", "SAC", "Random"]);
  assert.equal(await view.locator(".dirt-scale-labels li").count(), 4);
  const sacHandle = page.getByRole("button", { name: "Move SAC grid" });
  const trpoCard = page.locator('.replay-card[data-algorithm="trpo"]');
  await sacHandle.scrollIntoViewIfNeeded();
  const grip = await sacHandle.boundingBox();
  const target = await trpoCard.locator("header").boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 5 });
  await page.mouse.up();
  assert.deepEqual(await page.locator(".replay-card h2").allTextContents(), ["PPO", "SAC", "TRPO", "A2C", "DQN", "Random"]);
  await setMultiGrid(false);
  assert.equal(await algorithm.inputValue(), "sac");
  await setMultiGrid(true);
  assert.deepEqual(await page.locator(".replay-card h2").allTextContents(), ["PPO", "SAC", "TRPO", "A2C", "DQN", "Random"]);
  for (const [width, size] of [[1100, 7], [1100, 14], [1100, 40], [920, 50], [390, 50]]) {
    await page.setViewportSize({ width, height: 1100 });
    const data = await load(size);
    for (const run of data.runs) {
      const card = page.locator(`.replay-card[data-algorithm="${run.algo}"]`);
      assert.deepEqual(await card.locator("dt").allTextContents(), WIDGETS);
      const values = await card.locator("dd").allTextContents();
      const cell = run.pos[data.steps];
      assert.equal(values[1], `${Math.floor(cell / data.cols) + 1}, ${(cell % data.cols) + 1}`);
      assert.equal(values[2], `${run.final.depletions}\u00d7`);
      assert.equal(values[3], `${run.final.dirtPct.toFixed(1)}%`);
      assert.equal(values[5], run.final.episodeReturn.toFixed(1));
      // Six equal boxes in two rows of three, with nothing cut off.
      const boxes = await card.locator(".status-card").evaluateAll((nodes) => nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return { x: Math.round(box.x), y: Math.round(box.y), width: box.width, height: box.height, clipped: node.scrollWidth > node.clientWidth };
      }));
      assert.equal(new Set(boxes.map((box) => box.x)).size, 3, "three columns");
      assert.equal(new Set(boxes.map((box) => box.y)).size, 2, "two rows");
      for (const side of ["width", "height"]) assert.ok(Math.max(...boxes.map((box) => box[side])) - Math.min(...boxes.map((box) => box[side])) <= 1, `equal ${side}`);
      assert.ok(boxes.every((box) => !box.clipped), `${run.algo} ${size}x${size} at ${width}px is cut off`);
      if (size === 7 && single[run.algo]) {
        for (const [index, label] of WIDGETS.entries()) assert.equal(await colour(card.locator("dd").nth(index)), single[run.algo][label], `${run.algo} ${label}`);
      }
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `no horizontal overflow at ${width}px`);
    await page.screenshot({ path: join(screenshots, `replay-${size}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1100, height: 1100 });
  // The trace is off by default, only adds lines while on, and switching it off restores the board.
  const trace = page.getByRole("button", { name: /^Trace/ });
  const boards = () => view.locator("canvas.tk-canvas").evaluateAll(async (nodes) => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return nodes.map((node) => node.toDataURL());
  });
  for (const mode of ["ppo", "all"]) {
    await setMultiGrid(mode === "all");
    if (mode !== "all") await algorithm.selectOption(mode);
    for (const size of [7, 50]) {
      await load(size);
      await page.getByLabel("Timeline", { exact: true }).fill("300");
      await page.waitForFunction(() => document.querySelector(".replay-step")?.textContent.startsWith("Step 300 /"));
      assert.equal(await trace.getAttribute("aria-pressed"), "false");
      assert.equal(await trace.innerText(), "Trace: Off");
      const plain = await boards();
      assert.equal(plain.length, mode === "all" ? 6 : 1);
      await trace.click();
      assert.equal(await trace.getAttribute("aria-pressed"), "true");
      assert.equal(await trace.innerText(), "Trace: On");
      const traced = await boards();
      assert.ok(traced.every((image, index) => image !== plain[index]), `${mode} ${size}: the trace is drawn`);
      await trace.click();
      assert.equal(await trace.getAttribute("aria-pressed"), "false");
      assert.match(await view.locator(".replay-step").innerText(), /^Step 300 /);
      const restored = await boards();
      assert.ok(restored.every((image, index) => image !== traced[index]), `${mode} ${size}: off removes the trace`);
    }
  }
  await setMultiGrid(false);
  await algorithm.selectOption("ppo");
  await load(7);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  const replayStep = page.locator(".replay-step");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForFunction(() => !document.querySelector(".replay-step").textContent.startsWith("Step 0 "));
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  assert.equal(await replayStep.innerText(), "Step 0 / 500");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: join(screenshots, "mobile.png"), fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "Mobile must not overflow horizontally");
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  // A recording that fails to load must be visible and retryable.
  await page.route("**/replays/7.json", (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.reload();
  await page.getByRole("alert").waitFor();
  assert.equal(await page.getByRole("button", { name: "Play", exact: true }).isDisabled(), true);
  await page.unroute("**/replays/7.json");
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await view.locator(".viewer-map .tk-canvas").waitFor();
  console.log(`Browser checks passed: one replay page, 7x7 to 50x50 on v1, single and all-six views, playback, mobile, load error. Screenshots: ${screenshots}`);
} finally {
  await browser?.close(); await server.close();
}
