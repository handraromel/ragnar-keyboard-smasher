# Linux setup (CachyOS / Arch, KDE Plasma)

Everything here is opt-in: the app never changes system settings by itself (plan §0, §11).

## 1. Build and install

```fish
set -x PATH $HOME/.local/share/nvm/v24.23.0/bin $PATH   # Node 24 + pnpm
pnpm install
pnpm dist:linux            # release/ragnar-keyboard-smasher-<version>.{AppImage,pacman} + release/linux-unpacked
```

Icons: edit `build/icons/ragnar-keyboard-smasher.svg`, then `scripts/make-icons.sh` regenerates the PNGs.

Install the package (adds the app-menu entry and the `ragnar-keyboard-smasher` command):

```fish
sudo pacman -U release/ragnar-keyboard-smasher-0.1.0.pacman
ragnar-keyboard-smasher
```

Or run the AppImage without installing:

```fish
chmod +x release/ragnar-keyboard-smasher-*.AppImage
./release/ragnar-keyboard-smasher-*.AppImage
```

For an app-menu entry from the AppImage, copy `packaging/linux/ragnar-keyboard-smasher.desktop` to
`~/.local/share/applications/` and fix `Exec` and `Icon`.

Remove: `sudo pacman -R ragnar-keyboard-smasher`. User data (settings, profile picture, logs) lives in
`~/.config/ragnar-keyboard-smasher/` and is not removed.

What the package contains: Electron is bundled (installs to `/opt/Ragnar the Keyboard Smasher/`), so the
dependencies are only the libraries the bundled binary links against (`gtk3 nss alsa-lib libxss libxtst
libnotify xdg-utils at-spi2-core`). `.PKGINFO` and the icons come from `electron-builder.yml` and `build/icons/`.

### Hardening applied at package time

Electron fuses (plan §7.5), flipped by electron-builder (`electronFuses` in `electron-builder.yml`):
`RunAsNode` off, `EnableNodeCliInspectArguments` off, `EnableNodeOptionsEnvironmentVariable` off,
`OnlyLoadAppFromAsar` on, `GrantFileProtocolExtraPrivileges` off, `EnableEmbeddedAsarIntegrityValidation` on
(Electron enforces that one on macOS and Windows only; on Linux it is a no-op). Verify any build:

```fish
pnpm exec electron-fuses read --app release/linux-unpacked/ragnar-keyboard-smasher
pnpm test:packaged         # fuses + asar-only + the packaged app boots to the menu (normal window, ~1 s)
```

A fuse-hardened binary cannot be driven by Playwright's Electron mode (that needs `--inspect`), which is why
`test:packaged` attaches over CDP instead. Debug the unpackaged app with `pnpm dev:desktop`.

## 2. Spoken letters (optional)

Letter names and cheers use speech-dispatcher + espeak-ng. Without them the "Say letter names" switch and
the Voice choice are disabled with a note, and the app plays tones only.

```fish
sudo pacman -S --needed speech-dispatcher espeak-ng
```

The app starts Electron with `--enable-speech-dispatcher` (without it Electron reports 0 voices, spike (c)).
Voice choice (Settings → Sound → Voice): **Man** uses the lightest espeak men (`+john`, `+ed`, …), **Woman**
a soft female variant (`+steph`, `+f5`, …), slower and a little higher. Tune them in `VOICE_PROFILES`
(`src/core/config.ts`). They are espeak-ng voices, so they sound synthetic; how gentle they are is an ear check.

## 3. KWin rule: stop KDE shortcuts while the app is focused (required for full lock)

Phase 0 showed that on native Wayland, kiosk mode and `keyboard.lock()` do **not** stop Super, Alt+Tab or
Ctrl+Alt+T from reaching the desktop; the KWin rule does (`docs/spikes.md`). So for a real lock, add it:

```fish
scripts/kde-lock-rule.fish --dry-run    # shows what it would do, writes nothing
scripts/kde-lock-rule.fish              # asks, then adds the rule and reloads KWin
scripts/kde-lock-rule.fish --status
scripts/kde-lock-rule.fish --remove     # undo
```

It writes one group (fixed id `7e3d5a10-52c4-4b8e-9a61-5a9a0c0de001`) to `~/.config/kwinrulesrc` with
`wmclass=ragnar-keyboard-smasher`, `disableglobalshortcuts=true`, `disableglobalshortcutsrule=2` (Force), and appends
the id to `[General] Order`. Other rules are left alone, and re-running does not duplicate it. Plasma 6.8's
Window Rules dialog does not offer this property, which is why a script writes it.

Side effect: while the app window is focused, Alt+Tab, Meta and KRunner do nothing *for that window*. The
window class comes from `app.setName` / `desktopName` and `StartupWMClass`; check it with KWin's "Detect
Window Properties" if you rename the app.

## 4. Dedicated kiosk session (strongest, optional)

A separate login session that runs only the app inside [`cage`](https://github.com/cage-kiosk/cage), a
one-window Wayland compositor with no desktop shortcuts. Use it with a dedicated "baby" user.

```fish
sudo pacman -S --needed cage
sudo install -Dm755 scripts/kiosk-session/ragnar-kiosk-session /usr/local/bin/ragnar-kiosk-session
sudo install -Dm644 scripts/kiosk-session/ragnar-kiosk.desktop /usr/share/wayland-sessions/ragnar-kiosk.desktop
```

Pick "Ragnar Kiosk" at the SDDM login screen. cage is started without `-s`, so it also ignores
Ctrl+Alt+F1…F12 VT switching. Ending the app (Esc held for 10 s, then **Quit**) ends the session.

**Not tested by the assistant:** `cage` is not installed on the development machine. The scripts are syntax-checked
only; run the manual matrix (`docs/compat-matrix.md`, "kiosk session" column) before relying on it.

### What no software setting here can block

The power button, SysRq (if enabled), and hardware keys handled by firmware. VT switching is only blocked
inside the cage session (or by system-wide logind/kernel configuration, which is not automated because it
affects the whole machine). Say so honestly in the README (Phase 8).

## 5. Wayland / X11

Electron picks Wayland automatically. Force it with `--ozone-platform=wayland` (the kiosk session does).
There is no native X11 session on the development machine; XWayland is covered by the Phase 0 spike only.
