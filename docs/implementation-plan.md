# Ragnar the Keyboard Smasher — Web + Desktop Implementation Plan

> **Ragnar the Keyboard Smasher** is a full-screen "keyboard smash" toy for babies and toddlers. Every key, click, or touch makes a colorful shape, letter, number, or themed character appear, with animation and sound. A friendly **start menu** shows the child's profile picture, a big **Play** button, and a **Settings** button. Settings hold only what a parent needs: the profile picture, the game theme (**Standard, Galaxy, Ocean & Beach, Mountain Farm**), the color scheme, and sound. The app is built with plain **TypeScript + HTML + CSS** (no UI framework). It ships as a **web app** and as a **Linux desktop app (CachyOS / Arch)**. While locked, the app only leaves full screen when **Esc is held down for 10 seconds**. After a long period with no input, it also goes back to the start menu by itself.

References studied: tinyfingers.net, babysmash.com, toddlerkeyboardgames.com, toddlersmash.com. All share the same core loop: an input makes a visual and a sound, there is no failure state, no text to read, and the toy is hard to escape by accident.

---

## 0. Read this first — what can and cannot be guaranteed

The hard requirement is: *"only exit full screen when Esc is held for 10 seconds; no other key, combination, or mouse action may close the app or exit full screen."* How far that can be guaranteed depends on **which layer owns the key**:

| Layer | Examples | Web (browser tab) | Desktop app (Electron) | Desktop + KWin rule / kiosk session |
|---|---|---|---|---|
| Page keys | letters, Space, Tab, Backspace, F1–F12, arrows | ✅ blocked | ✅ blocked | ✅ |
| Browser shortcuts | Ctrl+W/T/N/R/L, F5, F11, Ctrl+±, Alt+←, mouse back/forward | ⚠️ Chromium + Keyboard Lock only; Firefox ❌ | ✅ (no browser chrome, no menu) | ✅ |
| Fullscreen exit via Esc | Esc | ❌ the browser always wins (Chromium + Keyboard Lock: *hold* Esc ~2 s) | ✅ the window is OS-fullscreen, so Esc is just a key | ✅ |
| Window close | Alt+F4, title-bar ×, `xdotool`, taskbar "Close" | ❌ (only a `beforeunload` prompt) | ✅ `close` is intercepted and refused | ✅ |
| Desktop / compositor shortcuts | Super/Meta, Alt+Tab, Meta+L, Ctrl+Alt+T, Ctrl+Esc, Ctrl+Alt+Del (KDE logout) | ❌ | ⚠️ Partial (spike in Phase 0: `navigator.keyboard.lock()` → Wayland *keyboard-shortcuts-inhibit*) | ✅ KWin rule "Ignore global shortcuts", or a dedicated `cage` kiosk session |
| Kernel / hardware | Ctrl+Alt+F1…F12 (VT switch), SysRq, power button | ❌ | ❌ | ⚠️ Blocked only by a dedicated session or system config (documented, opt-in) |

**Decisions:**

1. **The desktop app is the primary target.** It is the only way to *guarantee* the 10-second Esc hold rule for full-screen exit and window close.
2. **The web build is best-effort.** It uses every browser API available (Fullscreen + Keyboard Lock + `beforeunload`). If the browser forces an exit anyway, the app **stays logically locked** and goes back to full screen on the baby's next tap or key (a user gesture). The parent still needs the 10-second Esc hold to get back to the start menu. (In Chromium with Keyboard Lock, holding Esc for about 2 s makes the *browser* leave full screen. The app ignores that and keeps counting toward 10 s.)
3. **Compositor hardening for CachyOS/KDE is shipped as an opt-in script** (Phase 7). The app does not change system settings silently.

---

## 1. Goals and non-goals

### Goals
- Instant feedback (< 1 frame of latency to the visual, < 30 ms to the audio) for any key, mouse button, wheel, or touch.
- Smooth 60 fps (and 120/144 Hz-aware) on a low-end laptop iGPU, with a bounded number of entities and memory use.
- Escape-proof while locked; the exit path is **holding Esc for 10 seconds**, plus the inactivity timeout back to the start menu (§3.2).
- A friendly **start menu** (profile picture, title "Ragnar the Keyboard Smasher", Play, Settings) and a **settings screen** limited to what a parent actually needs, saved locally.
- Four **game themes** (Standard, Galaxy, Ocean & Beach, Mountain Farm) and three **color schemes** (Bright, Pastel, Night), each with its own scene, characters, animation, and sound.
- Purposeful, appealing **animation** everywhere it helps: it rewards every input, guides the parent through the menus, and never hurts frame rate or accessibility (§3.7).
- One codebase: `web` build and `desktop` build (AppImage + pacman package for CachyOS).
- No network access at runtime, no analytics, no remote content.

### Non-goals (v1)
- Accounts, cloud sync, ads, in-app purchases.
- Recorded human-voice packs (letter names use Speech Synthesis; see §6.8).
- Languages other than English (the app is **English only**).
- Multiple child profiles (v1 has one profile: one picture, one set of settings).
- Windows/macOS packages (the architecture allows them later; Linux only now).

---

## 2. Tech stack

| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) | Required; strict mode catches null and race bugs early |
| UI | Native DOM + CSS for parent screens; **one `<canvas>` 2D** for play | No framework, no per-shape DOM nodes, no re-render overhead |
| Bundler (renderer) | **Vite** (vanilla-ts) | Fast dev server; production build is plain ESM, minified, hashed |
| Bundler (desktop main/preload) | **esbuild** (already used inside Vite) | One tool family; bundles main and preload to single CJS files |
| Desktop shell | **Electron** (pin an exact current stable version) | Chromium gives consistent Keyboard Lock and Wayland shortcut inhibit; full control over `close`, kiosk, and input before the page sees it |
| Packaging | **electron-builder** → `AppImage`, `pacman`, `dir` | `pacman` target installs natively on CachyOS |
| Audio | Web Audio API: short per-theme sound files (Ogg Opus) decoded to `AudioBuffer`s + synthesized tones; `speechSynthesis` (English letter names) | Buffers play with no decoding delay; synthesized tones are the fallback |
| Unit tests | **Vitest** (jsdom only where DOM is needed) | Fast, TS-native |
| E2E tests | **Playwright** (`_electron` + Chromium web) | Drives the real desktop app and checks lock behavior |
| Lint/format | ESLint (typescript-eslint, `no-floating-promises`, `no-misused-promises`) + Prettier | The promise rules prevent unawaited async state changes |
| Package manager | pnpm | Fast; strict dependency resolution |

**Why Electron instead of Tauri:** Tauri is smaller, but on Linux it uses WebKitGTK, which has no Keyboard Lock API and less consistent fullscreen and key handling. The escape-proof requirement matters more here than binary size. The `Shell` abstraction (§6.4) keeps a Tauri port possible later without touching game code.

---

## 3. Feature spec

### 3.1 Play (Locked state)
What appears depends on the selected **game theme** (§3.5) and **color scheme** (§3.6). The input rules are the same in every theme:
- **Letter/digit keys** → that character drawn large in a color from the active scheme, styled by the theme (for example, glowing in Galaxy or bubble-outlined in Ocean), with a pop-in animation. Optionally the letter is spoken ("A!").
- **Other keys** (Space, Enter, arrows, F-keys, modifiers, anything) → a random **theme character** (a shape in Standard, a planet in Galaxy, a fish in Ocean, a cow in Farm, and so on) plus a theme sound.
- **Mouse down / touch** → a theme character at the pointer position.
- **Mouse move / drag** → a theme particle trail (sparkles, stardust, bubbles, petals), throttled to 1 spawn per frame.
- **Wheel** → a theme "world" effect: color ripple, warp pulse, wave swell, or wind gust (the default scroll/zoom is blocked).
- Every character has a short **life cycle animation**: enter → idle behavior → exit (§3.7.3). The full cycle lasts about 2.5 s. There is a **hard cap** on live entities (default 80). The oldest entity is recycled first, and it plays a fast exit instead of vanishing.
- The theme's animated **scene backdrop** sits behind everything (§3.5). Static layers are pre-rendered once per resize; only a few cheap moving parts are drawn per frame.
- A large custom cursor matches the theme (a star, a little rocket, a fish, a sunflower). The system cursor is hidden.

### 3.2 Exit gate (hold Esc for 10 seconds)
- Play ends only when **Esc is held down continuously for `ESC_HOLD_MS = 10_000`** (10 s). Esc is identified by `event.code === 'Escape'`, so it does not depend on the keyboard layout.
- The hold **starts** on a non-repeat Esc `keydown` and is **cancelled** by:
  - Esc `keyup` before 10 s;
  - **any other key, click, touch, or wheel** during the hold (a baby leaning on the keyboard presses many keys at once, so this makes an accidental exit very unlikely, while a parent just holds one key);
  - the window losing focus or the page becoming hidden (a `keyup` could be lost then);
  - **stuck-key protection:** if OS key-repeat events were arriving during this hold and then stop for `ESC_REPEAT_GAP_MS = 1000` without a `keyup`, the key was probably released unseen, so the hold is cancelled. If the OS sends no repeats at all, the hold relies on `keyup` and the cancel rules above.
- **Progress indicator:** after `ESC_INDICATOR_AFTER_MS = 2000` of holding, a ring appears in a corner and fills smoothly up to 10 s, with a small "Keep holding Esc" label. It is low-contrast, so it does not distract the baby. Releasing early drains the ring and hides it (§3.7.3).
- At 10 s the app moves back to **Menu**: it leaves full screen/kiosk and shows the start menu (§3.3) with the "welcome back" animation.
- `ESC_HOLD_MS` is a `const` in `config.ts`. It is **not** a user setting, so it cannot be changed by accident.

**Inactivity return:**
- If there is **no input at all for `INACTIVITY_RETURN_MS = 5 min`** during play, the app goes back to the start menu by itself (same path as the Esc hold). This saves the screen and battery when the baby has wandered off.
- This does not weaken the lock: it only happens when *nobody* is touching anything, so it cannot be triggered by mashing. Its cost is that the start menu's **Quit** button can then be reached by touch; this is accepted because Quit is small and in the footer, away from the big Play button (§3.3). If that becomes a problem, the timeout can be raised or disabled in `config.ts`.
- It is implemented with one timer: each input only stores `lastInputAt` (no timer reset per key). A single timeout wakes at the earliest deadline, checks `now - lastInputAt`, and re-arms if needed.

### 3.3 Start menu

The start menu is the home of the app. It is the first screen at launch, and the app returns to it after the 10-second Esc hold or the inactivity timeout. One screen does both jobs, so there is no separate "unlocked" screen.

**Layout (one centered column; works in landscape, portrait, and short laptop screens):**

```
┌──────────────────────────────────────────────────────────────────────┐
│  ✦      ·        (live theme scene: slow ambient motion)     ·    ✦  │
│                                                                      │
│                          ╭─ rotating ring ─╮                         │
│                          │   ╭─────────╮   │                         │
│                          │   │ PROFILE │   │  ← round photo, bobs    │
│                          │   │ PICTURE │   │    gently               │
│                          │   ╰─────────╯ ◉ │  ← camera badge:        │
│                          ╰─────────────────╯    "change photo"       │
│                                                                      │
│                        R a g n a r               ← big, multicolor   │
│                    ╭────────────────────────╮                        │
│                    │  the Keyboard Smasher  │   ← subtitle on plate  │
│                    ╰────────────────────────╯                        │
│                                                                      │
│                    ╭────────────────────────╮                        │
│                    │      ▶   PLAY          │   ← primary, huge      │
│                    ╰────────────────────────╯                        │
│                       ╭──────────────────╮                           │
│                       │  ⚙  Settings     │      ← secondary         │
│                       ╰──────────────────╯                           │
│                                                                      │
│  ⌨ Hold Esc for 10 seconds to leave play mode           [ Quit ⏻ ]   │
└──────────────────────────────────────────────────────────────────────┘
          footer left: hint                footer right: desktop: Quit;
                                           web shows "Desktop app
                                           recommended" chip instead
```

**Visual design:**
- **Background:** the selected theme's own scene, drawn by the game canvas in "ambient" mode: a few slow drifting characters, no input reaction. The menu itself shows what the baby will see.
- **Profile picture:** a circle sized `clamp(140px, 24vmin, 240px)` with an 8 px white ring and a soft drop shadow. Around it is a **rotating rainbow halo** (a `conic-gradient` ring in the scheme's 5 colors, turning once every 12 s). A 48 px **camera badge** sits at the bottom right and opens the profile-picture picker directly (§3.4). Default picture: an original illustrated toddler in a little horned helmet (a nod to "Ragnar"), shipped as SVG.
- **Title:** **"Ragnar"** in a rounded display font (Fredoka, OFL, bundled as a local `woff2`; fallback `ui-rounded, system-ui`), weight 700, `clamp(56px, 12vmin, 132px)`. Each letter is a different scheme color with a small alternating tilt (−4°, +3°, −2°, …), a thick white outline (`paint-order: stroke fill`), and a soft shadow. This looks like the letters the baby will smash in the game. **"the Keyboard Smasher"** sits under it at `clamp(20px, 4vmin, 40px)`, weight 600, on a rounded white plate, so it is readable on any scene.
- **Play button:** pill shape, at least 96 px tall and `min(80vw, 420px)` wide, in the scheme's accent color with white text and a play icon. It has a darker 8 px bottom edge (`box-shadow: 0 8px 0 <accent-dark>`) for a "squishy toy" look; pressing it moves it down 6 px. It shows "Loading theme…" and is disabled until the theme pack is ready (§6.11), which is normally instant.
- **Settings button:** smaller white pill with accent text and a gear icon (inline SVG, no icon font).
- **Footer:** a small hint "Hold Esc for 10 seconds to leave play mode" with a key icon. On desktop, the right side has a normal **Quit** button: small, white, with a power icon, a single click quits. It is kept small and away from Play so it is not a target. On web, the right side has a chip "For a fully locked experience, use the desktop app" (from `shell.guarantees`).
- **Legibility on every theme:** text is never placed directly on the busy scene. It is on a plate or has an outline, and must pass WCAG AA contrast in all 12 theme × scheme combinations (checked by a unit test on the token table, §13.1).
- **Accessibility:** real `<button>` elements, a visible 4 px focus ring, focus starts on Play, `aria-label` on icon-only controls, and touch targets of at least 48 px.

### 3.4 Settings screen (only what a parent needs)

Opening Settings slides a full-height sheet up over the menu (§3.7.2). Changes apply **immediately** and are saved automatically (no Save button). The menu scene behind the sheet updates live, so the parent sees the result at once. **Back** (or Esc, since the app is not locked here) returns to the menu.

```
┌──────────────────────────────────────────────────────────────────────┐
│  ←  Settings                                                         │
├───────────────────────────────────┬──────────────────────────────────┤
│  PROFILE PICTURE                  │  GAME THEME                      │
│  ╭──────╮  [ Choose photo… ]      │  ┌──────────┐  ┌──────────┐      │
│  │photo │  [ Use default    ]     │  │ Standard │  │  Galaxy  │      │
│  ╰──────╯                         │  │ ● ▲ ★  ✓ │  │ planets  │      │
│                                   │  └──────────┘  └──────────┘      │
│  SOUND                            │  ┌──────────┐  ┌──────────┐      │
│  Game sound              [ ◯━ ]
  Vol ━━━━━━━━●━━━━  [ Mute ]      │  │ Ocean &  │  │ Mountain │      │
│  Say letter names        [ ◯━ ]   │  │ Beach    │  │ Farm     │      │
│                                   │  └──────────┘  └──────────┘      │
│                                   │  COLORS                          │
│                                   │ (Bright ●●●●●) (Pastel ●●●●●)   │
│                                   │  ( Night  ●●●●● )                │
├───────────────────────────────────┴──────────────────────────────────┤
│                                              Reset all settings      │
└──────────────────────────────────────────────────────────────────────┘
   two columns at ≥ 900 px wide; one column (Theme, Colors, Profile, Sound) below
```

| Setting | Control | Notes |
|---|---|---|
| **Profile picture** | "Choose photo…" (file picker) + "Use default" | Opens the **cropper**: a circular mask, drag to move, slider / wheel / pinch to zoom, "Save" / "Cancel". Accepts PNG, JPEG, WebP up to 15 MB. The image is re-encoded to a 512×512 WebP, which also **removes EXIF data (GPS, camera info)**. It is stored in IndexedDB, not `localStorage` (§6.9). |
| **Game theme** | 2×2 grid of picture cards (radio group) | Standard · Galaxy · Ocean & Beach · Mountain Farm. Each card is a small **live thumbnail** of that theme's scene and 3 characters in the current color scheme, rendered once when Settings opens and again when the scheme changes. The selected card has a thick accent border, a check badge, and a small bounce. |
| **Colors** (color scheme) | 3 chips (radio group), each with 5 swatch dots | **Bright** (bold primaries), **Pastel** (soft, lower saturation), **Night** (dark scene, glowing colors; calmer before bedtime). The scheme sets the colors of characters, letters, the scene, and the menu accent. |
| **Game sound on/off** | Toggle (`soundOn`), first row of the Sound group | Off = no effects, no ambient, no speech (the engine is muted and the bridge ignores events). Independent of the volume, which is kept. *(Added on request in Phase 4; built in Phase 5.)* |
| **Sound volume** | Slider + Mute toggle | Mute remembers the last volume. A short theme sound plays when the slider is released, so the parent hears the level. |
| **Say letter names** | Toggle | Disabled with the note "Letter voices need the speech-dispatcher package" when no voices exist (§6.8). |
| **Voice** (Man / Woman) | 2 chips (radio group) under "Say letter names" | Who says the letters and cheers. Man = the lightest espeak men; Woman = a soft female variant, slower and a little higher (§16 Phase 7 session). Changing it says a short sample ("Peek-a-boo!") if sound is on. Disabled with the same note when no voices exist. |
| **Reset all settings** | Text button, tap twice within 3 s | Restores defaults, including the default picture. |

**Deliberately left out** (to keep Settings small): the Esc hold time (fixed at 10 s for safety, §3.2), a reduced-motion toggle (the app follows the OS `prefers-reduced-motion` setting, §3.7.5), entity caps and speeds (tuned constants, not preferences), and language (the app is **English only**).

### 3.5 Game themes

A theme is a **data pack** (§6.11): scene layers, a set of characters, a letter style, a trail, a wheel effect, a sound profile, a cursor, and ambient behavior for the menu. The game engine, pool, and input rules are the same for every theme, so a theme never adds new code paths to the locked game.

| | **Standard** | **Galaxy** | **Ocean & Beach** | **Mountain Farm** |
|---|---|---|---|---|
| **Scene** | Soft solid color that slowly cycles through the scheme | Deep space gradient, a pre-rendered star field with ~30 twinkling stars, a faint slow-moving nebula | Sky, sea with 2–3 layered moving waves, sand strip with shells, a slowly bobbing sailboat on the horizon | Sky with drifting clouds, a sun with slowly turning rays, 3 hill/mountain layers, a fence and grass that sways |
| **Characters** (non-letter keys, clicks) | Circle, star, heart, triangle, square, hexagon, cloud | Planet, ringed planet, star, moon, rocket, comet, little friendly alien | Fish, crab, starfish, shell, jellyfish, whale, beach ball, turtle | Cow, sheep, chicken, pig, tractor, sunflower, apple, duck |
| **Idle behavior** (§3.7.3) | Gentle spin and breathe | Planets orbit-wobble, rockets fly up with a flame flicker, comets streak | Fish swim sideways with a tail wiggle, crabs scuttle, jellyfish pulse up, bubbles rise | Animals hop and squash, the chicken pecks, the tractor rolls with turning wheels, flowers sway |
| **Letters** | Bold fill + white outline | Glow halo (a pre-rendered glow sprite, no per-frame `shadowBlur`) | Bubble outline with a shine highlight | Wooden-sign style with a dark outline |
| **Trail** | Confetti sparkles | Stardust | Rising bubbles | Petals and leaves |
| **Wheel effect** | Color ripple | Warp pulse (stars stretch briefly) | Wave swell | Wind gust (grass and flowers lean) |
| **Character sounds** (one per character, §6.8) | Pops, boings, squeaks, a slide whistle | Whoosh, sparkle chime, rocket rumble, comet "zing", friendly alien "beep-boop" | Splash, bubbles, crab click, whale song snippet, seagull, beach-ball bounce | Moo, baa, cluck, oink, quack, tractor "putt-putt", apple "crunch", bird chirp |
| **Ambient bed** (quiet loop) | None (clean) | Soft space hum | Gentle waves | Birds and breeze (crickets in Night) |
| **Tones** (letters + fallback) | Pentatonic sine/triangle | Bell-like FM with a soft echo | Marimba with a pitch "bloop" | Xylophone / wood block |
| **Ragnar peek-a-boo frame** (§3.7.3) | Rainbow ring | Astronaut helmet visor | Big shiny bubble | Sunflower petals |
| **Cursor** | Big star | Little rocket | Fish | Sunflower |

**Night versions:** every scene has a Night variant built from the same layers with different color tokens: moonlit ocean, starry farm with lit windows, and a deeper galaxy. No extra art is needed.

**Art direction:** all art is **original**, flat vector illustration with thick rounded outlines, simple shapes, and friendly faces (big eyes, small smiles) on creatures. It is authored as SVG in the repo. No third-party asset packs are used unless the license is verified (CC0) and recorded in `docs/assets.md`. Characters are drawn in neutral tones with marked "tint" regions, so one SVG serves all three color schemes.

### 3.6 Color schemes

A scheme is a token table: `characters[5]`, `accent`, `accentDark`, `surface`, `onSurface`, plus per-theme scene tokens (`sky`, `sea`, `hill1..3`, `space`, …). CSS reads the UI tokens as custom properties (`:root[data-scheme="night"]`). The canvas reads the same table from TypeScript (`palette.ts`), so there is one source of truth (no duplicated colors in CSS and TS; CSS variables are generated from the TS table at build time by a tiny Vite plugin).

### 3.7 Motion and animation

Animation has three jobs here: **reward** every baby input, **guide** the parent through the menus, and make the app feel **alive** without being noisy. Every animation has one of these jobs, or it is cut.

#### 3.7.1 Motion system (shared rules)
- **Tokens** in `config.ts` (TS) and as CSS variables: durations `fast 120 ms`, `base 220 ms`, `slow 400 ms`, `scene 12–40 s loops`; easings `out` (`cubic-bezier(.2,.8,.2,1)`), `spring` (an overshoot curve for pops, `cubic-bezier(.34,1.56,.64,1)`), `inOut` for scene loops.
- **CSS animates only `transform` and `opacity`** (compositor-only). No layout properties, no `filter: blur`, no `backdrop-filter`.
- **Canvas animation is computed from time**, not stepped by timers: each entity stores `bornAt` and parameters, and its pose is a pure function `pose(t)`. This means no per-frame allocation, no drift, and no timers.
- **Easing functions** are plain functions in `game/easing.ts` (shared by canvas tweens); CSS uses the matching `cubic-bezier` tokens.

#### 3.7.2 Menus and transitions
| Where | Animation | Job |
|---|---|---|
| App launch → menu | Profile picture pops in (scale 0.6 → 1, spring), "Ragnar" letters drop in one by one (40 ms stagger, slight bounce), subtitle fades up, buttons slide up 16 px. Total ≤ 700 ms. | Welcome; draws the eye to the photo, then to Play |
| Menu idle | Photo bobs (±4 px, 4 s loop), halo ring turns (12 s), a few ambient theme characters drift across the scene | Alive, calm |
| Button hover / focus | Lifts 2 px, shadow grows (`fast`) | Shows what is clickable |
| Button press | Moves down 6 px onto its bottom edge, then springs back | Tactile "toy" feedback |
| **Play pressed → game** | The photo zooms toward the center and fades while the menu fades out; the scene "wakes up" (ambient characters speed up and scatter). ≤ 450 ms, and it runs **in parallel** with `enterLock()`, never before it, so the fullscreen request keeps the user gesture. | A clear "the game has started" moment |
| Settings open / close | Sheet slides up from the bottom (`slow`, `out`); the menu behind dims to 60 %. Close reverses it. | Shows that Settings is a layer on top of the menu |
| Theme card selected | Card bounces (scale 0.96 → 1.04 → 1), the check badge pops in; the menu scene behind cross-fades to the new theme (300 ms) | Confirms the choice and shows the result |
| Color chip selected | Chip pulses; UI accents and scene colors cross-fade (CSS `transition` on custom-property-driven colors; canvas tokens lerp over 300 ms) | Confirms the choice |
| Profile photo saved | The new photo replaces the old one with a circular wipe reveal, and the halo ring does one fast spin | Confirms the save |
| Esc hold or inactivity → menu ("welcome back") | The game scene freezes and dims, the menu content pops back in with the launch animation, shortened to ≤ 400 ms | Tells the parent the lock is released |
| Toasts | Slide in from the top with a small bounce; auto-dismiss with a fade | Noticeable but not alarming |

#### 3.7.3 In-game (the baby's reward)
Every spawned character runs a 3-phase life cycle, each phase a pure function of time:
1. **Enter (≈180 ms):** squash-and-stretch pop (scale 0 → 1.15 → 1 with a slight squash), plus a small **burst** of 6–10 particles in the scheme colors and a soft expanding ring at the spawn point.
2. **Idle (≈1.8 s):** the theme behavior from §3.5 (swim, hop, orbit, sway, spin), plus a gentle drift away from the spawn point so new spawns don't cover old ones completely.
3. **Exit (≈500 ms):** the theme's exit: Standard shrinks and fades; Galaxy twinkles out into stardust; Ocean pops into bubbles; Farm hops off-screen or shrinks with a little puff. A recycled entity (pool full) jumps straight to a 150 ms fast exit.

More game animation:
- **Letters** pop in larger (they are the learning moment), wobble once, then hold still longer (≈2.2 s idle) so the child can see the shape; when the voice speaks, the letter does a small "talking" scale pulse in time.
- **Combos:** fast mashing (≥ 6 inputs within 1 s) triggers a short theme celebration: a confetti/stardust/bubble/petal shower from the top for 1 s. It is rate-limited to once every 5 s and uses the same particle pool (no extra entities beyond the cap).
- **Scene reactions:** the wheel effect from §3.5, and on each spawn the scene responds slightly (water ripples in Ocean, grass bends near the spawn in Farm, nearby stars brighten in Galaxy).
- **Cursor:** follows the pointer with light smoothing and squishes on click.
- **Esc-hold ring (§3.2):** after 2 s of holding, a ring fades in and fills smoothly toward 10 s; releasing early drains it back and fades it out. Under reduced motion it still fills (it is information, not decoration) but without the fade-in scale.
- **Ragnar peek-a-boo:** Ragnar's profile picture sometimes peeks into the game. It triggers on a combo, or at random after 15–40 inputs, and at most once every `PEEKABOO_COOLDOWN_MS = 20 s`. The photo, in the theme's frame (see §3.5), slides in from a random screen edge, wobbles with a happy "ta-da" sound for about 1.5 s, then ducks back out. It is drawn from the same `ImageBitmap` the menu uses (decoded once when Play starts), it uses one reserved entity slot, so it never exceeds the cap, and if the default avatar is in use it still appears (with the default picture). Under reduced motion it fades in and out in place.
- **Lock lost on web (§9):** a soft pulsing "tap anywhere" glow over the scene, not text-heavy.

#### 3.7.4 Performance rules for animation
- Particles and characters share the **preallocated pools** (`MAX_ENTITIES`, `MAX_PARTICLES = 300`). The oldest is recycled; nothing is allocated per frame.
- Scene layers are **pre-rendered** to offscreen canvases on resize. Per frame: 1 `drawImage` per static layer + a few animated paths (waves, twinkles, swaying grass as one path).
- **Ambient idle:** with no input for `AMBIENT_IDLE_MS = 8000` and no live entities, the menu scene drops to 30 fps, and the in-game scene freezes and the loop sleeps (idle CPU ≈ 0 %). The next input wakes it in the same frame.
- Animations pause when the page is hidden.

#### 3.7.5 Reduced motion
When the OS reports `prefers-reduced-motion: reduce`: no bounces, squash, drifting, scene motion, combos, or camera-style transitions. Characters **fade in, stay, and fade out** at their spawn point; menus cross-fade instead of sliding; the halo and photo stay still. Visual feedback for every input is kept, because it is the point of the toy.

### 3.8 Error feedback
- **Error banner/toast:** shows non-fatal errors in plain language (§9).

---

## 4. Architecture overview

```
               ┌──────────────────────────── Renderer (TS) ─────────────────────────────┐
DOM events ──► │ InputRouter ──► EscHoldGate ──(10 s)─► AppController (state machine)   │
(key/pointer/  │      │                                  │        ▲                     │
 wheel/touch)  │      └──► Intent queue ──► Game (entities, pool) ──► CanvasRenderer    │
               │                         │        ▲                    ▲ (scene, sprites)│
               │                         │        └── ThemeRegistry ───┘  ◄── Settings  │
               │                         └──► AudioEngine / Speech (theme sounds)       │
               │ AppController ◄──► Shell (interface) ──► WebShell | DesktopShell       │
               │ UI: StartMenu · SettingsSheet · AvatarCropper ◄─► ProfileStore (IDB)   │
               └──────────────────────────────────────────────────────┬────────────────┘
                                                                      │ contextBridge (typed, minimal)
               ┌──────────────────────── Electron main (desktop only) ┴────────────────┐
               │ Lockdown: kiosk window, close guard, input filter, focus guard,        │
               │ nav/window-open deny, power-save blocker, single instance, logger     │
               └────────────────────────────────────────────────────────────────────────┘
```

**Single-responsibility rules (no duplicated functionality):**
- **One** input entry point: `InputRouter`. Nothing else calls `addEventListener` for keys or pointers.
- **One** place decides "should we exit": `EscHoldGate` for the Esc hold; the inactivity timer only calls the same controller method (`controller.returnToMenu()`), so there is one exit path.
- **One** owner of app state: `AppController` (finite state machine). Modules never set fullscreen or lock directly.
- **One** platform boundary: the `Shell` interface. Game code never checks "am I in Electron?".
- **One** error path: `reportError()` → log + user feedback.
- **One** config source: `config.ts` (constants) + `settings.ts` (user prefs, validated).
- **One** theme source: `ThemeRegistry`. The game, renderer, audio, menu scene, and settings thumbnails all read the active `ThemePack` from it; nothing hard-codes a theme.
- **One** color source: the scheme token table in `palette.ts` (CSS variables are generated from it).
- **One** owner of the profile picture: `ProfileStore`. The menu and settings only subscribe to its object URL.
- **One** game engine for play, the menu's ambient scene, and theme thumbnails (different modes of the same `Game` + `CanvasRenderer`, not separate copies).

---

## 5. Project structure

```
ragnar-keyboard-smasher/
├── package.json
├── pnpm-lock.yaml
├── tsconfig.base.json            # strict options shared by everything
├── tsconfig.json                 # renderer (DOM lib)
├── tsconfig.electron.json        # main/preload (node lib, no DOM)
├── vite.config.ts
├── electron-builder.yml
├── eslint.config.js
├── index.html                    # start menu + settings markup + <canvas>; strict CSP
├── public/
│   ├── icons/                    # 512/256/128/64/32 png + svg (app icon: the Ragnar avatar)
│   └── fonts/
│       └── fredoka.woff2         # bundled display font (OFL); no font CDN
├── src/                          # ===== renderer (shared by web + desktop) =====
│   ├── main.ts                   # bootstrap: wire modules, global error hooks
│   ├── app/
│   │   ├── app-controller.ts     # FSM: Menu → Locking → Locked → Unlocking → Menu
│   │   └── states.ts             # state/event types + transition table
│   ├── core/
│   │   ├── config.ts             # constants (ESC_HOLD_MS=10s, caps, timings, motion tokens)
│   │   ├── settings.ts           # load/validate/save user prefs (versioned schema)
│   │   ├── errors.ts             # AppError, reportError, global handlers
│   │   └── once.ts               # memoized async helper (single in-flight promise)
│   ├── input/
│   │   ├── input-router.ts       # the ONLY DOM input listener; normalizes to Intents
│   │   ├── esc-gate.ts           # pure Esc-hold gate (no DOM, fully unit-tested)
│   │   └── suppress.ts           # list of default actions to cancel (contextmenu, wheel...)
│   ├── shell/
│   │   ├── shell.ts              # interface Shell
│   │   ├── web-shell.ts          # Fullscreen API + Keyboard Lock + beforeunload
│   │   ├── desktop-shell.ts      # calls window.ragnarShell (preload bridge)
│   │   └── index.ts              # picks implementation once at startup
│   ├── game/
│   │   ├── game.ts               # consumes Intents, spawns entities; modes: play | ambient | thumbnail
│   │   ├── entity.ts             # Entity struct (plain object, preallocated)
│   │   ├── pool.ts               # fixed-size ring pool, O(1) acquire/recycle (entities + particles)
│   │   ├── shapes.ts             # Path2D cache for Standard shapes (built once)
│   │   ├── palette.ts            # color-scheme token tables (bright/pastel/night), color picking
│   │   ├── easing.ts             # pure easing functions (out, spring, inOut) matching CSS tokens
│   │   ├── motion.ts             # life-cycle pose(t): enter → idle behavior → exit; combo detector
│   │   └── loop.ts               # rAF loop; sleeps when idle; ambient 30 fps; pauses when hidden
│   ├── themes/
│   │   ├── theme.ts              # ThemePack interface + ThemeId union
│   │   ├── registry.ts           # ThemeRegistry: lazy load (dynamic import), memoized, last-wins
│   │   ├── sprite-atlas.ts       # SVG → ImageBitmap rasterizer (per DPR), close() on unload
│   │   ├── standard/             # index.ts (pack data) + scene.ts + sounds/*.ogg
│   │   ├── galaxy/               # index.ts + scene.ts + sprites/*.svg + sounds/*.ogg + frame.svg
│   │   ├── ocean/                # index.ts + scene.ts + sprites/*.svg + sounds/*.ogg + frame.svg
│   │   └── farm/                 # index.ts + scene.ts + sprites/*.svg + sounds/*.ogg + frame.svg
│   ├── profile/
│   │   ├── profile-store.ts      # IndexedDB avatar storage, object-URL lifecycle, in-memory fallback
│   │   ├── image-import.ts       # validate, decode (EXIF orientation), crop, re-encode 512² WebP
│   │   └── default-avatar.svg    # original illustrated default picture
│   ├── render/
│   │   ├── canvas-renderer.ts    # DPR-aware canvas: scene → entities → particles → cursor
│   │   └── scene-cache.ts        # pre-renders static scene layers to offscreen canvases on resize
│   ├── audio/
│   │   ├── audio-engine.ts       # AudioContext, voice cap + voice stealing, theme sound profiles
│   │   └── speech.ts             # speechSynthesis wrapper with feature detection
│   ├── ui/
│   │   ├── start-menu.ts         # avatar, title, Play / Settings / Quit, entrance animation
│   │   ├── settings-sheet.ts     # the settings screen (§3.4), radio groups, live thumbnails
│   │   ├── avatar-cropper.ts     # circular crop dialog: drag, zoom (slider/wheel/pinch)
│   │   ├── esc-indicator.ts      # Esc-hold progress ring
│   │   └── toast.ts              # error/info toasts, rate-limited, deduped
│   ├── styles/
│   │   ├── tokens.css            # GENERATED from palette.ts + motion tokens (do not edit)
│   │   ├── main.css              # layout, start menu, buttons
│   │   ├── settings.css          # settings sheet + cropper
│   │   └── motion.css            # keyframes; all disabled under prefers-reduced-motion
│   └── types/
│       └── global.d.ts           # window.ragnarShell typing (from shared contract)
├── shared/
│   └── ipc-contract.ts           # channel names + payload types (single source of truth)
├── electron/                     # ===== desktop only =====
│   ├── main.ts                   # app lifecycle, single instance, create window
│   ├── window.ts                 # BrowserWindow factory with hardened webPreferences
│   ├── lockdown.ts               # kiosk on/off, close guard, input filter, focus guard
│   ├── ipc.ts                    # handlers; validates sender + payload
│   ├── protocol.ts               # app:// scheme serving dist/ with CSP headers
│   └── logger.ts                 # rotating file log in app.getPath('logs')
├── scripts/
│   ├── kde-lock-rule.fish        # opt-in KWin rule: ignore global shortcuts for this app
│   └── kiosk-session/            # opt-in: cage-based dedicated session (docs + .desktop)
├── packaging/
│   └── linux/
│       └── ragnar-keyboard-smasher.desktop    # template (electron-builder also generates one)
└── tests/
    ├── unit/                     # esc-gate, app-controller, pool, settings, once, motion,
    │                             #   theme registry, palette contrast, image-import
    ├── visual/                   # Playwright screenshots: menu + settings × 4 themes × 3 schemes
    └── e2e/                      # electron lock tests, web smoke tests
```

---

## 6. Core modules in detail

### 6.1 `config.ts` — constants (single source)

```ts
export const ESC_HOLD_MS = 10_000;           // hold Esc this long to leave play
export const ESC_INDICATOR_AFTER_MS = 2000;  // show the progress ring after this
export const ESC_REPEAT_GAP_MS = 1000;       // stuck-key protection (§3.2)
export const INACTIVITY_RETURN_MS = 5 * 60_000; // no input this long → back to the start menu
export const PEEKABOO_COOLDOWN_MS = 20_000;
export const PEEKABOO_RANDOM_INPUTS: readonly [number, number] = [15, 40];
export const MAX_ENTITIES = 80;
export const MAX_SPAWNS_PER_FRAME = 8;     // flood protection when mashing
export const ENTITY_LIFETIME_MS = 2500;
export const MAX_AUDIO_VOICES = 8;
export const MAX_DPR = 2;                  // cap the backing-store size on 4K screens
export const REFOCUS_THROTTLE_MS = 250;

// Animation (§3.7)
export const MAX_PARTICLES = 300;          // shared by bursts, trails, combos
export const ENTER_MS = 180;
export const EXIT_MS = 500;
export const FAST_EXIT_MS = 150;           // recycled entity
export const COMBO_INPUTS = 6;             // inputs within COMBO_WINDOW_MS → celebration
export const COMBO_WINDOW_MS = 1000;
export const COMBO_COOLDOWN_MS = 5000;
export const AMBIENT_IDLE_MS = 8000;       // then: menu 30 fps, game loop sleeps
export const MOTION = { fast: 120, base: 220, slow: 400 } as const;

// Profile picture (§3.4)
export const AVATAR_MAX_INPUT_BYTES = 15 * 1024 * 1024;
export const AVATAR_SIZE_PX = 512;
```

### 6.2 `esc-gate.ts` — pure, deterministic, unit-tested

The gate has no DOM access and no timers. The time is injected, so tests are deterministic and nothing races. The router feeds it every input; the game loop calls `tick(now)` each frame while a hold is active (the loop stays awake during a hold, so progress and the 10 s deadline are checked every frame).

```ts
export type GateResult =
  | { kind: 'idle' }
  | { kind: 'holding'; progress: number }     // 0..1, drives the ring
  | { kind: 'cancelled' }
  | { kind: 'exit' };

export class EscHoldGate {
  #downAt: number | null = null;
  #lastRepeatAt: number | null = null;          // null = no repeats seen in this hold

  constructor(private readonly holdMs: number, private readonly repeatGapMs: number) {}

  escDown(isRepeat: boolean, now: number): GateResult {
    if (!isRepeat) { this.#downAt = now; this.#lastRepeatAt = null; }
    else if (this.#downAt !== null) this.#lastRepeatAt = now;
    return this.tick(now);
  }
  escUp(): GateResult { return this.#cancel(); }
  /** Any non-Esc key, pointer, touch, or wheel input; also blur / visibility hidden. */
  other(): GateResult { return this.#cancel(); }

  tick(now: number): GateResult {
    if (this.#downAt === null) return { kind: 'idle' };
    if (this.#lastRepeatAt !== null && now - this.#lastRepeatAt > this.repeatGapMs) return this.#cancel(); // stuck key
    const held = now - this.#downAt;
    if (held >= this.holdMs) { this.#downAt = null; return { kind: 'exit' }; }
    return { kind: 'holding', progress: held / this.holdMs };
  }

  #cancel(): GateResult {
    const wasHolding = this.#downAt !== null;
    this.#downAt = null; this.#lastRepeatAt = null;
    return wasHolding ? { kind: 'cancelled' } : { kind: 'idle' };
  }
}
```

Tests: 9 999 ms held → no exit; 10 000 ms → exit (exactly once); `keyup` at 9 s → cancelled; another key or a click at 9 s → cancelled; a repeat-only hold (no initial non-repeat down) never starts; repeats stop for > 1 s → cancelled; no repeats at all + no keyup → exit at 10 s; after exit, the gate is idle again.

### 6.3 `app-controller.ts` — finite state machine (prevents races)

```
Menu ──play()──► Locking ──ok──► Locked ──esc hold 10 s / inactivity──► Unlocking ──ok──► Menu
  ▲                 │fail             │  │lockLost (web)          │fail
  │                 ▼                 │  └─► Locked (re-lock pending:
  └───────── Menu + error toast       │      re-request on next gesture)
                                      ◄───────────────────────────┘ (stays Locked + error toast)
Menu ──quit()──► (desktop only, Quit button: app exits; main also checks its own lock state)
```

`Menu` covers the first launch and the return after the Esc hold or inactivity, so there is one parent screen, not two. Settings and the cropper are **views inside `Menu`**, not FSM states: they cannot be opened while Locked, so theme and profile changes never happen during play. Opening the Settings sheet disables Play until it is closed (no lock request from behind a sheet).

Rules that remove race conditions:
- **Only one transition runs at a time.** `#transitioning` is a promise. Any request that arrives during a transition is rejected (and logged at debug level), never queued twice. This blocks double-clicks on "Play" and a 7th Esc landing during a re-lock.
- **Each transition gets a token** (`++#epoch`). When an async shell call resolves, its result is applied only if the epoch still matches. A stale `enterLock()` result can never overwrite a newer `exitLock()`.
- **Buttons disable themselves** while a transition runs (`aria-busy`, `disabled`) and re-enable in `finally`.
- **Every `await` is inside try/catch.** A failure moves back to the state it started from (a failed lock → Menu; a failed unlock → **stays Locked**, because errors never unlock the app) and calls `reportError`. No floating promises (the ESLint rule enforces this).

```ts
async #transition(from: State, via: State, run: () => Promise<void>, to: State): Promise<void> {
  if (this.#state !== from || this.#busy) return;           // guard: idempotent, no double submit
  const epoch = ++this.#epoch;
  this.#busy = true; this.#set(via);
  try {
    await run();
    if (epoch === this.#epoch) this.#set(to);               // ignore stale completions
  } catch (err) {
    if (epoch === this.#epoch) this.#set(from);                // failed lock → Menu; failed unlock → Locked
    reportError(err, { userMessage: from === 'Menu' ? 'Could not switch to full screen. Please try again.'
                                                   : 'Could not leave play mode. Hold Esc for 10 seconds again.' });
  } finally {
    if (epoch === this.#epoch) this.#busy = false;
  }
}
```

### 6.4 `shell/` — the platform boundary

```ts
export interface Shell {
  readonly kind: 'web' | 'desktop';
  readonly guarantees: { blocksClose: boolean; blocksEscExit: boolean };
  enterLock(): Promise<void>;            // fullscreen/kiosk + keyboard lock
  exitLock(): Promise<void>;
  requestQuit(): Promise<void>;          // desktop: real quit; web: no-op + message
  onLockLost(cb: () => void): () => void; // fires when the platform forcibly exits fullscreen
}
```

- **`WebShell`**
  - `enterLock` = `document.documentElement.requestFullscreen({ navigationUI: 'hide' })`, then `navigator.keyboard?.lock()` if available (Chromium). `lock()` with no arguments captures all keys, including Esc and browser shortcuts.
  - Listens to `fullscreenchange`. If the page leaves fullscreen while the controller is Locked, it fires `onLockLost`. The controller stays **Locked** and arms a one-shot "re-enter on next gesture" from the InputRouter. (Fullscreen requires a user gesture; the baby's next tap provides one.)
  - Adds a `beforeunload` handler while locked (the browser shows a confirm dialog on Ctrl+W, etc.).
  - `blocksClose: false, blocksEscExit: false`, so the start menu footer shows the "use the desktop app" chip.
- **`DesktopShell`**
  - Thin wrapper over `window.ragnarShell` (preload). The renderer **never** calls the HTML Fullscreen API on desktop. The window is OS-level fullscreen/kiosk, so Esc is just a normal key.
  - `blocksClose: true, blocksEscExit: true`.
- **`shell/index.ts`** picks the shell once: `'ragnarShell' in window ? new DesktopShell() : new WebShell()`.

### 6.5 `input-router.ts` — the only input listener

- Registers on `window` **once** at boot, with `{ capture: true }` and `{ passive: false }` where `preventDefault` is needed: `keydown`, `keyup`, `pointerdown`, `pointermove`, `pointerup`, `wheel`, `contextmenu`, `auxclick`, `dragstart`, `selectstart`, `touchstart`/`touchmove` (only where needed), `gesturestart` (Safari).
- **While Locked:** `preventDefault()` + `stopPropagation()` on everything. This cancels Tab focus moves, Space/arrow scrolling, Backspace navigation, F-key defaults, Ctrl+wheel zoom, middle-click autoscroll, back/forward mouse buttons (buttons 3/4 on `pointerup` and `auxclick`), the context menu, drag-and-drop, and text selection.
- **While in Menu:** default behavior stays (normal, accessible form controls). Keystrokes do not spawn shapes. Esc closes the cropper or the Settings sheet (the router calls the UI's `onBack()` callback).
- **Scope rule:** only the router listens on `window`/`document`. UI components (cropper drag, sliders) may listen on **their own element**, only while visible, and remove the listeners on close (an `AbortController` per view: `{ signal }`, then `abort()`). A grep for `addEventListener('key` still returns only `input-router.ts`.
- Normalizes events into compact `Intent`s pushed into a **fixed-size ring buffer**:
  `{ type: 'key', code, char | null, repeat }`, `{ type: 'pointer', x, y }`, `{ type: 'move', x, y }`, `{ type: 'wheel', dy }`.
- Every intent is fed to `EscHoldGate` **synchronously** (Esc down/up → `escDown`/`escUp`, everything else → `other()`; `blur` and `visibilitychange` → `other()`), so ordering is exact. Every intent also updates `lastInputAt` for the inactivity return (§3.2). The router never does rendering or audio work itself.
- `pointermove` is **coalesced**: only the latest position per frame is stored (no allocation per event).
- Ignores `event.isComposing` (IME). Uses `event.code` to identify Esc (layout-independent) and `event.key` to get a printable character (`/^[\p{L}\p{N}]$/u`).

### 6.6 `game/` — entities, pool, loop

- **Pool:** `MAX_ENTITIES` plain objects are allocated once. Acquiring is O(1) from a free list. When full, the oldest live entity is recycled (ring index). There is **no allocation in the hot path**, so there is no GC stutter.
- **Characters come from the active `ThemePack`** (§6.11). Standard shapes are a `Path2D` cache built **once** at a unit size; other themes use an `ImageBitmap` sprite atlas rasterized once per theme load. Both are drawn with `setTransform(scale, rotation, translate)`, so drawing costs the same in every theme.
- **Entity fields** (preallocated, no per-frame objects): `kind`, `sprite`, `colorIdx`, `x, y, vx, vy`, `bornAt`, `exitAt`, `seed`, `behavior`. The pose each frame is `motion.pose(entity, now)` (§3.7.1): enter → theme idle behavior → exit, all pure math from `bornAt` and `seed`.
- **Particles** (bursts, trails, combos) live in a second pool of `MAX_PARTICLES` with the same ring-recycling rule.
- **Text:** glyphs are drawn with `fillText` in a single font string set once per frame batch, not per entity. The theme letter style adds at most one extra pass (outline) or one pre-rendered glow sprite.
- **Modes:** `play` (input-driven), `ambient` (menu background: a timer-free "director" spawns a slow character every ~2 s from the frame clock, no sound), `thumbnail` (renders one still frame into a small canvas for Settings, then stops). Same engine, same code paths.
- **Spawn throttle:** at most `MAX_SPAWNS_PER_FRAME` intents are processed per frame. Extra intents are dropped. Mashing 20 keys at once cannot stall a frame.
- **Loop (`loop.ts`):**
  - Uses `requestAnimationFrame` with a `dt` clamp (max 50 ms) after tab switches.
  - **Sleeps when idle:** if there are no live entities, no pending intents, and `AMBIENT_IDLE_MS` has passed since the last input, it stops scheduling rAF (the scene freezes on its last frame). The next intent wakes it (`loop.wake()` is idempotent). This means 0% CPU when nobody is touching the keyboard.
  - In `ambient` mode it runs at 30 fps (skips every other rAF), and stops completely when the Settings sheet fully covers the menu.
  - Pauses on `visibilitychange` → hidden.
  - There is exactly **one** loop instance and one `rafId`, so double-starting is impossible.

### 6.7 `canvas-renderer.ts`
- One `<canvas>` uses the full viewport and `getContext('2d', { alpha: false, desynchronized: true })`. `desynchronized` lowers latency where supported.
- `devicePixelRatio` is capped at `MAX_DPR`. The canvas is resized only on `ResizeObserver` callbacks, coalesced to the next frame. It never reads layout inside the draw loop.
- Draw order per frame: scene static layers (`drawImage` from `scene-cache.ts`) → scene animated parts (theme `drawAnimated(ctx, t)`) → entities (sorted only at insertion, never per frame) → particles → cursor. The Esc indicator is DOM, not canvas.
- `scene-cache.ts` rebuilds the offscreen layers only on resize, theme change, or scheme change.
- Theme and scheme changes **cross-fade** (§3.7.2): the old scene frame is kept as one bitmap and drawn with decreasing alpha for 300 ms. Scheme colors lerp over the same time.
- `prefers-reduced-motion` (read once, updated by a `matchMedia` change listener) turns off bounces, drifting, scene motion, combos, and trails, leaving simple fades (§3.7.5).

### 6.8 `audio/`
- **`AudioEngine`**
  - The `AudioContext` is created once at boot. Browsers allow this; it simply starts `suspended`, which lets theme sounds be decoded before play. `resume()` runs inside the first user gesture (the Play click) and is wrapped in `once()` (a memoized promise), so concurrent gestures cannot create two contexts or race on resume.
  - Tones are synthesized: oscillator + gain envelope (pentatonic scale, so random notes always sound pleasant). Nodes are short-lived and disconnect in `onended`.
  - **Per-theme sounds:** each character in a theme has its own short sound (≤ 1.5 s, mono Ogg Opus, ~32 kbps), and each theme has one quiet ambient loop (≤ 20 s, seamless). On theme load the files are fetched and `decodeAudioData`-ed **once** into `AudioBuffer`s; play is then an `AudioBufferSourceNode` (cheap, no decoding delay). Each play gets a random `playbackRate` of ±8 %, so repeated sounds don't feel identical. The previous theme's buffers are released on switch.
  - **Mixing:** effects → master gain; ambient loop → its own gain at about 25 % of the volume, **ducked** briefly under bursts of effects. Volume 0 / Mute silences everything, including ambient. No extra setting.
  - **Sources:** sounds are self-recorded, self-synthesized, or CC0 only, with the source and license of each file recorded in `docs/assets.md` (same rule as the art).
  - **Fallback:** each theme also supplies a **`SoundProfile`** (data, not code): waveform or FM ratio, envelope, pitch sweep, optional short echo, and the scale. It is used for letters, and for any character whose file fails to decode. One shared echo node is created once and reused, never per note. Combos play a short rising 4-note arpeggio; peek-a-boo plays a "ta-da".
  - Voice cap `MAX_AUDIO_VOICES`. A new note stops the oldest one (voice stealing), so mashing never piles up sound.
  - A master `GainNode` applies the volume setting. The engine handles `statechange` (e.g., `suspended` after device change) by resuming on the next gesture.
- **`Speech`**
  - **English only:** voices are filtered to `lang` starting with `en`, preferring `en-US`, then any `en-*`. If no English voice exists, letter names are treated as unavailable (same handling as no voices).
  - Feature-detects `speechSynthesis`. Voices load asynchronously (`voiceschanged`), so this is wrapped in a memoized promise with a 2 s timeout.
  - On Linux, Electron may report **no voices** (it needs `speech-dispatcher` + `espeak-ng`). That is handled **explicitly**: the "Say letter names" toggle in Settings is disabled with the note "Letter voices need the speech-dispatcher package", plus a fish install hint in the docs. The app does not fail silently.
  - Calls `cancel()` before each `speak()`, so utterances never queue up during mashing. Letters are throttled to at most one every 250 ms.

### 6.9 `settings.ts` and `profile-store.ts`

```ts
type ThemeId = 'standard' | 'galaxy' | 'ocean' | 'farm';
type SchemeId = 'bright' | 'pastel' | 'night';
interface SettingsV1 {
  version: 1;
  theme: ThemeId;        // default 'standard'
  scheme: SchemeId;      // default 'bright'
  soundOn: boolean;      // default true
  volume: number;        // 0..1, default 0.7
  sayLetters: boolean;   // default true (forced off in the UI when no voices)
  voice: 'man' | 'woman'; // default 'man'; absent in older saves = 'man' (not "damaged")
}
```

- `localStorage` key `ragnar.settings.v1`. The value is parsed with `try/catch` and **validated field by field** (type, range, enum) before use. Invalid or missing fields fall back to defaults. Corrupt JSON → defaults + an info toast "Settings were reset".
- Writes are debounced (300 ms) and wrapped in try/catch (`QuotaExceededError`, private mode). A failed write shows a toast.
- There is no async race here: settings are read synchronously at boot and written from one place. Modules subscribe to changes (`settings.subscribe(fn)`), so the menu scene, audio, and CSS `data-theme` / `data-scheme` attributes update live.
- **Profile picture (`profile-store.ts`)** is stored in **IndexedDB** (`ragnar` database, `profile` store, key `avatar`, value `{ blob, updatedAt }`), because image data does not belong in `localStorage` (5 MB limit, base64 bloat).
  - Import pipeline (`image-import.ts`): check `file.size ≤ AVATAR_MAX_INPUT_BYTES` and MIME type in an allow-list → `createImageBitmap(file, { imageOrientation: 'from-image' })` (decode failure = not a real image) → user crop in the cropper → draw onto a 512×512 canvas → `toBlob('image/webp', 0.85)` (JPEG fallback). Re-encoding strips EXIF metadata (GPS) and any content that is not pixels.
  - Exactly one object URL is live at a time. The old URL is revoked after the new image has loaded. A save in progress disables the Save button, and a second import replaces the first with the last-wins token rule (same as §6.11).
  - If IndexedDB is unavailable (private mode), the picture is kept in memory for the session and a toast explains "Photo couldn't be saved; it will reset when the app closes".
  - "Use default" deletes the record and shows `default-avatar.svg`.

### 6.10 `errors.ts` — no silent failures

```ts
export function reportError(err: unknown, opts: { userMessage?: string; fatal?: boolean } = {}): void
```
- Always logs: `console.error` plus, on desktop, `ragnarShell.log('error', …)` → the main-process log file.
- If `userMessage` is set: shows a toast (deduped by message, rate-limited to 1 per 3 s).
- `fatal: true`: shows a full-screen parent-facing error panel with "Reload". **While Locked, the lock stays active** until the parent holds Esc for 10 s (or the inactivity timeout returns to the menu). Errors never unlock the app.
- Global hooks: `window.addEventListener('error')`, `window.addEventListener('unhandledrejection')`.
- On desktop, main also hooks `process.on('uncaughtException' | 'unhandledRejection')` and `render-process-gone` → logs, then **reloads the renderer and stays in kiosk**. A crash must not leave the desktop exposed.

### 6.11 `themes/` — theme packs and the registry

```ts
export interface ThemePack {
  readonly id: ThemeId;
  readonly label: string;                       // "Ocean & Beach"
  readonly characters: readonly CharacterDef[]; // sprite or Path2D + behavior + tint regions
  readonly letterStyle: LetterStyle;            // fill / outline / glow sprite
  readonly trail: ParticleStyle;
  readonly wheelEffect: WheelEffect;            // 'ripple' | 'warp' | 'swell' | 'gust'
  readonly sounds: { perCharacter: readonly string[]; ambient: string | null; tada: string }; // asset URLs
  readonly sound: SoundProfile;                 // synthesized tones + fallback
  readonly peekabooFrame: CharacterDef;
  readonly cursor: CharacterDef;
  readonly scene: {
    buildStatic(ctx: OffscreenCanvasRenderingContext2D, w: number, h: number, tokens: SceneTokens): void; // once per resize/scheme
    drawAnimated(ctx: CanvasRenderingContext2D, t: number, tokens: SceneTokens): void;                    // cheap, per frame
    react(x: number, y: number, t: number): void;                                                         // spawn reaction (§3.7.3)
  };
}
```

- **Lazy loading:** each theme is its own chunk (`import('./galaxy/index.ts')`). Standard is in the main bundle, so the app always has a working theme even if a chunk fails to load.
- **`ThemeRegistry.load(id)`** is memoized per id (`once()`), so concurrent requests share one promise. Activation uses a **request token** (last request wins): quickly tapping Galaxy → Ocean → Farm can only ever end on Farm, and a slow Galaxy load cannot overwrite it.
- **Sprite atlas:** on load, each character SVG is decoded (`img.decode()`) and rasterized to an `ImageBitmap` at `min(dpr, MAX_DPR) × 192 px`. The previous theme's bitmaps are `close()`d after the switch, so only one theme's art is in memory during play. Settings thumbnails use a separate 96 px atlas that is released when the sheet closes.
- **Preload:** the saved theme loads at boot. Play is enabled once it is ready (§3.3), and the lock request is never delayed by a theme load, so the fullscreen request keeps its user gesture.
- **Failure:** if a single sound fails to decode, only that character falls back to the synthesized `SoundProfile` (logged, no toast). If a theme chunk or sprite fails to load, the registry falls back to Standard, logs the error, and shows a toast "That theme couldn't be loaded. Using Standard." (§9).
- **Adding a theme later** = a new folder + one line in the registry. No engine changes.

### 6.12 `ui/` — start menu, settings sheet, cropper
- All markup lives in `index.html` as `<template>`s or hidden sections. Text is set with `textContent` only.
- **Start menu:** the title letters are 6 `<span>`s with `--i` (index) and `--c` (color token) custom properties (set from TS with `style.setProperty`, see §8), so the stagger and colors are pure CSS. The avatar `<img>` gets its `src` from `ProfileStore` (object URL or the default SVG). All entrance and idle animations are CSS keyframes in `motion.css`, wrapped in `@media (prefers-reduced-motion: no-preference)`.
- **Settings sheet:** theme cards and color chips are native `<input type="radio">` groups styled as cards (keyboard arrows work, screen readers announce them). The volume control is `<input type="range">`. Every change calls `settings.update(patch)`. No component writes storage itself.
- **Cropper:** a `<dialog>` with focus trap, a circular CSS mask over a canvas preview, pointer drag (`setPointerCapture`), wheel and pinch zoom clamped so the circle is always fully covered, plus a zoom slider for keyboard users.
- **Esc-hold ring:** an SVG circle whose `stroke-dashoffset` is driven by the gate's `progress` each frame (one style write per frame, only while holding). The exit fires from the **gate's time check**, never from an animation event, so it does not depend on animation (or reduced motion).
- **Quit button (desktop):** a normal `<button>` that calls `controller.quit()`; main accepts it only when its own lock state is `unlocked` (§7.2).
- **Focus management:** opening a view moves focus to its first control; closing returns focus to the button that opened it.

---

## 7. Desktop (Electron) lockdown — `electron/`

### 7.1 Window creation (`window.ts`)

```ts
new BrowserWindow({
  show: false,                     // show only after 'ready-to-show' (no white flash)
  backgroundColor: '#000000',
  autoHideMenuBar: true,
  webPreferences: {
    preload: path.join(__dirname, 'preload.cjs'),
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    webSecurity: true,
    spellcheck: false,
    devTools: !app.isPackaged,     // no devtools in production
  },
});
Menu.setApplicationMenu(null);     // removes ALL built-in accelerators (reload, zoom, devtools, quit)
```

### 7.2 Lockdown behaviors (`lockdown.ts`)

| Threat | Handling |
|---|---|
| Alt+F4 / window manager "Close" / `xdotool windowclose` | `win.on('close', e => { if (!allowQuit) e.preventDefault(); })` |
| `app.quit()` paths (e.g., Ctrl+Q via a WM) | `app.on('before-quit', e => { if (!allowQuit) e.preventDefault(); })` |
| System shutdown/logout | Must **not** be blocked: `powerMonitor.on('shutdown')` and `session-end` set `allowQuit = true` (otherwise the computer hangs on logout) |
| Leaving fullscreen | Lock = `win.setKiosk(true)` + `setFullScreen(true)` + `setAlwaysOnTop(true, 'screen-saver')`. `leave-full-screen` while locked → re-enter on the next tick |
| Chromium-internal keys (zoom, reload, devtools) | Menu is null; plus `webContents.on('before-input-event')` cancels a small blocklist *without* blocking normal keys (Ctrl+R, Ctrl+Shift+R, F5, Ctrl+±/0, Ctrl+Shift+I, F12). The renderer still draws a shape for them through an IPC `syntheticKey` event, so the baby still gets feedback |
| Pinch/ctrl-wheel zoom | `webContents.setVisualZoomLevelLimits(1, 1)`; `setZoomFactor(1)` on `zoom-changed` |
| Losing focus (Alt+Tab slipped through) | `blur` while locked → `win.focus()` + `moveTop()`, throttled by `REFOCUS_THROTTLE_MS` |
| Navigation / new windows | `will-navigate` → `preventDefault`; `setWindowOpenHandler(() => ({ action: 'deny' }))`; `will-attach-webview` → `preventDefault` |
| Second launch | `app.requestSingleInstanceLock()`; `second-instance` → focus the existing window |
| Screen sleep during play | `powerSaveBlocker.start('prevent-display-sleep')` while locked; stop on unlock |
| Renderer crash | `render-process-gone` → log → `reload()`; the window stays in kiosk |
| Compositor shortcuts (Super, Alt+Tab…) | Phase 0 spike: `navigator.keyboard.lock()` in the renderer. On Wayland, Chromium maps it to the *keyboard-shortcuts-inhibit* protocol, which KWin supports (KWin may ask the user once). Fallback/stronger: the KWin rule script (§11.1) |

`allowQuit` becomes `true` **only** from the `quit` IPC handler, and that handler is accepted only when main's own `lockState === 'unlocked'`. Main keeps its own copy of the lock state, so the renderer cannot quit while locked, even if it is compromised.

### 7.3 Preload bridge (`preload.ts`) — minimal and typed

```ts
import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/ipc-contract';

contextBridge.exposeInMainWorld('ragnarShell', Object.freeze({
  lock:   () => ipcRenderer.invoke(IPC.lock)   as Promise<void>,
  unlock: () => ipcRenderer.invoke(IPC.unlock) as Promise<void>,
  quit:   () => ipcRenderer.invoke(IPC.quit)   as Promise<void>,
  log:    (level: 'info' | 'warn' | 'error', msg: string) => ipcRenderer.send(IPC.log, level, String(msg).slice(0, 2000)),
  onSyntheticKey: (cb: (code: string) => void) => {
    const h = (_: unknown, code: unknown) => { if (typeof code === 'string') cb(code); };
    ipcRenderer.on(IPC.syntheticKey, h);
    return () => ipcRenderer.removeListener(IPC.syntheticKey, h);
  },
}));
```

`ipcRenderer` itself is never exposed. There is no generic `send(channel, …)`.

### 7.4 IPC handlers (`ipc.ts`)
- **Validate the sender** on every handler: `event.senderFrame?.url` must start with `app://bundle/` (prod) or the exact dev server origin (dev only). Otherwise → throw + log.
- Validate payloads (log level enum, string length).
- Handlers are **idempotent**: `lock` when already locked resolves immediately; `unlock` when already unlocked resolves.
- Lock/unlock run in a main-side serialized queue (one promise chain), so window operations never interleave.

### 7.5 Content loading (`protocol.ts`)
- Production loads `app://bundle/index.html` through `protocol.handle('app', …)`. It serves only files inside `dist/` (path normalized and checked against the root to block `../` traversal), with the correct MIME types and the CSP header.
- `protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])` runs before `app.ready`. Without it, `localStorage` and **IndexedDB** (settings and the profile picture) do not persist on a custom scheme. The data lives in `app.getPath('userData')`.
- Dropping a file on the window does not navigate away (`will-navigate` is blocked), and photos are only read through the Settings file picker.
- Dev loads `http://localhost:5173` only when `!app.isPackaged`.
- Electron **fuses** are set at package time: `RunAsNode=false`, `EnableNodeCliInspectArguments=false`, `EnableNodeOptionsEnvironmentVariable=false`, `OnlyLoadAppFromAsar=true`, `EnableEmbeddedAsarIntegrityValidation=true`.

### 7.6 Logger (`logger.ts`)
- Appends to `app.getPath('logs')/ragnar.log` (on Linux, `~/.config/ragnar-keyboard-smasher/logs/`), rotating at 1 MB × 3 files. No extra dependency.
- Write failures go to `console.error`. There is no recursion into the logger.

---

## 8. Security checklist

- [ ] CSP (meta tag for the web build + response header for desktop):
  `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
- [ ] No `innerHTML`, `eval`, `new Function`, or inline handlers. UI text is set with `textContent` only.
- [ ] No network calls at runtime; no third-party scripts, fonts, or CDNs.
- [ ] Electron: `contextIsolation`, `sandbox`, `nodeIntegration:false`, no `remote`, a frozen minimal bridge, sender validation, navigation/window-open denied, fuses on, devtools off in production.
- [ ] `blob:` in `img-src` is only for the profile picture's object URL. `style-src 'self'` blocks inline `style="…"` attributes, so per-element custom properties (title letter index and color) are set from TS with `el.style.setProperty()` (CSSOM, allowed by CSP) or by classes.
- [ ] `localStorage` and IndexedDB data are validated before use (treated as untrusted input).
- [ ] Uploaded photos: size limit, MIME allow-list, decode with `createImageBitmap` (fails on non-images), and **re-encode to pixels only**, which strips EXIF/GPS. The original file is never stored and never leaves the device.
- [ ] Theme SVGs are build-time assets from the repo, rasterized through `<img>` (scripts inside SVG never run in an `<img>`). No user-supplied SVG is ever loaded.
- [ ] Dependencies: only dev dependencies at build time. `pnpm audit` in CI. Exact Electron version pinned; update monthly for Chromium security fixes.
- [ ] The web deployment sets the same CSP plus `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `Permissions-Policy` (camera/mic/geolocation denied).

---

## 9. Error-handling matrix (no silent failures)

| Failure | Detection | User feedback | Recovery |
|---|---|---|---|
| Fullscreen request rejected (web) | `requestFullscreen` rejects | Toast: "Full screen was blocked by the browser. Press Play again." | Stay in Menu |
| Keyboard Lock unavailable (Firefox/Safari) | `!navigator.keyboard?.lock` | Start screen note: "Some browser shortcuts can't be blocked here — use the desktop app." | Continue with best effort |
| Fullscreen forcibly exited (web) | `fullscreenchange` while Locked | Big, soft "tap anywhere" pulse overlay | Re-enter on next gesture; stay Locked |
| AudioContext blocked / failed | `resume()` rejects, or state is not `running` | Toast: "Sound is unavailable." | Visual-only mode |
| No speech voices (Linux) | No voices after the `voiceschanged` timeout | Voice toggle disabled + install hint | Tones only |
| Settings corrupt / quota | JSON/validation error, `QuotaExceededError` | Toast: "Settings were reset" / "Settings couldn't be saved" | Defaults / in-memory |
| IPC failure (desktop) | `invoke` rejects | Toast with the message; logged | FSM goes back to a safe state |
| Renderer crash (desktop) | `render-process-gone` | (Logged) | Auto reload, still kiosk |
| Canvas context lost | `contextlost` event | — | `contextrestored` → rebuild Path2D cache, sprite atlas, and scene cache |
| Theme chunk / sprite fails to load | `import()` or `img.decode()` rejects | Toast: "That theme couldn't be loaded. Using Standard." | Fall back to Standard (always bundled); setting stays, so it retries on next launch |
| Photo too large / wrong type | Size or MIME check | Inline message under the button: "Please choose a JPG, PNG, or WebP photo under 15 MB." | Keep the current picture |
| Photo can't be decoded | `createImageBitmap` rejects | Inline message: "This photo couldn't be opened. Try another one." | Keep the current picture |
| IndexedDB unavailable / write fails | `open` error, `QuotaExceededError` | Toast: "Photo couldn't be saved; it will reset when the app closes." | In-memory picture for this session |
| Theme sound fails to fetch/decode | `fetch` / `decodeAudioData` rejects | — (logged) | That character uses the synthesized tone |
| Bundled font fails to load | `document.fonts.load` rejects | — (logged) | Fallback `ui-rounded, system-ui` |

---

## 10. Performance budget and techniques

| Metric | Budget |
|---|---|
| Input → visual | Same frame (≤ 16.7 ms at 60 Hz) |
| Input → sound | ≤ 30 ms (buffers pre-decoded at theme load; no decoding at play time) |
| Frame time at 80 entities | ≤ 4 ms on an iGPU |
| Idle CPU | ~0% (loop sleeps) |
| JS bundle, main chunk incl. Standard theme (gzipped) | ≤ 35 KB |
| Each extra theme chunk incl. SVG art (gzipped) | ≤ 40 KB, loaded on demand |
| Sound files per theme (Opus) | ≤ 200 KB, loaded with the theme; decoded audio for the active theme ≤ 15 MB |
| Font (`woff2`, subset to Latin) | ≤ 40 KB |
| Frame time at 80 entities + 300 particles + scene | ≤ 6 ms on an iGPU |
| Menu entrance animation | ≤ 700 ms, no dropped frames |
| Theme switch (cached) / (first load) | ≤ 100 ms / ≤ 400 ms |
| Sprite atlas memory (active theme) | ≤ 8 MB |
| Heap steady state | Flat (no growth over a 30-minute mash test) |
| Desktop cold start | ≤ 1.5 s to the start menu |

Techniques: preallocated entity and particle pools, cached `Path2D` and sprite atlases, pre-rendered scene layers, time-based (pure) animation, a single canvas, no layout reads in the loop, coalesced pointer moves, a per-frame spawn cap, an audio voice cap, rAF sleep when idle, `ResizeObserver` instead of `resize` + layout reads, `alpha:false` canvas, DPR cap, and CSS `contain: strict` on the canvas container. There are **no** watchers, observers, or timers beyond: 1 `ResizeObserver`, 1 rAF, the debounced settings write, 1 inactivity timeout (re-armed only when it fires), and 1 `matchMedia` listener (reduced motion). The Esc-hold progress is checked in the existing rAF loop, not a timer. CSS animations touch only `transform`/`opacity`.

---

## 11. CachyOS (KDE Plasma) hardening — opt-in

### 11.1 KWin window rule (recommended)
KWin window rules include an **"Ignore global shortcuts"** property. Applied to the app's window class (`ragnar-keyboard-smasher`, verified with KWin's "Detect window properties" in Phase 0), it stops KDE global shortcuts (Meta, Alt+Tab, Meta+L, Ctrl+Alt+T, Ctrl+Alt+Del logout…) while the window is active. `scripts/kde-lock-rule.fish` will:
1. Explain what it changes and ask for confirmation.
2. Write the rule with `kwriteconfig6` into `~/.config/kwinrulesrc`.
3. Reload KWin with `qdbus6 org.kde.KWin /KWin reconfigure`.
4. Provide `--remove` to undo it.

(The exact key names get verified on the installed Plasma 6 during Phase 7, by creating the rule once through *System Settings → Window Management → Window Rules* and reading `kwinrulesrc`.)

### 11.2 Dedicated kiosk session (strongest, optional)
Documentation plus a session `.desktop` file that runs `cage -- ragnar-keyboard-smasher` (cage is a single-app Wayland kiosk compositor with no shortcuts of its own) as a separate login session for a dedicated "baby" user. Only VT switching (Ctrl+Alt+F-keys) remains. That can be disabled system-wide via logind/X/kernel config, which is documented but **not** automated, because it affects the whole system.

### 11.3 What cannot be blocked from user space
The power button, SysRq (if enabled), and hardware keys handled by firmware. These are documented in the README so expectations are honest.

---

## 12. Build, run, and package (fish shell)

### 12.1 Prerequisites on CachyOS

```fish
sudo pacman -S --needed nodejs npm git
npm install -g pnpm
# Optional: spoken letters in the desktop app
sudo pacman -S --needed speech-dispatcher espeak-ng
```

### 12.2 Scaffold

```fish
mkdir -p ~/Development/ragnar-keyboard-smasher
cd ~/Development/ragnar-keyboard-smasher
git init
pnpm init
pnpm add -D typescript vite electron electron-builder esbuild vitest jsdom \
    @playwright/test eslint typescript-eslint prettier concurrently wait-on \
    @electron/fuses
pnpm approve-builds   # allow electron's postinstall to download the binary (pnpm 10+)
```

### 12.3 `package.json` scripts

```json
{
  "name": "ragnar-keyboard-smasher",
  "productName": "Ragnar the Keyboard Smasher",
  "type": "module",
  "main": "dist-electron/main.cjs",
  "scripts": {
    "dev:web": "vite",
    "dev:desktop": "concurrently -k \"vite\" \"pnpm build:electron --watch\" \"wait-on tcp:5173 && electron .\"",
    "build:web": "tsc -p tsconfig.json --noEmit && vite build",
    "build:electron": "tsc -p tsconfig.electron.json --noEmit && esbuild electron/main.ts electron/preload.ts --bundle --platform=node --format=cjs --external:electron --outdir=dist-electron --out-extension:.js=.cjs --minify",
    "build": "pnpm build:web && pnpm build:electron",
    "dist:linux": "pnpm build && electron-builder --linux AppImage pacman",
    "test": "vitest run",
    "test:e2e": "pnpm build && playwright test",
    "lint": "eslint . && prettier --check ."
  }
}
```

### 12.4 `electron-builder.yml` (essentials)

```yaml
appId: dev.romel.ragnarsmasher
productName: Ragnar the Keyboard Smasher
artifactName: ${name}-${version}.${ext}   # no spaces in file names
directories: { output: release }
files: [dist/**, dist-electron/**, package.json]
asar: true
linux:
  target: [AppImage, pacman, dir]
  category: Education
  icon: public/icons
  executableName: ragnar-keyboard-smasher
  desktop:
    entry:
      StartupWMClass: ragnar-keyboard-smasher
      Keywords: baby;toddler;keyboard;game;
afterPack: scripts/set-fuses.cjs   # flips Electron fuses (§7.5)
```

### 12.5 Install and run on CachyOS

```fish
pnpm dist:linux
sudo pacman -U release/ragnar-keyboard-smasher-*.pacman   # installs + adds the app-menu entry
ragnar-keyboard-smasher
# or, without installing:
chmod +x release/ragnar-keyboard-smasher-*.AppImage
./release/ragnar-keyboard-smasher-*.AppImage
```

Wayland note: Electron picks Wayland automatically on recent versions. If needed, run with `--ozone-platform=wayland` (a flag in the `.desktop` `Exec` line).

---

## 13. Testing plan

### 13.1 Unit (Vitest)
- `esc-gate`: all cases in §6.2, including timing boundaries (`ESC_HOLD_MS` − 1 ms, exactly `ESC_HOLD_MS`).
- `peek-a-boo`: never more than once per cooldown; uses the reserved slot (entity count never exceeds the cap); works with the default avatar.
- `audio`: theme switch releases old buffers; a failed decode for one sound → that character falls back to a tone, the others still use files.
- `inactivity`: input at 4:59 keeps playing; no input for 5:00 → one transition to Menu; the timer is re-armed, not reset per key.
- `app-controller`: double `start()` → one transition; a stale `enterLock` resolving after `exitLock` doesn't override; a rejected shell call → safe state + `reportError` called; `lockLost` keeps Locked.
- `pool`: never exceeds the cap, recycles the oldest, no allocations after warmup (count via a spy).
- `settings`: corrupt JSON, wrong types, out-of-range values, unknown keys ignored.
- `once`: concurrent callers get the same promise; a rejection allows a retry.
- `theme registry`: concurrent `load(id)` → one import; Galaxy → Ocean → Farm with Galaxy resolving last → active is Farm; a failed chunk → Standard + `reportError`; the previous atlas is `close()`d.
- `motion`: `pose(t)` is continuous at phase boundaries; scale is 0 at `bornAt` and 1 after `ENTER_MS`; a recycled entity exits within `FAST_EXIT_MS`; the combo detector fires at `COMBO_INPUTS` within the window and respects the cooldown.
- `palette`: every scheme has all tokens; menu text/plate pairs pass WCAG AA (4.5:1) in all 12 theme × scheme combinations.
- `image-import`: oversize, wrong MIME, undecodable bytes → rejected with the right message; output is 512×512 WebP; EXIF is gone (fixture with GPS data).
- `settings`: v1 schema (theme and scheme enums, volume range).

### 13.2 E2E (Playwright)
**Desktop (`_electron.launch`)**:
- Start → window is kiosk + fullscreen (check through `app.evaluate` on `BrowserWindow`).
- Hold Esc 9 s and release → still locked. Hold Esc 9 s while pressing a letter → still locked. Tap Esc 20 times → still locked. Hold Esc 10 s → start menu visible, kiosk off.
- With a fake clock: no input for 5 min → start menu visible, kiosk off.
- Settings: pick each theme and scheme → menu scene and `data-theme` / `data-scheme` update; restart → choices persist. Upload a photo → menu shows it; restart → still shown; "Use default" → default avatar.
- Play is unavailable while the Settings sheet is open; Settings cannot be opened while Locked.
- While locked: `win.close()` → window still exists; `app.quit()` → still running.
- While locked: Ctrl+R, F5, Ctrl+W, Ctrl+Q, F11, Ctrl+Plus, Alt, Tab, right-click, middle-click, wheel, Ctrl+wheel, mouse back/forward → still locked, URL unchanged, zoom = 1.
- Quit button (start menu footer) quits the app; a `quit` IPC sent while locked is refused by main.
- Renderer crash (`webContents.forcefullyCrashRenderer()`) → reloads, still kiosk.

**Web (Chromium)**: fullscreen + keyboard lock path; forced exit → next click re-enters, and the state is still Locked.

**Visual regression (`tests/visual/`)**: screenshots of the start menu and the settings sheet for 4 themes × 3 schemes, at 1366×768, 1920×1080, and 768×1024 portrait, with `prefers-reduced-motion: reduce` emulated (stable frames) and a fixed random seed. A small pixel threshold catches layout and contrast regressions.

### 13.3 Manual matrix on CachyOS
Run on **KDE Plasma Wayland** (default), **KDE X11**, and one tiling WM if used (e.g., Hyprland). For each: Super, Alt+Tab, Alt+F4, Meta+L, Ctrl+Alt+T, Ctrl+Esc, Ctrl+Alt+Del, Print, Meta+D, media/volume keys, and a 2-minute "mash everything with both palms" test. Do this with and without the KWin rule. Record the results in `docs/compat-matrix.md`.

### 13.4 Performance checks
- Chromium Performance panel: 60 s of mashing → no long tasks > 50 ms, no GC sawtooth.
- 30-minute soak test with a synthetic input generator (dev-only script) → flat heap, in **each** theme.
- Theme switch loop (100 switches) → heap returns to baseline (atlases released).
- Menu idle for 60 s → ambient 30 fps; game idle → rAF stopped.

---

## 14. Delivery phases

| Phase | Scope | Exit criteria |
|---|---|---|
| **0. Spikes (½–1 day)** | (a) Electron `navigator.keyboard.lock()` + kiosk on KDE Wayland: are Super/Alt+Tab inhibited? (b) KWin "Ignore global shortcuts" rule (c) English `speechSynthesis` voices in Electron on CachyOS (d) holding Esc in kiosk mode on KDE Wayland and X11: are repeat events and `keyup` delivered reliably for 10 s? | Written findings in `docs/spikes.md`; decide whether the KWin script is "recommended" or "required" |
| **1. Skeleton** | Repo, tsconfigs, lint, Vite, esbuild, Electron window with hardened prefs, `app://` protocol (privileged, storage works), CSP, logger, error hooks, bundled font | `pnpm dev:web` and `pnpm dev:desktop` show a placeholder start menu; lint and typecheck clean |
| **2. Core logic** | `EscHoldGate`, inactivity return, `AppController` FSM, `Shell` interface + both implementations, IPC contract + handlers, lockdown | Unit tests green; E2E Esc-hold, inactivity, and close-guard tests green |
| **3. Play engine + motion** | InputRouter, pools (entities + particles), Standard theme, `motion.ts` life cycle (enter / idle / exit), bursts, trails, combos, loop with idle sleep and ambient mode, canvas renderer + scene cache, palette tokens + generated CSS | Mash test at 60 fps; idle CPU ~0%; reduced-motion mode verified |
| **4. Audio** | AudioEngine (voice cap, buffer playback, ducking, ambient loop, synthesized fallback), Standard theme sounds, English-only Speech wrapper with detection | Sound latency within budget; no audio pile-up |
| **5. Start menu + Settings** | Start menu (§3.3) with avatar, title, Play, Settings, Quit, entrance/idle/transition animations; Settings sheet (§3.4); ProfileStore + image import + cropper; settings v1 (validated); Esc-hold ring; toasts; error panel | Visual tests pass; all §9 errors produce the listed feedback; keyboard-only and screen-reader pass on menu and settings |
| **6. Themes** | ThemeRegistry + lazy chunks + sprite atlas; Galaxy, Ocean & Beach, Mountain Farm packs (art, scene, behaviors, per-character sounds + ambient loops, cursors, peek-a-boo frames); Night variants; live thumbnails; Ragnar peek-a-boo | Each theme meets the §10 budgets; 12 theme × scheme combos reviewed on a real screen; art and sound license notes in `docs/assets.md` |
| **7. Linux packaging + hardening** | electron-builder (AppImage + pacman), fuses, `.desktop`, KWin rule script, kiosk-session docs | Installs with `pacman -U`, launches from the app menu, manual matrix passes |
| **8. Polish + docs** | Animation timing pass with a real toddler test session, app icon from the Ragnar avatar, README (incl. honest limitations), compat matrix | Final review checklist (§15) all ticked |

---

## 15. Final review checklist (maps to your "avoid" list)

Legend (updated in the Phase 8 session, 2026-12-09): `[x]` verified with evidence recorded in §16; `[~]` partly verified (the note says what is open); `[ ]` not yet checked as a whole. Phase 8 ticked what it could prove; **what stays `[~]` or `[ ]` needs a human** (the manual matrix, a real toddler, a low-end machine). The per-phase "§15 checks" in §16 list what each phase verified.

**Race conditions**
- [x] All lock/unlock goes through the FSM, with a single in-flight transition plus an epoch check against stale results. *(Code review 2026-12-09: `app-controller.ts` epoch token on every transition, stale results reconciled; unit tests green.)*
- [x] Buttons are disabled during transitions; FSM guards make repeat calls no-ops. *(`start-menu.ts` disables Play, Settings, avatar and Quit whenever the state is not Menu; FSM unit tests.)*
- [x] `AudioContext` resume and speech voice loading use memoized single promises. *(`#makeResume`, `Speech.detect()`.)*
- [x] Theme loading and photo import use memoized loads plus last-wins tokens; Settings and Play cannot be active at the same time. *(`registry.ts` `once()` + `#token`; `profile-editor.ts` `#token`; Play is disabled while the sheet is open.)*
- [x] Main-process lock/unlock is serialized; main holds its own authoritative lock state. *(`electron/lock-manager.ts` `#enqueue`, state set before/after the driver call, rollback on failure.)*
- [x] ESLint `no-floating-promises` / `no-misused-promises` pass with zero disables. *(0 `eslint-disable` in the repo, 2026-12-09.)*

**Security**
- [~] §8 checklist: fuses verified (read back + `pnpm test:packaged`, 2026-12-09); the web deployment's response headers are not applicable yet (no web host). Original item: §8 checklist complete; fuses verified (`npx @electron/fuses read --app release/linux-unpacked/ragnar-keyboard-smasher`).

**Silent failures**
- [~] Every `catch` calls `reportError` (lint rule or code review); global error hooks are installed in both processes; §9 matrix tested. *(Code review of all 55 `catch` blocks, 2026-12-09: 52 report, log or rethrow; 3 are deliberate validators that return the "invalid" verdict — `errors.ts` `describe()` fallback, `app-paths.ts` bad URI escape, `ipc.ts` `isTrustedUrl` unparseable URL — and the app:// handler logs everything except an expected ENOENT. Global hooks: `window` `error`/`unhandledrejection` in `errors.ts`, `uncaughtException`/`unhandledRejection` in `electron/main.ts`. No lint rule enforces it, and not every §9 row has its own test, so this stays `[~]`.)*

**Performance**
- [~] §10 budgets measured per theme (`docs/performance.md`, 2026-12-09: frame, idle, heap, switch times, chunk sizes) ; the 30-minute soak ran (Phase 8: frame times unchanged, idle 0, heap +1.4 MB in steps, flat at the end) and the Galaxy frame-count problem was found and fixed. **Still open:** a low-end iGPU, cold start with a populated profile, and "CSS animates only `transform`/`opacity`" is **not** strictly true: `box-shadow` on button hover, `background-color` on the scheme cross-fade (allowed by §3.7.2), `stroke-dashoffset` on the Esc ring, and `visibility` flips. Original item: §10 budgets measured and recorded **per theme**; there are no watchers or timers beyond the listed ones; zero allocations in the frame loop after warmup; CSS animates only `transform`/`opacity`.

**Duplicate functionality**
- [x] One input listener module, one exit gate, one state owner, one shell boundary, one error path, one config source, one theme registry, one color token table, one game engine for play / menu scene / thumbnails. A grep for `addEventListener('key` returns only `input-router.ts`.

**Design and motion**
- [~] Start menu matches §3.3 in all 12 theme × scheme combinations, at laptop, full-HD, and portrait sizes. *(72 visual baselines pass (`pnpm test:visual` 12/12 specs, 2026-12-09); whether they "match §3.3" is a human look at the screenshots.)*
- [~] Every animation in §3.7 has a stated job; with reduced motion, all motion is replaced by fades, and every input still gives visible feedback. *(Timing pass 2026-12-09: durations in `config.ts` and `motion.css` checked against the §3.7 tables; one fix (launch footer ended at 750 ms, budget 700). Reduced-motion paths are covered by Phase 3/5 E2E. No toddler session happened, so "feels right" is unverified.)*

**The strong requirement**
- [~] Desktop: no key, combination, mouse action, or window-manager close request leaves fullscreen or closes the app while locked. Only holding Esc for 10 s (or the no-input timeout) does (E2E + manual matrix). *(E2E 55/55 green incl. the real 10 s hold; **the manual matrix has not been run**, and on KDE Wayland Super/Alt+Tab/Ctrl+Alt+T need the KWin rule (spike). Not tickable until a human fills `docs/compat-matrix.md`.)*
- [~] Web: limitations are shown to the parent on the start menu, and a forced exit never unlocks the app logically. *(The note exists (`start-menu.ts`) and the logic is unit-tested with mocked APIs; there is no browser E2E.)*

---

## 16. Implementation log (where the code differs from this plan)

Kept up to date as phases land. Everything not listed here follows the plan.

### Phases 1 + 2 (done together; Phase 1 had not been built before Phase 2)

**Tooling**
- TypeScript is pinned to **6.0.3**: `typescript-eslint` 8.74 supports `<6.1`, and `latest` is 7.0.2.
- Run Node 24 for everything (`~/.local/share/nvm/v24.23.0/bin` in this environment; the login shell defaults to Node 18 without pnpm). `engines.node >= 24`.
- `pnpm typecheck` runs the three tsconfigs (`tsconfig.json` renderer, `tsconfig.electron.json` main/preload/vite/playwright config/electron unit tests, `tests/e2e/tsconfig.json`).
- Lint additions: `no-restricted-syntax` makes `addEventListener('key…')` an error outside `src/input/input-router.ts`; `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`eval`/`new Function` are errors. `unbound-method` is off for `tests/**` only. There are **zero** `eslint-disable` comments.
- CSP: one directive list in `shared/csp.ts`, two renderings. `CSP_META` (no `frame-ancestors`, which browsers ignore in a meta tag) goes into the built HTML; `CSP` (with it) is the header on every `app://` response, together with `nosniff`, `Referrer-Policy` and `Permissions-Policy`. The web deployment still has to send the header form itself.
- E2E launches the **built** app (`pnpm build` first), real kiosk, throwaway profile via `RAGNAR_USER_DATA` (honoured only when unpackaged). Time-dependent cases use Playwright's fake clock (`install` + `reload`, then `runFor` / `fastForward`); one 10 s hold runs in real time.

**Shell / FSM**
- `Shell` gained `queryLocked()` and `onSyntheticKey(cb)` (§6.4). `queryLocked` lets a renderer that reloaded after a crash **adopt** the lock main is still holding (`AppController.init()`, `Menu → Locked`), instead of showing a menu inside a kiosk. `onSyntheticKey` carries keys main swallowed (§7.2) so the Esc-hold gate still sees them as "other" input.
- New IPC channel `ragnar:get-lock-state` (`shared/ipc-contract.ts`).
- `AppController`: a transition that does not settle within `TRANSITION_TIMEOUT_MS = 5 s` is treated as failed (lock → Menu, unlock → stays Locked). That gives the epoch token a real job: a result that arrives after that is stale, is never applied, and `#reconcile` puts the platform back to match the state the UI is showing.
- `AppController.dispose()`, `WebShell.dispose()` exist for tests.
- The desktop shell does **not** call `navigator.keyboard.lock()`: the Phase 0 spike showed it does not stop Super/Alt+Tab/Ctrl+Alt+T on native Wayland with kiosk, and the KWin rule is required either way (`docs/spikes.md`).

**Main process**
- `LockManager` (`electron/lock-manager.ts`) is the authoritative lock state: `unlocked → locking → locked → unlocking`, one promise chain, idempotent, rollback on failure (a failed unlock stays `locked`). `unlocked` is false while any operation is queued, so a quit cannot slip in between a lock request and its start. Fullscreen/focus enforcement only applies while `locked`, so the expected `leave-full-screen` during an unlock is not undone.
- **Window close / `app.quit()` are refused while locked but allowed while fully unlocked** (the plan said "only from the quit IPC"). Without this the menu window could only be closed through the Quit button. OS shutdown and SIGTERM/SIGINT always quit. The `quit` IPC is still refused unless `LockManager.unlocked`.
- Kiosk = `setKiosk` + `setFullScreen` + `setAlwaysOnTop('screen-saver')`, then waits (≤ 1.5 s, logged if not confirmed) for the compositor's `enter-/leave-full-screen`.
- `setVisualZoomLevelLimits` runs on every `did-finish-load` (it throws before a frame exists). The window is shown on `ready-to-show` **or** `did-finish-load`, whichever comes first.
- `app.commandLine.appendSwitch('enable-speech-dispatcher')` is set (spike (c): without it Electron reports 0 voices; with it, 14,805). Picking one sensible English voice is still Phase 4.
- All permission requests are denied (`setPermissionRequestHandler` / `setPermissionCheckHandler`).

**Renderer**
- `ExitGuard` (`src/app/exit-guard.ts`) composes the Esc gate and the inactivity timer and calls `controller.returnToMenu()` for both. It starts/stops with the controller's state. While a hold is active it polls `gate.tick` on its **own** `requestAnimationFrame`. **Phase 3 must move this onto the game loop's frame callback** (inject `requestFrame`/`cancelFrame`), so there is exactly one rAF.
- `InputRouter` is the minimal Phase 2 version (swallow defaults while not in Menu; feed the guard; re-lock on gesture). Phase 3 adds Intent normalization on top. A mouse **move** counts as activity for the inactivity timer but does not cancel an Esc hold; key release is activity only.
- `src/ui/start-menu.ts` and the play screen are placeholders (Play, disabled Settings, Quit on desktop or the "use the desktop app" chip on web). `body[data-state]` mirrors the FSM state (used by the E2E tests; Phase 5 may style on it).
- `src/ui/toast.ts` is a minimal sink for `reportError`; `fatal` currently shows a toast (the full error panel is Phase 5).

### Phase 3 (play engine + motion)

**Status: done and verified on a real screen (2026-12-05).** `pnpm test:e2e` 16/16 (Esc hold on the shared loop, reduced-motion spec included), `pnpm test:perf` passed; nothing needed fixing. Numbers are in `docs/performance.md`: flood p95 0.6 ms (budget 6), mash p95 0.4 ms (budget 4), heap flat over the 90 s soak, idle 0 rAF callbacks. The glyph-sprite cache suggested for over-budget frames was **not needed** (not built). The 30-minute soak (`PERF_SOAK_S=1800`) and a low-end iGPU run are still open.

**§15 checks for Phase 3:** performance ✓ (measured; one rAF in `src/`; CSS animates `transform` only); duplicate functionality ✓ (grep: no `addEventListener('key` outside `input-router.ts`, one `requestAnimationFrame`); silent failures ✓ (every `catch` in `src/` calls `reportError` or logs; the loop catches a frame error and sleeps); reduced motion ✓ (E2E spec). Timers beyond the §10 list: the controller's 5 s transition timeout and the toast hide timer (both short-lived, not per input).

**What was added**
- `src/input/intent-queue.ts` (ring buffer of 64 preallocated intents; pointer moves coalesced in two fields) and the router's Intent normalization (`InputRouter` takes an optional `IntentSink { queue, wake }`). The router is still the only key listener (lint rule + grep). Intents are queued only while `Locked`.
- `src/game/`: `easing.ts`, `palette.ts`, `pool.ts`, `entity.ts`, `motion.ts` (`pose`, `ComboDetector`, ripple progress), `shapes.ts`, `game.ts`, `loop.ts`, `play-session.ts`. `src/render/`: `canvas-renderer.ts`, `scene-cache.ts`, `background.ts`. `src/themes/theme.ts` + `src/themes/standard/index.ts`. `src/core/reduced-motion.ts`.
- `palette.ts` is the colour source. `vite.config.ts` has a plugin that writes `src/styles/tokens.css` when Vite starts (dev and build; git- and prettier-ignored). `start-menu.ts` TITLE_COLORS reads `SCHEMES.bright`. The old CSS colour variables were removed from `main.css`.
- `ExitGuard` no longer schedules frames: it has `tick()`, which `PlaySession`'s frame callback calls while `guard.holding`. **There is exactly one `requestAnimationFrame` in `src/`** (`play-session.ts`). The loop never sleeps during a hold.
- `pnpm test:perf` (`playwright.perf.config.ts`, `tests/perf/perf.spec.ts`) and `tests/e2e/reduced-motion.spec.ts`.

**Deviations from the plan**
- **Entity storage is `MAX_ENTITIES + ENTITY_DYING_SLOTS (32)`**, not 80. The cap of 80 applies to *live* entities; a recycled one keeps its slot for its 150 ms fast exit, which needs somewhere to live. If even those are full, the oldest fast exit is dropped outright.
- **Particles use a ring (`RingPool`)**, which overwrites the oldest slot, instead of the free-list `Pool`; entities use `Pool`. Particle position/alpha are analytic in time (no per-frame integration).
- **Intent ring full → the new intent is dropped.** Of the ones queued, at most `MAX_SPAWNS_PER_FRAME` are processed per frame; the rest are discarded but still count as activity. Key *repeats* spawn but do not count toward combos (holding a key must not look like mashing). Esc taps spawn a shape; Esc repeats do not. Keys swallowed by Electron main (`onSyntheticKey`) also spawn a shape (§7.2).
- **No `visibilitychange` listener in the loop.** Browsers stop delivering rAF to hidden pages, and the dt clamp (50 ms) absorbs the gap. The router's existing `visibilitychange`/`blur` handlers still cancel an Esc hold.
- The loop catches an exception from a frame, logs it with `reportError`, and **sleeps** (the next input retries) rather than rescheduling, so a persistent bug cannot log at 60 Hz.
- **Draw order = spawn order** (`Game.drawList`, compacted in place on expiry), not re-sorted per frame.
- `ThemePack` has only what the engine needs now (characters, cursor, scene `buildStatic` / `drawBackground`). The `react()` hook, sounds, peek-a-boo frame, registry/lazy loading and sprite atlas stay in Phases 4 and 6. The scene's animated part is a single cached-string background fill (a 192-entry colour table per scheme, so no string is allocated per frame).
- **Ambient mode** exists in `Game` + `GameLoop` (director spawns a character every 2 s, 30 fps throttle, never sleeps) and is unit-tested, but **nothing mounts it yet**: the menu scene is Phase 5. `thumbnail` mode is Phase 6.
- **Scheme/theme cross-fade (300 ms) is not implemented**: `CanvasRenderer.setScheme()` switches immediately. It arrives with Settings (Phase 5), where something can actually change the scheme.
- Ripples (the Standard wheel effect) are a 4-slot list, rate-limited to one per 120 ms. Under reduced motion a ripple becomes a soft full-screen colour wash that fades in and out in place.
- Under reduced motion there are **no** bursts, trails, showers, drift, spin, squash or scene colour cycling; entities fade in/out at their spawn point; the cursor snaps and does not squish. Combos are off.
- The cursor is drawn on the canvas (a star in the accent colour), hidden until the first pointer event; `cursor: none` on the play screen.
- Palette tokens split the old single `--accent` use into `accent`, `onAccent`, `link`, `plate`, `onPlate`, `outline` so Night can meet WCAG AA (4.5:1) with a dark plate; the unit test checks 4 pairs in all 3 schemes. The 12 theme × scheme matrix needs Phase 6.
- Chosen accent colours differ from the old placeholder (`#d6244b` etc.) because white on `#ff4f6d` was only ~3.5:1.
- `document.fonts.load` for Fredoka runs at boot so canvas letters use the bundled face; a failure is logged only (§9).

**Measuring (see `docs/performance.md`)**: frame time is the duration of the app's own rAF callback (a test-only wrapper installed with `addInitScript`), heap and main-thread time come from CDP, idle is "rAF callbacks per second must be 0" plus Electron's per-process CPU. The 30-minute soak is parameterised (`PERF_SOAK_S`, default 90 s).

### Phase 4 (audio)

**Status:** code complete; `pnpm lint && pnpm typecheck && pnpm test` green (273 unit tests); `tests/e2e/audio.spec.ts` passes in the real app. **Stopped for review.**

**What was added**
- `src/audio/audio-engine.ts`: one `AudioContext` created at boot, `unlock()` = `once()` resume, called synchronously inside the Play click (`mountStartMenu`'s `onPlayGesture`). Voice cap `MAX_AUDIO_VOICES` with stealing (12 ms fade), `AudioBufferSourceNode` playback with ±8 % rate, shared echo + compressor created once, ambient loop on its own gain at 25 % that ducks on the audio clock (no timers), `setVolume` / `setMuted`, `loadTheme()` (last request wins, old buffers dropped, failed fetch/decode → logged, that character uses its tone), `statechange` → resume again on the next play. If the context cannot be created or started: one toast "Sound is unavailable.", then every play is a no-op.
- `src/audio/sound-profile.ts` (`SoundProfile`, `ThemeSounds`, note maths), `src/audio/speech.ts`, `src/audio/game-audio.ts` (the one place that maps game events to sound/speech).
- Game → audio goes through `src/game/game-events.ts`: `Game` takes an optional `onEvent`; it emits `letter` / `shape` / `combo` / `wheel` through one reused event object (no allocation), never in ambient mode, no combo event under reduced motion. Game code does not import audio.
- `ThemePack` gained `sounds` (file URLs) and `sound` (profile). **Standard is fully self-synthesized**: no audio files, so `docs/assets.md` just records that.
- `main.ts` wires it with defaults from `config.ts` (`DEFAULT_VOLUME` 0.7, sound on, say letters on) until Phase 5 supplies real settings.

**Deviations / decisions**
- **Letters are not random notes**: a letter or digit always plays the same pentatonic note (so "A" is always the same), instead of random pentatonic.
- **Spacing guard**: plays closer than 18 ms on the audio clock are dropped (`droppedPlays`), so a burst of 8 intents in one frame is one rattle, not eight clicks. Multi-note sounds (combo, ta-da) bypass it.
- **`latencyHint: 0`** (`AUDIO_LATENCY_HINT`): base latency 2.7 ms instead of 10.7 ms with `'interactive'`.
- **Electron starts the context `running`** (its autoplay policy), so the Play-click resume is only needed on the web build; both paths are unit-tested, the web one with a fake context only.
- If a resume fails the engine turns sound off for the session (one toast); it does not retry forever.
- **Speech voice pick** (`pickEnglishVoice`): `en-US` first, then the system default, then a plain name over a "+Variant"/"(…)" name, then local service, then shortest name, then alphabetical (deterministic). On this machine it picks **"English (America) espeak-ng"** out of 945 English voices. Speech is throttled to 250 ms, `cancel()` before each `speak`, one error log per session. `Speech.status` (`unknown | available{voice} | unavailable{note}`) plus `subscribe` is the state Settings reads; `SPEECH_UNAVAILABLE_NOTE` is the disabled-toggle text.
- The unit tests use a fake Web Audio context (`tests/unit/fake-audio.ts`); `tests/e2e/audio.spec.ts` checks the real thing (see `docs/performance.md`). **Not verified: that the speech is audible**, only that speech-dispatcher fires `start`/`end` for it. The first letters typed right after boot can be silent until the voice list has loaded (~1 s).
- **Requested during Phase 4: a game sound on/off toggle in Settings.** Added to the §3.4 table. Phase 5 wiring: `soundOn` → `engine.setMuted(!soundOn)` **and** the `prefs()` passed to `createGameAudio` (already honoured there); turning it off must also stop the ambient loop and `speech.cancel()`.

### Phase 5 (start menu + Settings)

**Status:** code complete. `pnpm lint && pnpm typecheck && pnpm test` green (348 unit tests). Visual baselines written (3 schemes × 3 viewports × menu/Settings, Standard only). The E2E suite ran once (30 of 33 passed, including every old Esc-hold / lock / audio test); the 3 failures were test or CSS-hit-target problems, fixed afterwards but **not re-run yet**, and the visual baselines must be regenerated once after those style tweaks (`pnpm test:visual --update-snapshots`). **Stopped for review.** Keyboard-only is automated (E2E). The screen-reader check is the accessibility tree through Playwright (roles, names, states, `inert`), not a real screen reader (Orca/NVDA): that still needs a manual pass.

**What was added**
- `src/core/settings.ts`: `SettingsV1` validated field by field, `SettingsStore` (sync read at boot, immediate `update` + listeners, 300 ms debounced write, `flush()` on Quit and `pagehide`, "Settings were reset" / "Settings couldn't be saved" toasts). The `DEFAULT_*` audio constants in `config.ts` are gone; `main.ts` reads settings.
- `src/profile/`: `ProfileStore` (IndexedDB `ragnar`/`profile`/`avatar`, one live object URL, in-memory fallback + "Photo couldn't be saved…" toast, last-wins), `image-import.ts` (size/MIME allow-list, EXIF-oriented decode, crop maths, 512×512 WebP re-encode with JPEG fallback), `default-avatar.svg`.
- `src/ui/`: `start-menu.ts`, `settings-sheet.ts`, `avatar-cropper.ts` (`<dialog>`), `profile-editor.ts` (shared by the camera badge and "Choose photo…"), `esc-indicator.ts`, `toast.ts`, `error-panel.ts`, `back-stack.ts`, `dom.ts`. Styles: `main.css`, `settings.css`, `motion.css`.
- **One canvas, one loop for menu and play**: `#game` is a fixed canvas behind the menu. `PlaySession` runs `Game` in `ambient` mode (30 fps) in Menu/Locking and `play` mode while Locked, stops while Unlocking and while the Settings sheet is open (`setPaused`). Still exactly one `requestAnimationFrame` in `src/`.
- **Scheme cross-fade** in `CanvasRenderer`: `setScheme` keeps the old frame as a bitmap and fades it out over `SCHEME_FADE_MS = 300` on top of the new colours; the loop stays awake until it ends; instant under reduced motion. The CSS side eases the custom-property-driven colours (`transition` on `html, body`; the title letters are `var(--cN)`).
- **Settings → audio** (`main.ts`): `volume` → `engine.setVolume` and `speech.setVolume`; **Game sound off or Mute → `engine.setMuted(true)`, ambient stopped, `speech.cancel()`, and `createGameAudio` gets `soundOn: false`** (no effects, no voice). **"Say letter names" only gates the voice**: with it off every effect still plays (unit + E2E tests). The toggle is disabled with `SPEECH_UNAVAILABLE_NOTE` and `aria-describedby` while `speech.status` is `unavailable`, and follows `speech.subscribe`; the stored preference is not overwritten. Releasing the volume slider plays theme character 0.
- Esc in the Menu: the router (still the only key listener) calls `BackStack.handle` (cropper first, then the sheet).
- §9 rows added in this phase: web fullscreen-rejected message (`WEB_LOCK_FAILED_MESSAGE`, chosen by `shell.kind`), Keyboard-Lock-unavailable note in the web chip, "tap anywhere" glow while `relockPending`, photo too large / wrong type / undecodable (inline), IndexedDB failure toast, corrupt settings toast, no-voices note, fatal panel.

**Deviations from the plan**
- **`muted: boolean` added to `SettingsV1`** (the plan's schema had none): "Mute remembers the last volume" is just a separate flag that keeps `volume`.
- **Theme cards**: only Standard is selectable; Galaxy / Ocean & Beach / Mountain Farm are shown disabled with "Coming soon" until Phase 6. The cards are not live thumbnails (that needs `thumbnail` mode, Phase 6): Standard shows three scheme-colour dots. A saved theme other than Standard falls back to Standard. "Play shows 'Loading theme…'" is not built (Standard is bundled, so Play is always ready).
- **Cropper has no key listeners** (the lint rule allows them only in the router): keyboard users get three range inputs (zoom, left–right, up–down); pointer users get drag, wheel and two-finger pinch.
- **The sheet covers the scene completely**, so the "scene updates live behind the sheet" cannot be seen; instead the loop is paused while the sheet is open, and the scheme cross-fade plays as the sheet slides away. The menu dim to 60 % is still applied (visible only mid-slide).
- **Profile-saved animation** is a halo spin + a scale/opacity pop, not a circular clip-path wipe (clip-path is not compositor-only, §3.7.1).
- **Not built**: "ambient characters speed up and scatter" on Play (§3.7.2); the menu/Play transition is the CSS zoom + fade only. Theme-card bounce and colour-chip pulse are one CSS keyframe on `:checked`.
- **CSS animation rule**: the Esc ring's fill drives `stroke-dashoffset` from JS (64 px SVG, paint only) and its drain is a 300 ms `stroke-dashoffset` transition: the one exception to "only transform/opacity" (it is information, not decoration, §3.7.3).
- **Extra timers**: the "tap twice" reset arms a 3 s timeout (`RESET_CONFIRM_MS`), and the settings write debounce is the §10 timer. Both short-lived.
- Fatal panel: `reportError(..., { fatal: true })` shows it; the only caller is a boot failure (`showBootFailure`, works with no controller). While not in Menu the Reload button is disabled and the panel says to hold Esc first, so errors never unlock.
- Not verifiable here: that the Standard sounds are "playful" and that speech is audible (by ear). Web-only paths (`WebShell` glow/chip/rejected fullscreen) are unit-tested with jsdom only; there is still no Chromium for Playwright web E2E.
- Visual tests run the built Electron app with CDP `Emulation.setDeviceMetricsOverride` for 1366×768, 1920×1080 and 768×1024, `prefers-reduced-motion: reduce`, a seeded `Math.random`, Playwright's fake clock and a stubbed English voice. Baselines are machine-specific (this Linux/Wayland GPU raster); `pnpm test:visual`.
- Standard sounds were made more playful on request (FM glockenspiel letters with a small upward bloop; bloop/boing/squeak/tok/whistle/boop shapes).

**§15 checks for Phase 5**
- Race conditions ✓ theme/photo: `ProfileEditor` and `ProfileStore.init/save` use last-wins tokens (unit-tested); Play is disabled and the menu `inert` while Settings is open; no new floating promises (lint, zero disables).
- Silent failures ✓ every new `catch` calls `reportError` or logs (grep); the §9 rows above each have a unit or E2E test (web-only ones unit only).
- Security ✓ no `innerHTML` (lint rule), text via `textContent`, per-element values via `style.setProperty`; photos: size + MIME allow-list, decode check, re-encode (E2E asserts the stored blob is a 512×512 WebP with no `Exif`/`GPS` bytes); stored settings validated.
- Duplicate functionality ✓ one key listener (router), one rAF, one canvas/engine for menu + play, one settings owner, one avatar owner.
- Performance: main chunk 19.6 KB gzip (budget 35), CSS 3.9 KB. Menu ambient CPU and frame time at 30 fps are **not measured yet**.
- Design/motion: menu and Settings reviewed in screenshots for Standard × 3 schemes × 3 viewports; the 12-combination review needs Phase 6.

### Phase 5 close-out (Step 0, Phase 6 session)
The user had **not** run `pnpm test:e2e` or `pnpm test:visual --update-snapshots` since Phase 5, so Phase 5 was **not fully closed** then (resolved in the Phase 7 session: E2E 55/55 and regenerated visual baselines, see "Phase 6 close-out"). The user confirmed by ear that the Standard sounds are fine and the speech is audible.

### Phase 6 (themes)

**Status: done and verified on a real screen (2026-12-09, Phase 7 session, Step 0).** `pnpm test:e2e` 55/55, `pnpm test:visual` 12 tests (72 screenshots) stable on two consecutive runs, `pnpm test:perf tests/perf/themes.spec.ts` both tests pass. Details in "Phase 6 close-out" below; numbers in `docs/performance.md`. One open item: Galaxy delivered about half the frames in the perf run.

**What was added**
- `src/themes/theme.ts` (`ThemePack`), `registry.ts` (`ThemeRegistry`: `once()`-memoized chunk imports, last-wins activation token, fallback to Standard + "That theme couldn't be loaded. Using Standard."; the registry owns the atlas and closes the old one only after `onChange` listeners have swapped), `sprite-atlas.ts` (SVG → `<img>` data URL → OffscreenCanvas → ImageBitmap at `min(dpr,2)×192`, idempotent `close()`).
- Packs `src/themes/{galaxy,ocean,farm}/` (`index, scene, sprites, sounds`): 7 / 8 / 8 characters + peek-a-boo frame, cursor, scene (animated parts via optional `drawAnimated`), night variants from palette tokens, new behaviours (orbit, rise, dash, swim, scuttle, pulse, hop, sway, roll), letter styles (fill / glow / bubble / sign), particle styles (confetti / stardust / bubble / petal), wheel effects (ripple / warp / swell / gust).
- `src/game/peekaboo.ts` (state machine, one slot, 20 s cooldown, after 15–40 inputs or a combo), `src/render/thumbnail.ts` + `src/ui/theme-thumbnails.ts` (live card thumbnails via Game `thumbnail` mode), `src/profile/avatar-bitmap.ts`, `src/audio/ambient.ts` (seamless synthesized beds).
- Settings: 4 enabled theme cards with live canvases; Play shows "Loading theme…" while a chunk loads. `main.ts` uses the registry; a scheme change re-activates the same pack to re-tint the atlas.
- Voice: teacher-style male voice preference (michael, adam, john, …), "A!" at pitch ≈0.8, rate ≈1.02, small jitter; `speakCheer` ("Wow!", "Yay!", "Great job!", …, "Peek-a-boo!") on combos, rate-limited to 1.5 s.
- Sizes (gzip): main 26.4 KB (budget 35); galaxy 1.8, ocean 2.4, farm 2.6, shared art 0.8 (budget 40 each); CSS 3.9 KB.

**Deviations from the plan**
- Sprites are TS SVG strings (`sprites.ts`), not `.svg` files; one body colour per character per scheme (the atlas is per scheme, ≈1.2 MB at dpr 1).
- Sounds are synthesized (no Opus files); ambient beds are rendered to an AudioBuffer at theme load. Recorded in `docs/assets.md`.
- The nebula is static; no scene `react()` hook and no theme-specific exit animations.
- The theme cross-fade reuses the scheme fade. `data-theme` is set at commit.
- A failed theme leaves the saved setting unchanged (retried next launch).
- The 12-combination WCAG test covers the UI pairs plus a letter-edge ≥ 3:1 test for the new themes (Standard exempt).
- Cheers follow the "Say letter names" toggle; effects stay independent. A combo that starts peek-a-boo emits only `peekaboo` (its cheer replaces the combo sound).
- Opening Settings preloads all theme chunks for the thumbnails (atlases closed right after drawing).
- No failed-chunk E2E (unit-tested only).
- **The voice could not be auditioned by the assistant**: the machine lists names like "English (America)+Michael espeak-ng"; whether it sounds teachery and cheerful is for the user to judge. Tune the `VOICE_*` constants in `config.ts`.

**§15 checks for Phase 6**
- Race conditions ✓ registry `once()` + last-wins token (unit-tested); thumbnails and avatar bitmap are last-wins; the atlas is closed only after listeners swap.
- Silent failures ✓ chunk failure → fallback + toast; atlas partial-failure cleanup.
- Duplicate functionality ✓ one registry, one palette source, one Game for play / menu / thumbnails.
- Performance: chunk sizes above; per-theme frame times, theme-switch times (≤100 ms cached / ≤400 ms first) and the 100-switch heap check are **specified in `tests/perf/themes.spec.ts` but not measured yet**.
- Design/motion: 12 combos reviewed offscreen for the 3 new themes; the real-screen visual run is pending.

### Phase 6 close-out (Step 0, Phase 7 session, 2026-12-09)

The assistant ran everything itself on the user's instruction (each run announced first). The voice review was "ok for now", then the user said the man's voice was **heavy and a bit creepy** (see "Voice" in the Phase 7 section).

**E2E.** First run 49/54: 5 failures, then 55/55 after fixes. None of the five was a Phase 6 app defect except the second row:

| Failure | Cause | Fix |
|---|---|---|
| Screen-reader test expected Galaxy `disabled` | Stale since Phase 6 enabled the cards | Expects enabled |
| Screen-reader test expected Play absent from the role tree while Settings is open | Playwright's `getByRole` does not honour `inert` | Asserts `#menu` has `inert` |
| Settings did not persist across a restart | Chromium writes `localStorage` lazily and the fixture ends the app with SIGKILL, so the last write was lost | `Launched.dispose()` calls `session.defaultSession.flushStorageData()` first. **App note:** a hard crash or kill can lose settings changed in the last seconds; a normal quit flushes |
| "each theme" test expected `standard` last | The loop ends on `farm` | Expects `farm` |
| "restart" / thumbnails: `check({force:true})` "outside of the viewport" (intermittent, a different test each run) | Hidden radios have no reliable on-screen click point | A `pick()` helper clicks the input through the DOM |
| Real-time 10 s Esc hold left the app Locked (first run only) | **Not reproduced**: it passed in the next two full runs (and every fake-clock hold passed throughout). Code reading found no cause (the loop is kept awake by `guard.holding`). Treat as a possible flake of a real 13 s wall-clock test on a shared desktop (a blur cancels a hold by design) and watch it | none |

Also fixed because they asserted the old heavy voice: four "Peek-a-boo" tests (`pitch < 1` → `1 ≤ pitch ≤ 1.35`).

**Visual.** Baselines written (4 themes × 3 schemes × 3 viewports × menu/Settings = 72). The verify run initially failed 6/12 for two reasons: (1) **a real regression from the new `voice` field**: settings saved without it were reported as damaged and showed the "Settings were reset" toast in the menu screenshots (fixed: `pick(..., addedLater)` treats a *missing* new field as normal, an *invalid* one still as damage, unit-tested); (2) the ambient characters' positions depend on when the theme chunk finished loading (real time), so the first menu shot differs by 1–2 % of pixels (the menu shot now allows `maxDiffPixelRatio: 0.04`; the Settings shots keep the strict 0.002 and are deterministic). Baselines were regenerated and then passed twice in a row.

**Perf.** The per-theme test passed; the theme-switch test timed out because of a bug in the Phase 6 spec (`choose()` waited for a `data-theme` change when the theme was already active). Fixed (resolves 0 ms when already active), re-run passes. All numbers in `docs/performance.md`. **Open: Galaxy rAF callback count is about half of the others** (see there).

### Phase 7 (Linux packaging + hardening)

**Status:** code complete; `pnpm lint && pnpm typecheck && pnpm test` green (493 unit tests); `pnpm test:e2e` 55/55; `pnpm test:packaged` 3/3. **The Phase 7 exit criteria are NOT met yet:** `pacman -U` needs root (not run), launching from the app menu and the manual matrix are human steps (`docs/compat-matrix.md`, status NOT RUN). **Stopped for review.**

**What was added**
- `electron-builder.yml` (AppImage + pacman + dir, `build/icons`, category Education, `StartupWMClass`, `syncDesktopName`), `pnpm dist:linux`. Both artifacts built (125.8 MB / 119.9 MB). The pacman `.INSTALL` creates `/usr/bin/ragnar-keyboard-smasher`.
- **Fuses** via electron-builder's built-in `electronFuses` (no `scripts/set-fuses.cjs` afterPack as §12.4 sketched): RunAsNode, NodeCliInspectArguments, NodeOptionsEnvironmentVariable off; OnlyLoadAppFromAsar, EmbeddedAsarIntegrityValidation (Linux: not enforced by Electron), cookie encryption on; GrantFileProtocolExtraPrivileges off. Read back with `electron-fuses read` and asserted in `tests/packaged/packaged.spec.ts`.
- `pnpm test:packaged` (`playwright.packaged.config.ts`): fuses, asar-only, and the packaged binary boots to `app://bundle/index.html` with the menu and `ragnarShell`, no Node in the page. Playwright's Electron driver cannot drive a fuse-hardened binary (it needs `--inspect`), so it attaches over CDP; a packaged app ignores `RAGNAR_USER_DATA` (by design), so the test uses `--user-data-dir`.
- `scripts/kde-lock-rule.fish`: `--dry-run`, `--yes`, `--status`, `--remove`, `--no-reload`; one rule with a fixed id, idempotent, leaves other rules alone, keys as verified in the spike (`disableglobalshortcuts`, `...rule=2`, `wmclass`, `wmclassmatch=1`, `[General] Order`). Tested against a temporary `XDG_CONFIG_HOME` (apply, apply again, status, remove, remove again, unknown option); **not applied to the real `kwinrulesrc`** (it is the user's opt-in).
- `scripts/kiosk-session/` (`cage` session script + `.desktop`), `packaging/linux/ragnar-keyboard-smasher.desktop` (for the AppImage), `docs/linux-setup.md`, `docs/compat-matrix.md`.
- App icon: the default avatar rendered to `build/icons/` (placeholder until Phase 8's final art).

**Deviations from the plan**
- Icons are in `build/icons/` (electron-builder's resource dir), not `public/icons/`, so they are not copied into the web bundle.
- **pacman `depends` are overridden** to the libraries the bundled Electron needs (`gtk3 nss alsa-lib libxss libxtst libnotify xdg-utils at-spi2-core`). electron-builder's default adds system-Chromium packages (`ffmpeg`, `re2`, `snappy`, `libvpx`, …) that a bundled Electron does not use. `speech-dispatcher` / `espeak-ng` stay optional (documented).
- `package.json` gained `description`, `desktopName` and an `author` with the **placeholder** `noreply@ragnar-keyboard-smasher.invalid` (fpm requires one; the user's address was deliberately not used). Change it before publishing.
- `.PKGINFO` has `license = unknown`: no licence has been chosen.
- The `kde-lock-rule` script does not use the plan's `qdbus6`-only reload unconditionally: it reloads when `qdbus6` works and otherwise prints the command.
- The kiosk session is documented and syntax-checked only: `cage` is not installed here.

**Voice (requested during this session)**
- *Problem:* the man's voice was "heavy and a bit creepy": pitch ×0.8 on the deep `+Michael` variant.
- `VOICE_PROFILES` in `config.ts` replaces the single `VOICE_*` constants. **Man**: pitch ×1.1 (±0.05), rate ×0.92, cheers ×1.2, preferring `+john`, `+ed`, `+adam`, … and putting `Michael`/`Mike`/`robert`/`david` last (checked against the espeak variant files: `ed` 90–145, `john` 82–118 and no roughness vs `Michael` 75–125). **Woman**: pitch ×1.12, rate ×0.82 (slow, clear), cheers ×1.25, preferring `+steph`, `+steph2/3`, `+f5` (clean, no roughness), then `f2/f4/f3/f1`, `linda`, `annie`.
- New setting `voice: 'man' | 'woman'` (default man): two chips in Settings → Sound → Voice, saved, validated; `Speech.setVoice()` re-picks at once; changing it plays a short sample (`Speech.preview()`); disabled with the no-voices note when none exist. Variant matching now accepts digits (`+f5`, `+steph2`).
- **Unverified:** how the new voices *sound*. The assistant cannot listen. These are espeak-ng voices; "gentle and teacherly for under-5s" is limited by the synthesizer, and the user must judge by ear. If it is still not right, the next levers are: lower `rate` further, try `linda`/`annie`, or a neural TTS (not offline-friendly, so not in v1's scope). The `+variant` names espeak-ng reports depend on the machine; the picker falls back to the plain en-US voice if none of the listed ones exist.
- Tests: `tests/unit/voice.test.ts` (both profiles, variant order, switching, preview), settings validation, and an E2E that chooses Woman in Settings and checks a `+steph/f…` voice and a raised pitch.

**§15 checks for Phase 7**
- Security ✓ fuses verified (CLI and test); the packaged page has no `require`; no new IPC.
- Silent failures ✓ the script exits non-zero with a message for a missing tool or an unknown option; nothing is written without confirmation (or `--yes`).
- Race conditions: no change.
- Duplicate functionality ✓ the fuse flipping lives in one place (`electron-builder.yml`); one key listener (lint rule), one rAF in `src/`, zero `eslint-disable`, zero `innerHTML`/`eval`.

### Phase 8 (polish + docs, 2026-12-09)

**Status:** everything except the human steps is done; `pnpm lint && pnpm typecheck && pnpm test` green (493 unit tests), `pnpm test:e2e` 55/55 (see the Esc-hold note), `pnpm test:visual` 12/12, `pnpm test:packaged` 3/3, 30-minute soak passed. **The Phase 7 manual results were not supplied before this session ended, so `docs/compat-matrix.md` is still NOT RUN and the strong-requirement box stays unticked.** Stopped for review.

**Galaxy half frame rate: found and fixed** (numbers in `docs/performance.md`). Cause: the Galaxy letter glow drew `strokeText` at 38 + 12 units per letter per frame; the GPU path, not our JS, was the bottleneck, so frame-time stats looked fine while rAF callbacks halved (37 vs 69/s). Fix: a cached radial-glow image per colour (`#glow`), one `drawImage` per letter. After: Galaxy 70/s = Standard 70/s, ocean 74/s. New diagnostic `tests/perf/fps.spec.ts`. **Look change:** the glow is a soft disc, not an outline-following halo; not compared by screenshot; a human should look at Galaxy letters.

**Animation timing pass** (code review against §3.7, no toddler test session was possible): all durations match the spec tables except the launch footer, which finished at 750 ms (spec ≤ 700): its delay is now 400 ms. Left as is: the CSS transitions listed in §15 that are not `transform`/`opacity`.

**App icon:** `build/icons/ragnar-keyboard-smasher.svg` is the Ragnar avatar zoomed on the helmet and face on a rounded square with transparent corners; `scripts/make-icons.sh` regenerates `build/icons/{32,64,128,256,512}` PNGs. Checked at 256 px by eye; the app-menu rendering is part of the human Phase 7 check.

**README.md** with the honest limitations (what cannot be blocked; the web build is best-effort; espeak-ng is robotic; one tested machine). **Licence: MIT** (`LICENSE`, `"license": "MIT"`; the pacman package now says `license = MIT`; the font stays SIL OFL, recorded in `docs/assets.md`). **Author:** the placeholder email is gone; `package.json` has `"author": "Ragnar the Keyboard Smasher contributors"` (no email, the user's choice) and the pacman maintainer is set by `linux.maintainer` in `electron-builder.yml` because electron-builder refuses to build without one. Note: the package metadata carries `url = https://github.com/handraromel/ragnar-keyboard-smasher` taken from the repo's `origin` remote; remove the remote or set `homepage` if that is not wanted.

**Esc-hold E2E (real time) failed in the full run.** It was the flake first seen in Phase 6, and it is now explained: **real key presses on the machine during the 13 s window** (the test run on a shared desktop). Instrumented, five runs in a row all failed with Meta/Tab/A/S/D/F/CapsLock keydowns logged at human cadence; a run with a quiet keyboard passed. The gate behaves as designed (any other key cancels a hold). The test now reports the events it saw and says to keep hands off the keyboard. Not an app defect, but it does mean E2E runs need an idle keyboard.

**Soak:** `perf.spec.ts` now sets its own timeout (`300 s + PERF_SOAK_S`); the config's 5 min would have killed a 30-minute run. Result: frame times unchanged, idle 0, heap 3.34 → 4.75 MB in steps (not perfectly flat, see `docs/performance.md`).

**§15** updated: ticked the five race-condition items from code review, kept the rest `[~]` with the reason; nothing was ticked without evidence.

### Not covered yet
- The manual screen-reader pass (Orca) and a by-ear review of the Standard sounds.
- Web E2E (needs `pnpm exec playwright install chromium`; `WebShell` is unit-tested with a mocked Fullscreen/Keyboard Lock API only).
- Phase 7 leftovers for a human: `sudo pacman -U` and launching from the app menu; running `scripts/kde-lock-rule.fish` for real; the manual matrix (`docs/compat-matrix.md`); the cage kiosk session; hearing the new voices.
- A low-end iGPU, cold start with a populated profile, a heap-profile diff for the 1.4 MB soak creep, a toddler test session for the animation feel, a by-eye check of the new Galaxy letter glow, and a web E2E.
