# Performance measurements (§10, §13.4)

**Status: measured 2026-12-05 (Phase 3–4); per-theme and packaging numbers added 2026-12-09; Galaxy fix and the 30-minute soak added 2026-12-09 (Phase 8).** A low-end iGPU and cold start with a populated profile are still unmeasured.

## How to measure

```fish
set -x PATH $HOME/.local/share/nvm/v24.23.0/bin $PATH
pnpm test:perf            # ~3 min, real kiosk window; PERF_SOAK_S=1800 for the 30-minute soak
```

The test prints one `PERF_RESULTS {…}` JSON block. Copy it here with the date, machine and viewport.

| Scenario | What it does | Budget (§10) |
|---|---|---|
| A. flood | 8 key intents per 16 ms tick (the per-frame spawn cap) + pointer moves: 80 live entities + recycling fast exits + a full 300-particle ring | JS frame time ≤ 6 ms (80 entities + 300 particles + scene) |
| B. mash | ~1 key per 16 ms (~60/s) + pointer moves | ≤ 4 ms at 80 entities |
| C. soak | mixed mash, post-GC heap every 15 s | heap flat |
| D. idle | no input for 13 s, then 10 s measured | rAF callbacks = 0; main thread ≈ 0 ms/s; CPU ≈ 0 % |

Frame time = duration of each `requestAnimationFrame` callback (game update + canvas command recording). GPU raster time is not included; this machine's GPU is not an "iGPU on a low-end laptop", so the budget still needs one run there.

## Results

| Date | Machine / viewport | A p50 / p95 / max (ms) | B p50 / p95 / max (ms) | Heap start → end (MB) | D rAF cb / main ms per s |
|---|---|---|---|---|---|
| 2026-12-05 | Ryzen 7 5800H (Vega iGPU + RTX 3060 present), 1920×1080 @1×, Wayland kiosk | 0.3 / 0.6 / 1.2 (748 frames) | 0.3 / 0.4 / 0.8 (755 frames) | 2.69 → 2.76 (90 s soak, flat) | 0 / 0.03–0.05 |

| 2026-12-05 (after Phase 4, audio wired in the app; before Phase 5) | same machine, 1920×1080 @1×, Wayland kiosk | 0.4 / 0.6 / 1.5 (727 frames) | 0.3 / 0.5 / 0.7 (755 frames) | 3.05 → 3.12 (90 s soak, flat) | 0 / 0.03 |

The second row is the re-run requested before Phase 5: the app now creates the AudioContext and plays a tone per key during the flood and mash scenarios (the spec does not assert on sound), so these are frame times with audio running. Main thread: A 41 ms/s, B 35 ms/s; D: Browser 0 %, Tab 0.09 %, Utility 0.09 %. Still within budget (A ≤ 6 ms, B ≤ 4 ms), no regression from audio. Whether the speech was audible is for the user to say (not measurable here). The 30-minute soak was not run (user declined).

Main thread (first row): A 35 ms/s, B 30 ms/s of busy time. D: process CPU 0 % (Browser 0.006 %). All within budget (A ≤ 6 ms, B ≤ 4 ms): the glyph-sprite cache was not needed.

## Audio (Phase 4, `tests/e2e/audio.spec.ts`)

| Metric | Budget | Measured |
|---|---|---|
| Input → `start()` of the sound (our code: router → next frame → game event → engine) | within one frame | p50 6.1 ms, worst 13.4 ms (10 real key presses) |
| AudioContext base latency (`latencyHint: 0`) | — | 2.7 ms (`'interactive'`: 10.7 ms) |
| Platform output latency (PipeWire) | outside app control | **varies by run: 8–26 ms** |
| Input → sound total | ≤ 30 ms | 24 ms worst in the last run (13.4 + 2.7 + 8); **an earlier run with output latency 24 ms and 'interactive' gave 49 ms**. So the budget holds only when the sound server reports a small output latency. |
| Contexts created / state after Play | 1 / running | 1 / running |
| Speech | one English voice | "English (America) espeak-ng" of 945 English (14 805 total); `start` + `end` events seen |



| Metric | Budget | Now |
|---|---|---|
| JS main chunk incl. Standard theme (gzip) | ≤ 35 KB | **10.4 KB** (`pnpm build`, one chunk) |
| CSS (gzip) | — | 1.4 KB |
| Frame-loop allocations | zero after warm-up | by construction: pooled entities/particles, reused pose objects, a cached colour-string table; not yet verified with a heap profiler |
| Timers/listeners added in Phase 3 | 1 rAF, 1 ResizeObserver, 1 matchMedia listener | matches; plus 2 canvas context-lost/restored listeners |

Phase 5 added the menu's ambient scene (30 fps, stops while Settings is open): its CPU/frame time is not measured yet. Main chunk after Phase 5: 19.6 KB gzip, CSS 3.9 KB.

Not yet measured: input → visual latency (same frame by design), theme switch times (Phase 6), idle menu at 30 fps (the menu scene is Phase 5), cold start, frame time with audio running under the full flood (perf spec predates audio; re-run before Phase 5).

## Phase 6 (themes)

Main chunk 26.4 KB gzip (budget 35); lazy chunks gzip: galaxy 1.8, ocean 2.4, farm 2.6, shared art 0.8 (budget 40 each); CSS 3.9 KB. Atlas memory ≈ 8 sprites × 192² × 4 B ≈ 1.2 MB at dpr 1 (≈4.7 MB at dpr 2), closed on switch.

**Measured 2026-12-09** (`pnpm test:perf tests/perf/themes.spec.ts`, real Wayland kiosk window, Ryzen 7 5800H, 1920×1080 @1×). Each theme: A flood and B mash for ~10 s each, C heap over a 30 s soak, D idle 10 s. Frame time = our rAF callback only (no GPU raster).

| Theme | A flood p50 / p95 / max (ms) | A frames | B mash p50 / p95 / max (ms) | B frames | Heap start → end (MB) | D idle rAF cb / main ms per s |
|---|---|---|---|---|---|---|
| standard | 0.4 / 0.7 / 1.3 | 574 | 0.3 / 0.5 / 1.0 | 577 | 3.34 → 3.38 | 0 / 0.10 |
| galaxy | 0.6 / 1.2 / 1.4 | **301** | 0.4 / 0.7 / 1.1 | **268** | 3.43 → 3.47 | 0 / 0.12 |
| ocean | 0.7 / 1.3 / 2.4 | 599 | 0.6 / 1.1 / 1.6 | 603 | 3.48 → 3.52 | 0 / 0.12 |
| farm | 0.8 / 1.4 / 3.0 | 567 | 0.6 / 1.2 / 1.6 | 575 | 3.51 → 3.53 | 0 / 0.09 |

All within budget (A ≤ 6 ms, B ≤ 4 ms, heap flat, idle 0 rAF callbacks). Galaxy delivered about half the rAF callbacks in that run (301 / 268 against ~575); **resolved in Phase 8, see below.**

Theme switch (same run, `theme switch` test; budgets: first load ≤ 400 ms, cached ≤ 100 ms; "commit" = click → `data-theme` changes, "first frame" = the next frame's callback):

| | First load commit + first frame (ms) | Cached commit, 5 runs (ms) | Cached first frame (ms) |
|---|---|---|---|
| galaxy | 29.7 + 0.8 | 24.5–29.7 | 0.2–0.9 |
| ocean | 52.5 + 0.7 | 13.7–16.1 | 0.2–0.5 |
| farm | 53.1 + 0.8 | 18.3–19.2 | 0.2–0.4 |
| standard | (bundled) | 0.4–0.5 | 0.2–0.6 |

100 switches (a scheme change every tenth): commit mean 11.8 ms, p95 23.3, max 31.8; heap 3.63 MB before → 3.65 MB after (atlases are released). The Phase 6 spec bug that made this test time out (choosing the already-active theme) was fixed first.

Not measured: a low-end iGPU, cold start, the menu's ambient scene at 30 fps.

## Phase 7 (packaging)

`pnpm dist:linux` on 2026-12-09: AppImage 125.8 MB, pacman 119.9 MB (Electron is ~95 % of that); the app itself is the same ~26 KB main chunk. The packaged app boots to the menu in well under a second (`pnpm test:packaged`, 0.4 s to `data-state="Menu"`). Cold start with a populated profile is still unmeasured.

## Phase 8: the Galaxy frame rate, and the 30-minute soak

### Galaxy delivered half the frames (fixed)

`tests/perf/fps.spec.ts` (`PERF_FPS_ORDER=galaxy,standard,galaxy,ocean,…`) counts rAF callbacks over 10 s of the 8-keys-per-tick flood, one fresh app per theme. It reproduced the problem every time, so it was not a one-off, and the order did not matter:

| Run | galaxy | standard | ocean |
|---|---|---|---|
| Before the fix | 37, 37, 37 callbacks/s | 69 | — |
| Both Galaxy letter strokes removed (the experiment) | **75** | 69 | — |
| After the fix | **70, 70** | 70 | 74 |

**Cause:** Galaxy's "glow" letters drew a halo with `strokeText` at a line width of 38 glyph units, plus a second 12-unit stroke, per letter per frame (up to 80 letters). Stroking text outlines is expensive on the GPU-raster path; our own JS time stayed at ~0.6 ms, which is why the frame-time numbers looked fine while the callback count halved (the compositor was the bottleneck, so rAF was throttled). The other themes' letter styles use thin strokes or plain fills.

**Fix:** the halo is now one `drawImage` of a cached soft radial-glow image per character colour (`#glow` in `src/render/canvas-renderer.ts`, 128 px, built on first use, at most five per scheme); the thin edge stroke and the fill stay. **The glow now looks like a soft disc instead of a halo that follows the letter's outline; no screenshot comparison exists for in-game letters (the visual tests cover the menu and Settings only), so this look change needs a human eye on Galaxy letters.**

### 30-minute soak (`PERF_SOAK_S=1800 pnpm test:perf tests/perf/perf.spec.ts`, 2026-12-09, Standard theme, same machine, 1920×1080 @1×)

| Scenario | Result |
|---|---|
| A flood p50 / p95 / max | 0.4 / 0.6 / 1.2 ms (709 frames); main thread 41 ms/s |
| B mash p50 / p95 / max | 0.3 / 0.5 / 1.2 ms (640 frames); main thread 30 ms/s |
| C heap after GC, every 15 s for 30 min (121 samples) | **3.34 → 4.75 MB (+1.4 MB)** |
| D idle 10 s | 0 rAF callbacks, main thread 0.03 ms/s, process CPU 0 % (Tab/Utility ≤ 0.1 %) |

The test passed (budgets: A ≤ 6 ms, B ≤ 4 ms, idle 0 callbacks). **The heap is not perfectly flat:** it rose in discrete steps (3.34, 3.8, 4.0, 4.3, 4.75 MB) and was flat for the last ~7 minutes. A leak would be steady and linear; this looks like one-off cache fills (first speech, combo, peek-a-boo, glyph and colour strings) but that is a reading of the curve, not proven with a heap profiler. Over 30 minutes of continuous 60-keys/s mashing, 1.4 MB is not a concern for a toy; if it ever matters, take a heap snapshot at minute 5 and minute 30 and diff them.

The 30-minute soak was run on Standard only; the per-theme 30 s heap numbers above cover the other themes.
