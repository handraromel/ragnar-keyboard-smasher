# Manual compatibility matrix (plan §13.3)

**Status: NOT RUN (still, at the end of Phase 8; the Phase 7 manual results had not been reported when this was written).** This is a checklist for a human at the keyboard: the assistant cannot press Super,
Ctrl+Alt+Del or the power button, and every row can take over the screen. Fill in the table, then tick the §15
"strong requirement" box.

Setup: `pnpm dist:linux && sudo pacman -U release/ragnar-keyboard-smasher-0.1.0.pacman`, launch from the
app menu, press **Play**. For each key, press it **while playing** and record what happened.

- ✅ stays in the app, still full screen, nothing visible happened except a shape
- ⚠️ partly (describe)
- ❌ left the app / a desktop element appeared (describe)

Run each column: **A** KDE Plasma Wayland (default), no KWin rule · **B** KDE Wayland + KWin rule
(`scripts/kde-lock-rule.fish`) · **C** KDE X11 (not installed on the dev machine; skip if so) ·
**D** Hyprland or another tiling WM, if used · **E** `cage` kiosk session (`docs/linux-setup.md` §4).

| Input while Locked | A | B | C | D | E | Expected with the rule |
|---|---|---|---|---|---|---|
| Super (Meta) | | | | | | ✅ |
| Alt+Tab | | | | | | ✅ |
| Alt+F4 | | | | | | ✅ (the app refuses close, even without the rule) |
| Meta+L (lock screen) | | | | | | ✅ |
| Ctrl+Alt+T | | | | | | ✅ |
| Ctrl+Esc (task manager) | | | | | | ✅ |
| Ctrl+Alt+Del (KDE logout dialog) | | | | | | ✅ |
| Print Screen | | | | | | ⚠️ compositor-owned; record it |
| Meta+D (show desktop) | | | | | | ✅ |
| Volume / media / brightness keys | | | | | | ⚠️ hardware keys; record it |
| Ctrl+Alt+F2 (VT switch) | | | | | | ❌ except in E (cage without `-s`) |
| Power button short press | | | | | | ❌ not blockable from user space |
| 2-minute "mash everything with both palms" | | | | | | ✅ no exit, no crash, 60 fps feel |
| Hold Esc 10 s | | | | | | ✅ leaves play, shows the start menu |
| No input for 5 min | | | | | | ✅ returns to the start menu |

Also record: window class seen by KWin "Detect Window Properties" (expect `ragnar-keyboard-smasher`), whether
the pacman entry appears in the app menu with the Ragnar icon, whether `ragnar-keyboard-smasher` works in a
terminal, and whether the AppImage starts.

| Date | Tester | Machine / session | Notes |
|---|---|---|---|
| | | | |
