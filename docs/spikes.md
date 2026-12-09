# Phase 0 spike findings

Spike app: `spikes/phase0/` (throwaway; run with `./node_modules/.bin/electron spikes/phase0 --ozone-platform=wayland`).
Raw logs were written to `spikes/phase0/results/` (git-ignored); the numbers below are copied from them.

## Environment

| | |
|---|---|
| OS / session | CachyOS, KDE Plasma, **Wayland** session (`XDG_SESSION_TYPE=wayland`) |
| KWin | 6.8.3 |
| Electron / Chromium | 45.6.1 / 156.0.8078.129 |
| Node (dev) | 24.23.0, pnpm 12.26.0 |
| X11 session | **Not installed** (`/usr/share/xsessions` does not exist). "X11" below means XWayland inside the Wayland session. |

## Decision

**The KWin "Ignore global shortcuts" rule is _required_, not just recommended.**
`navigator.keyboard.lock()` plus kiosk does not stop Super, Alt+Tab or Ctrl+Alt+T on native Wayland. The KWin rule does, with or without the lock.

## (a) `navigator.keyboard.lock()` + kiosk on KDE Wayland

`keyboard.lock()` (no arguments) always resolved. Kiosk = `setKiosk(true)` + `setFullScreen(true)` + `setAlwaysOnTop(true, 'screen-saver')`, as in §7.2.

| Setup | Super | Alt+Tab | Ctrl+Alt+T | Ctrl+Esc |
|---|---|---|---|---|
| Native Wayland, kiosk, **no lock** | reaches desktop | reaches desktop | reaches desktop | not recorded |
| Native Wayland, kiosk + lock | **reaches desktop** (blur) | **reaches desktop** (`Tab` never delivered) | **reaches desktop** (`T` never delivered) | **stays in the page** |
| XWayland, windowed + lock | reaches desktop | reaches desktop | reaches desktop | not recorded |
| Native Wayland, kiosk + lock + **KWin rule** | **stays in the page** | **stays in the page** | **stays in the page** | not recorded |
| Native Wayland, kiosk, **no lock** + KWin rule | **stays in the page** | **stays in the page** | **stays in the page** | not recorded |

"Reaches desktop" = the window got `blur` right after the key and the page never saw the second key. "Stays in the page" = every key reached the page and no `blur` followed.

Open point (not decisive): an earlier native-Wayland run (windowed, not kiosk) showed Super, Alt+Tab and Ctrl+Alt+T staying in the page after `keyboard.lock()`. HTML fullscreen had been entered earlier in that session and may still have been active. Hypothesis: Chromium only maps the lock to Wayland shortcut inhibit while the page is in **HTML fullscreen**. Untested. The plan's desktop shell never calls the HTML Fullscreen API (§6.4), so this does not change the decision above.

## (b) KWin "Ignore global shortcuts" rule

- Window class as detected by KWin ("Detect Window Properties"): **`ragnar-keyboard-smasher`**. Whole window class: `electron ragnar-keyboard-smasher`. This comes from `app.setName('ragnar-keyboard-smasher')` plus `app.setDesktopName('ragnar-keyboard-smasher.desktop')`.
- **The Plasma 6.8.3 Window Rules dialog does not offer "Ignore global shortcuts"** in its Add-property list, although `kcm_kwinrules` contains the string and the key. The rule has to be written from the shell.
- Working rule (verified). KWin rewrote `~/.config/kwinrulesrc` to this form:

  ```ini
  [General]
  Order=<uuid>

  [<uuid>]
  Description=Ragnar spike: ignore global shortcuts
  disableglobalshortcuts=true
  disableglobalshortcutsrule=2
  wmclass=ragnar-keyboard-smasher
  wmclassmatch=1
  ```

  - `disableglobalshortcutsrule=2` means "Force". `wmclassmatch=1` means "exact match".
  - The list key is **`Order`** (a comma-separated list of rule ids). A `count` / `rules` pair is not what KWin keeps.
  - Reload with `qdbus6 org.kde.KWin /KWin reconfigure`.
- Side effect to document for users: while the window is focused, Alt+Tab, Meta and KRunner stop working for it. `scripts/kde-lock-rule.fish` (Phase 7) must warn about this and provide `--remove`.

## (c) English `speechSynthesis` voices in Electron on CachyOS

- With `speech-dispatcher` 0.12.1 and `espeak-ng` 1.52.0 installed, Electron still reported **0 voices** (`voices: total=0`). `spd-say` works from the shell.
- Launching Electron with **`--enable-speech-dispatcher`** gave **14,805 voices, 945 of them English** (espeak-ng, with many "+Name" variants per language).
- Consequences for the plan (§6.8; to be handled in Phase 2/4, not changed here):
  - Installing the two packages is not enough. Main must call `app.commandLine.appendSwitch('enable-speech-dispatcher')` before `app.whenReady()`.
  - The English filter needs a rule to pick one sensible voice (prefer `en-US` / the default) and ignore the variants.
  - Actually hearing the letter spoken was not confirmed. The "Speak A" test ran only while there were 0 voices.
  - **Phase 4 update:** `pickEnglishVoice` picks "English (America) espeak-ng" (en-US) of 945. speech-dispatcher fires `start`/`end` for it (`tests/e2e/audio.spec.ts`); audibility still needs a human ear. Voices load ~1 s after boot.

## (d) Holding Esc for 10 s in kiosk on KDE Wayland / X11

| Setup | Holds | Result |
|---|---|---|
| Native Wayland, **kiosk + lock** | 3 × ~10.4 s | `keyup` delivered every time; 244–247 repeat events; ~25 Hz (one every ~40 ms); no gap > 100 ms inside a hold |
| Native Wayland, windowed + lock | 10.4 s, 23.3 s | same pattern (246 / 566 repeats), `keyup` delivered |
| XWayland, windowed + lock | 12.1 s, 27.4 s | same pattern (287 / 671 repeats), `keyup` delivered |
| XWayland, **kiosk** | not run | — |
| Real X11 session | not run | no X11 session installed |

- The first repeat arrives ~600 ms after the initial `keydown` (KDE's repeat delay, 570–631 ms measured). The gate in §6.2 does not measure that, since `lastRepeatAt` is only set once repeats begin, so `ESC_REPEAT_GAP_MS = 1000` is not affected. The ~40 ms repeat interval leaves ample margin.
- Short Esc taps (88–247 ms) gave a `keydown`/`keyup` pair with 0 repeats, as expected.
- Ctrl+Esc, with kiosk and lock on native Wayland, stayed in the page (Esc was delivered with `ctrl=true`).

## Not covered

- Real X11 session (none installed); XWayland in kiosk.
- The HTML-fullscreen hypothesis in (a).
- Audible speech output (c).
- Super+L, Ctrl+Alt+Del and other keys in §13.3. Those belong to the Phase 7 manual matrix.
