# Ragnar the Keyboard Smasher

A full-screen keyboard-smash toy for babies and toddlers. Every key, click or touch makes a colourful
shape, letter, number or themed character, with animation and sound. There is no failure state and no
text for the child to read. A parent sets it up on a friendly start menu (profile picture, **Play**,
**Settings**) and leaves the child to it.

- **Four themes:** Standard, Galaxy, Ocean & Beach, Mountain Farm, each in bright, pastel and night colours.
- **Sound:** every sound is synthesized on the fly (no audio files). Optional spoken letter names and cheers.
- **Music:** a soft generated track for the start menu and one for each theme (nothing is downloaded);
  Settings has a Background music switch and its own volume slider.
- **Locked while playing:** the only way out is to **hold Esc for 10 seconds**. After 5 minutes with no input
  the app returns to the start menu by itself.
- Plain TypeScript, HTML and CSS (no UI framework). Ships as a **Linux desktop app** (Electron: AppImage and
  pacman package) and a **web build**. The desktop app is the real target.

## Install (CachyOS / Arch, KDE Plasma)

```fish
pnpm install
pnpm dist:linux
sudo pacman -U release/ragnar-keyboard-smasher-0.2.0.pacman     # or run release/*.AppImage
```

Then launch **Ragnar the Keyboard Smasher** from the app menu, or run `ragnar-keyboard-smasher`.
Spoken letters and the KWin rule for a full lock are optional extras: see
[docs/linux-setup.md](docs/linux-setup.md). Needs Node 24 and pnpm to build.

## Develop

```fish
pnpm dev:web          # the web build in a browser
pnpm dev:desktop      # the Electron app against the dev server
pnpm lint && pnpm typecheck && pnpm test      # fast, safe to run any time
pnpm test:e2e         # real built app in full screen: takes over your screen for ~1 minute
pnpm test:visual      # screenshots of the menu and Settings (12 theme x scheme combinations)
pnpm test:perf        # frame-time, heap and idle measurements (docs/performance.md)
pnpm test:packaged    # checks the packaged app: Electron fuses, asar-only, boots to the menu
```

The design, every deviation from it, and the final checklist are in
[docs/implementation-plan.md](docs/implementation-plan.md) (§15, §16).

## What this app cannot block

Read this before you hand it to a toddler. "Locked" means the app itself refuses to leave; it cannot
overrule the operating system.

**Desktop app (Electron)**

- Handled by the app: every ordinary key, F1-F12, Tab, Backspace, browser-style shortcuts (there is no
  browser, no menu and no devtools), Alt+F4 and the window manager's close request (refused), mouse back
  and forward, and right-click.
- **Super (Meta), Alt+Tab, Ctrl+Alt+T and similar desktop shortcuts are not stopped by the app alone on
  KDE Wayland.** We measured it: full screen plus `keyboard.lock()` still lets them through
  ([docs/spikes.md](docs/spikes.md)). The fix is an opt-in KWin rule
  (`scripts/kde-lock-rule.fish`, [docs/linux-setup.md](docs/linux-setup.md) section 3) that makes KWin ignore global
  shortcuts while the app window is focused. **Treat the rule as required for a real lock.** It is not
  applied automatically, and the app never changes system settings by itself.
- **Not blockable from user space, at all:** the power button, firmware-handled hardware keys, SysRq if the
  kernel has it enabled, and Ctrl+Alt+F1-F12 virtual-terminal switching on a normal desktop session.
  Volume, brightness and media keys and Print Screen are owned by the desktop; behaviour varies and is
  recorded in the [compatibility matrix](docs/compat-matrix.md).
- The strongest option is a **dedicated kiosk session** (`cage`, no desktop at all, VT switching off;
  [docs/linux-setup.md](docs/linux-setup.md) section 4) with a separate "baby" user. It is written and
  syntax-checked but has not been run on a machine yet.
- Only Linux on Wayland (KDE) has been tried. Real X11 and other desktops are untested.
- A baby who is determined, strong, or holding a _different_ computer (a laptop on the same desk) is out of
  scope. This is a toy lock, not a security boundary.

**Web build: best effort only**

- A browser tab cannot be locked. The page asks for full screen, requests Keyboard Lock where available
  (Chromium) and warns before closing, and that is all it can do.
- **Browsers always win over a page:** the browser leaves full screen when Esc is held (about 2 s in
  Chromium with Keyboard Lock), and Ctrl+W, Ctrl+T, Ctrl+N, Alt+F4, Super and Alt+Tab, and a tab or window
  close can still happen. Firefox has no Keyboard Lock, so more shortcuts get through.
- If the browser forces an exit anyway, the app stays _logically_ locked: the next tap or key returns it to
  full screen, and the parent still needs the 10-second Esc hold to reach the start menu. The start menu tells
  the parent about these limits when run in a browser.
- The web build has had unit tests only, with a mocked Fullscreen and Keyboard Lock API. There is no browser
  end-to-end test yet.

**Voice**

- Spoken letters use the system's speech-dispatcher with **espeak-ng**, a small offline synthesizer. It is
  intelligible but **robotic**, and the Man and Woman choices are just espeak-ng variants tuned to sound as soft
  as the synthesizer allows. It is not a warm human voice. Without `speech-dispatcher` and `espeak-ng`
  installed, the app plays tones only and the switch in Settings is disabled.
- English only. The available espeak-ng variants differ between machines.

**Other limits**

- A hard crash, or the process being killed, can lose a settings change made in the last second or so; a
  normal quit saves.
- Measured on one machine (Ryzen 7 5800H, 1080p). There is no number yet for a low-end iGPU.
  See [docs/performance.md](docs/performance.md).

## Licence

[MIT](LICENSE). The bundled font (Fredoka) is SIL OFL 1.1; the themed characters are
from Noto Emoji (Apache 2.0); the other art and all sound are original to this repository
([docs/assets.md](docs/assets.md)).
