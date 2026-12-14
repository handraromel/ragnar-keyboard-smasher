# Asset licenses

Every bundled asset is recorded here with its source and license (plan §3.5, §6.8).

| Asset | Source | License | Notes |
|---|---|---|---|
| `public/fonts/fredoka.woff2` | `@fontsource/fredoka` 5.3.0 (`files/fredoka-latin-700-normal.woff2`) | SIL OFL 1.1 (`public/fonts/OFL.txt`) | Latin subset, weight 700, ~16 KB. Bundled locally; no font CDN. |
| `build/icons/ragnar-keyboard-smasher.svg`, `build/icons/*.png` | Derived from `src/profile/default-avatar.svg`: the avatar zoomed on the helmet and face, on a rounded square with transparent corners. PNGs (32/64/128/256/512 px) rendered by `scripts/make-icons.sh` (`rsvg-convert`) | Original work of this repo | The final app icon (Phase 8). Edit the SVG, then run the script. |
| `src/profile/default-avatar.svg` | Drawn for this repo (a toddler in a little horned helmet) | Original work of this repo | The default profile picture and the source of the app icon. Kept as the final art for v1: any replacement must stay an original SVG. |

## Sounds

| Asset | Source | License | Notes |
|---|---|---|---|
| Standard theme: all effects, letter notes, combo arpeggio, ta-da, wheel sound | Self-synthesized at runtime from `SoundProfile` recipes in `src/themes/standard/sounds.ts` (oscillators + envelopes) | Original work of this repo; no third-party samples | No audio files are shipped for Standard. No audio files are shipped. |
| Galaxy, Ocean & Beach, Mountain Farm: per-character sounds, wheel sounds | Self-synthesized from `SoundProfile` recipes in `src/themes/{galaxy,ocean,farm}/sounds.ts` | Original work of this repo; no third-party samples | Farm swaps in night crickets via `soundsFor`. |
| Ambient beds (galaxy twinkles, ocean waves, farm birds, night crickets) | Rendered at theme load by `src/audio/ambient.ts` from `AmbientRecipe` data (seeded noise + oscillators, seamless loop) | Original work of this repo | No files shipped. |

## Art

| Asset | Source | License | Notes |
|---|---|---|---|
| Galaxy, Ocean & Beach, Mountain Farm characters (`src/themes/{galaxy,ocean,farm}/art/*.svg`) | [Noto Emoji](https://github.com/googlefonts/noto-emoji) by Google, `2D/svg/` on `main`, fetched 2026-12-14 | Apache 2.0 (`src/themes/LICENSE-noto-emoji.txt`) | **Modified:** optimized with svgo, re-framed to a 100×100 viewBox; fish, turtle and tractor mirrored. Code points are listed below. |
| Starfish, beach ball, peek-a-boo frames, cursors' frames, scenes, Standard shape faces | Drawn for this repo (`sprites.ts`, `scene.ts`, `game/shapes.ts`) | Original work of this repo | No third-party artwork. |

Noto Emoji code points: galaxy `planet` 1F30D, `ringed` 1FA90, `star` 1F31F, `moon` 1F31C, `rocket` 1F680, `comet` 2604, `alien` 1F6F8; ocean `fish` 1F420, `crab` 1F980, `shell` 1F41A, `jellyfish` 1FABC, `whale` 1F433, `turtle` 1F422; farm `cow` 1F42E, `sheep` 1F411, `chicken` 1F425, `pig` 1F437, `tractor` 1F69C, `sunflower` 1F33B, `apple` 1F34E, `duck` 1F986.
