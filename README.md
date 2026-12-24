# Cleaning Robots Web

![Lint](https://github.com/ui-iros/cleaning-robots-web/actions/workflows/lint.yml/badge.svg)

[Open the viewer](https://ui-iros.github.io/cleaning-robots-web/)

A browser viewer based on the Tkinter UI in [cleaning-robots-gym](https://github.com/ui-iros/cleaning-robots-gym), including its map colors, icons, local observation boundary, Run Status panel, and Map Key.

The published viewer runs entirely in the browser; no Python backend is required. It replays recorded episodes of the trained **PPO, TRPO, A2C, DQN, and SAC** policies, plus a random walk, on `CleaningRobots-v1`, the paper benchmark. The Python backend and training code remain in `backend/` and `ml/` for separate local work.

## Controls

- **Grid size:** 7×7, 14×14, 20×20, 25×25, 40×40 or 50×50.
- **Algorithm:** one algorithm with its Run Status, or all six side by side. Each trained policy uses the best of 10 training seeds and samples its actions (DQN: greedy); Random is a random walk that never cleans or charges.
- **Play, Reset, Final state:** play the episode at 2 to 1000 steps/s, or drag the timeline to any step.
- **Trace (off by default):** draws the robot's latest moves, about 3 seconds of playback, from 8 steps up to three grid widths.

## Development

```bash
cd frontend
npm ci
npm run dev
```

```bash
npm run lint
npm test
npm run build
```

No API URL or backend is needed for the viewer. See [DEPLOY.md](DEPLOY.md) for GitHub Pages deployment.

## Browser policies

`frontend/public/policies/*.json` contains only actor/Q-network weights and export metadata, including each source checkpoint's SHA-256. Inference follows [SB3 policy export](https://stable-baselines3.readthedocs.io/en/master/guide/export.html): normalized 14-feature observations, deterministic argmax for discrete policies, and tanh plus the original continuous-to-discrete adapter for SAC. The weights load on demand and are cached for the session. Failed loads show an error with Retry; they never fall back to random actions.

To regenerate exports and Python reference fixtures from the local checkpoints:

```powershell
.venv/Scripts/python.exe ml/export_browser_policies.py
```

`npm test` checks all five policies against Python outputs/actions on 128 observations each and checks observation normalization against 32 Gym states. It also verifies benchmark synchronization and simulation rules. The browser uses a different PRNG from NumPy, so complete trajectories differ from Python even though deterministic policy inference matches.

On Windows with Microsoft Edge installed, run the optional browser smoke checks from `frontend/`:

```bash
node tests/viewer.browser.mjs
```
