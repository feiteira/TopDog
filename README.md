# TopDog — 1998 DOS game, playable in the browser

A faithful, self-contained HTML5 port of **TopDog**, the 1998 DOS/Delphi game by
ZLFF / ASD. The playable build is a single file, [`index.html`](index.html),
generated from the original `.CFG`, `.L` map and `.IMG` sprite files preserved
in [`legacy/`](legacy/).

No server, network connection or installation is required: **double-click
`index.html`** (or open it via `file://`) and pick a campaign.

**Play online (GitHub Pages):** [Classic TopDog](https://feiteira.github.io/TopDog/) ·
[TopDog 2 — Nightfall remaster](https://feiteira.github.io/TopDog/topdog2.html)

A second, self-contained build, [`topdog2.html`](topdog2.html), is an optional
**TopDog 2 “Nightfall” remaster**: 640×400 framebuffer, 32×32 sprites upscaled
from the same artwork, smooth continuous movement and instant page warps. It
keeps the original campaigns, maps and rules; see
[TopDog 2 — Nightfall remaster](#topdog-2--nightfall-remaster). The classic
`index.html` and its tests and screenshots are unchanged.

![TopDog menu](screenshots/01-menu-desktop.png)

## Play

- **Campaigns:** five four-screen campaigns — *Feiteira*, *SILVIA*, *SILVIA2*,
  *SILVIA3* and *SILVIA4*. Clear every enemy on a screen and leave through the
  right-hand exit (walk to column 20 and press right). Screen 4 has no exit:
  defeating every enemy there, including the boss, wins the campaign.
- **Objective:** keep Energy above zero, spend ammo wisely and collect pickups
  (points, ammo, +5 Energy) along the way. Weapon 2 is the dependable boss
  finisher; Weapon 3 (laser) halves a healthy target's HP but is weak against
  small enemies.
- **Menu:** hover or keyboard-focus a campaign card to preview its first screen.
  `Pause` / `Esc` freezes the action and offers Resume, Restart, Abandon and
  Choose campaign. Losing offers *Try again*; winning offers *Next campaign*
  (when another campaign exists) and *Play again*.

### Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Turn / walk | `←` `→` (first press turns, then walks; hold to repeat) | ◀ ▶ |
| Jump up to 2 tiles | `Space` | JUMP 2 |
| Jump up to 1 tile | `Enter` | JUMP 1 |
| Fire weapon 1 (pistol) | `A` | A · Pistol |
| Fire weapon 2 (shotgun) | `S` | S · Shotgun |
| Fire weapon 3 (laser) | `D` | D · Laser |
| Pause / resume | `Esc` | sidebar Pause button |

Touch controls appear on narrow or coarse-pointer screens (the game is laid out
for phones such as 390×844 without horizontal scrolling). While airborne you can
steer once per row and fire once; walls block bullets, including enemy bullets —
which can also damage other enemies (an original rule).

## Campaigns

All five campaigns come from the legacy configuration files and keep their
original maps, sprite assignments, weapon images and stats. Enemy tiles `2`–`4`
are regular enemies (tiers 1–3) and tiles `5`–`7` are bosses (tiers 1–3).

| Campaign | Author | Screens | Enemies | Pickups | Start ammo (1/2/3) | Enemy HP (tiers 1/2/3) | Boss HP (tiers 1/2/3) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Feiteira | ASD | 4 | 4 | 6 | 10 / 2 / 0 | 50 / 50 / 50 | 200 / 200 / 4000 | The original campaign |
| SILVIA | SILVIA FEITEIRINHA | 4 | 4 | 6 | 10 / 2 / 0 | 50 / 50 / 50 | 200 / 200 / 4000 | |
| SILVIA2 | SILVIA FEITEIRINHA | 4 | 7 | 8 | 10 / 2 / 0 | 50 / 50 / 50 | 200 / 200 / 4000 | Map accessibility patch on screen 4 (below) |
| SILVIA3 | SILVIA FEITEIRINHA | 4 | 9 | 6 | 10 / 2 / 0 | 50 / 50 / 50 | 200 / 200 / 4000 | |
| SILVIA4 | SILVIA FEITEIRINHA | 4 | 11 | 9 | 23 / 3 / 1 | 50 / 90 / 120 | 200 / 550 / 4000 | Hard mode |

### SILVIA2 accessibility patch

In the original `SILVIA2` screen 4 map, the chamber holding Boss 1 at `(17,7)`
is sealed behind walls with no reachable opening, so the screen cannot be
completed. The build opens three wall cells — `(13,5)`, `(14,5)` and `(15,5)` —
so the chamber can be entered from row 5 and the boss defeated. This is the
only map edit in the project. It is applied in [`tools/build.py`](tools/build.py)
(`MAP_PATCHES`), recorded in the embedded data as
`campaigns[2].patches`, and surfaced in the SILVIA2 campaign card ("accessible
fix"). Every other map is byte-for-byte identical to the original `.L` files.

### Fidelity notes

- **Rendering:** 320×200 canvas, integer-scaled and pixelated; sprites are
  decoded from the raw 16×16 column-major `.IMG` files with colour index `0`
  transparent, and drawn with their natural (right-facing) orientation. The map
  grid, tile images (floor, walls, tube tops, bricks), HUD bars and pickups match
  the original data.
- **Palette:** the default is the authentic VGA BIOS palette. The *Palette*
  button in the header switches to an alternate 6×6×6 "Paint" palette (EGA
  0–15 + colour cube + greys) for comparison; this is the only visual deviation
  and is off by default.
- **Loop and timings:** driven by `requestAnimationFrame` at the original 60 Hz
  tick rate. Walking takes 8 ticks per cell, jumps/falls 17 ticks per row,
  bullets travel 1 pixel per tick (16 ticks per cell), and screen fades take 14
  ticks out and 14 ticks in. The menu is live ("attract mode") and previews the
  highlighted campaign.
- **Combat and rules:** one player bullet in flight at a time; each enemy fires
  when the player shares its row and it has no bullet active; bullets resolve
  on the cell they enter; enemy bullets hurt other enemies; pickups are
  collected on contact and clamped at 200; losing takes precedence if the last
  enemy and the player fall together on the final screen.
- **RNG fix:** damage adds a random roll of 0–4. The port computes
  `clamp(Math.floor(rng() * 5), 0, 4)` so a boundary random value of `1` cannot
  produce a +5 roll. This is the only change to combat numbers.
- **Sound:** the original has only a few PC-speaker `Sound()` blips. The port
  adds a small optional WebAudio synth for shooting, hits, pickups, jumps and
  results (header *Sound: On/Off*), starts only after a user gesture and uses no
  external audio files. Everything is silent on browsers without WebAudio.
- **TopDog 2 editor:** [`legacy/topdog2`](legacy/topdog2) is an unfinished level
  editor and is left untouched. The classic port follows the shipped `DOG.EXE` /
  `DOG.PAS` / `PROCFILE.PAS` behaviour; the optional
  [`topdog2.html`](#topdog-2--nightfall-remaster) remaster uses its `BKCEU.BK`
  backdrop.

## TopDog 2 — Nightfall remaster (`topdog2.html`)

An improved, self-contained variant inspired by the unfinished
[`legacy/topdog2`](legacy/topdog2) editor. It keeps the original game as its
foundation — the same five campaigns, maps, pickups, weapons, enemy rules, HUD
layout and the SILVIA2 accessibility patch — and changes presentation and
movement:

![TopDog 2 menu](screenshots/topdog2/01-menu-desktop.png)

- **Higher-resolution sprites (same art):** internal resolution is **640×400**
  (playfield 640×320 = 20×10 cells of 32 px, plus an 80 px HUD band). Every
  original 16×16 sprite, weapon and tile is upscaled to **32×32** with a
  Scale2x/EPX pass over palette indices — transparency preserved, no art
  replaced — with prebuilt normal, white hit-flash and horizontally flipped
  canvases in both VGA BIOS and Paint palettes. The HUD is the classic
  `MenuBaixo` layout at exactly 2× scale (white separator at y=320, pickup
  icons, green floor y=360..400, ammo/energy bars on the classic ×2
  coordinates).
- **TopDog 2 backdrop:** the editor's `BKCEU.BK` 320×200 night image is decoded
  with the BIOS palette and drawn 2× behind empty playfield cells under a light
  night veil; the HUD band stays opaque on top.
- **No tile hops when moving:** continuous floating-point horizontal velocity
  and gravity replace the tile-by-tile walk. Run speed is 4 px/tick with
  acceleration 0.7 and deceleration 0.95 on the ground (air acceleration 0.5,
  air deceleration 0.22); gravity is 0.3 px/tick² with a 7.5 px/tick terminal
  fall speed. Jumps remain one-or-two-tile vertical jumps (blocked/capped by
  ceilings) with a 12-tick ease-out rise per tile, a short apex hold for
  steering onto ledges, 5 ticks of coyote time and an 8-tick jump buffer. Jump
  keys do not auto-repeat; launch and landing spawn dust and sounds.
- **Air control and firing:** full left/right steering while airborne, and
  weapons can be fired in mid-air.
- **Pages, not screens:** crossing the right playfield edge warps instantly to
  the next page on the same tick — no fade-out/fade-in, no `transition` phase.
  Feet height, facing, running velocity and fall momentum are preserved, stale
  bullets are cleared, entry overlap is depenetrated, and a brief cyan edge
  flash with particles marks arrival. The last page's right edge is a solid
  wall.
- **Effects:** deterministic 60 Hz particle system (muzzle flash, hit sparks,
  enemy death bursts, pickup sparkles, run/landing dust, warp flash), damage
  vignette, enemy hit flashes, bullet trails and run bob, all clipped to the
  playfield.
- **Preserved rules:** one player bullet in flight; player bullets travel
  3.5 px/tick and enemy bullets a slower 2.5 px/tick (150 px/s); bullets use
  continuous pixel collision and die on walls; enemies fire whenever they share
  the player's row and have no active bullet (classic no-cooldown rule); enemy
  bullets can hurt other enemies; pickups clamp stats at 200; damage rolls use
  the clamped `rng5()` (`type1 = 20+r`, `type2 = 50+r`,
  `type3 = floor(hp/2)-10-r`); Energy below 1 loses after bullet resolution;
  dead enemy map cells are cleared; the last page wins when every enemy is
  gone. Campaigns start immediately on the floor in column 1 with no fade.
  UI copy says “Page” instead of “Screen”.
- **Controls and chrome:** same keyboard layout as the classic port (`←`/`→`
  run, `Space` jump 2, `Enter` jump 1, `A`/`S`/`D` fire 1/2/3, `Esc`
  pause/resume), the same seven-button touch bar on mobile, plus a *Classic '98*
  header link back to `index.html`, palette toggle and sound toggle. All sound
  is synthesized locally; the page makes no network requests.

## Project layout

```
index.html              classic generated, self-contained playable build (do not edit by hand)
topdog2.html            TopDog 2 remaster build (generated, self-contained; do not edit by hand)
src/
  template.html         classic page skeleton, controls legend, touch buttons
  style.css             responsive cabinet / sidebar / overlay styling
  game.js               classic engine: data decoding, rendering, loop, input, UI, debug API
  template2.html        TopDog 2 page skeleton (640×400 canvas, mission panels, touch controls)
  style2.css            Nightfall theme layered over style.css
  game2.js              TopDog 2 engine: 2× sprite bank, smooth movement, warps, FX, debug API
  palette_bios.json     VGA BIOS palette (256 RGB triplets)
tools/
  build.py              parses legacy CFG/IMG/maps, applies SILVIA2 patch, inlines classic build
  build2.py             builds topdog2.html from the same legacy data + TopDog 2 sources
  screenshots.js        regenerates classic screenshots/ via headless Chrome
  screenshots2.js       regenerates TopDog 2 screenshots in screenshots/topdog2/
tests/
  run-tests.js          14 classic headless-browser end-to-end tests (playwright-core)
  run-tests2.js         21 TopDog 2 headless-browser end-to-end tests (playwright-core)
screenshots/            classic evidence captures: menu, gameplay, pause, win, lose, palette, mobile
  topdog2/              TopDog 2 evidence captures: menu, action, page warp, pause, win, lose, paint, mobile
legacy/                 original DOS game files and sources (untouched)
package.json            npm scripts: build, build2, test, test2, screenshots, screenshots2
```

## Build

Requires Python 3.9+ (standard library only).

```sh
python3 tools/build.py
# or: npm run build

python3 tools/build2.py
# or: npm run build2
```

`tools/build.py` reads `legacy/TopDog/TopDog/{Feiteira,SILVIA,SILVIA2,SILVIA3,SILVIA4}.CFG`,
their `.L` maps and referenced `.IMG` files, applies the SILVIA2 patch, and
writes the complete `index.html` (~115 KB) with CSS, JS, palette, sprites and
maps inlined. It refuses any `Level.*` screen reference outside 1–27. The page
makes no network requests.

`tools/build2.py` reads the same legacy files plus `BKCEU.BK` from
`legacy/topdog2`, applies the same SILVIA2 patch, and combines
`src/template2.html`, `src/style.css` + `src/style2.css` and
`src/game2.js` into `topdog2.html` (~148 KB, 5 campaigns, 33 sprites, 1.7 KB
backdrop PNG). It does not modify `index.html`.

## Tests

`tests/run-tests.js` loads `index.html` from `file://` in headless Chrome via
`playwright-core` (no bundled browser download; it uses your installed Chrome
or Chromium) and drives the deterministic test API, checking for console/page
errors throughout.

```sh
npm install            # installs playwright-core only
npm test               # or: node tests/run-tests.js
# custom browser binary:
CHROME_PATH=/path/to/chrome npm test
```

If `playwright-core` is installed elsewhere, point `NODE_PATH` at it instead
of running `npm install`, e.g. `NODE_PATH=/path/to/node_modules npm test`.

The 14 tests cover:

1. Offline load, page metadata, five campaigns, SILVIA2 patch record, desktop
   touch controls hidden, menu preview renders.
2. Campaign card hover/focus previews and metadata text.
3. Clicking a campaign: 14-tick fade-in, 136-tick intro drop, HUD sync.
4. Movement: turning, walking, wall blocking, jump 1 / jump 2 arcs, air
   steering, landing on and dropping off wall tops, left-edge blocking.
5. Exit transition: fade-out/in timing, ignored input during transitions,
   entry row, wall shield, wall-top pickup, falling into the next screen.
6. Pickups: +50 points, +20 ammo, +5 Energy, 200 caps, single collection.
7. Firing: ammo use, RNG clamping with `rng() === 1`, bullet flight timing,
   kills, tile clearing, one-bullet-at-a-time rule, empty-weapon no-op.
8. Enemies only fire on the player's row; walls absorb bullets.
9. Enemy cadence, losing at 0 Energy, lose overlay, frozen result, *Try again*.
10. Full win flow across four screens, no exit on the final screen, boss check,
    victory overlay, *Play again* and *Next campaign*.
11. Pause / resume / restart / abandon / back-to-menu flows and button states.
12. Palette toggle re-renders the canvas in both menu and gameplay.
13. Sound toggle label/aria state and muted play without errors.
14. Mobile 390×844 layout (no horizontal overflow, touch bar visible in play,
    one-row 7 buttons, taps and holds walk, jump and fire).

### Debug API

`window.TopDog` exposes `getState()`, campaign metadata and a `debug` namespace
used by the tests and screenshots: `freeze(bool)`, `step(n)`, `press(action)`,
`release(action)`, `tap(action, waitTicks)`, `setRng(fn)`,
`startCampaign(index)`, `showMenu()`, `warp(x, y)`, `setStats({energy, ammo,
points})` and `defeatEnemies()`. Normal play never calls these; they exist so
tests can run deterministically without timed sleeps. (`topdog2.html` exposes
the extended TopDog 2 debug API described below.)

### Evidence

- `screenshots/` contains captures produced by `tools/screenshots.js` (or
  `npm run screenshots`):
  - `01-menu-desktop.png`, `09-menu-paint-palette.png`
  - `02-feiteira-action.png`, `03-silvia2-screen3.png`
  - `04-pause-desktop.png`, `05-victory-desktop.png`, `06-lose-desktop.png`
  - `07-mobile-menu.png`, `08-mobile-gameplay.png`
- `npm test` reports **14 passed, 0 failed** on the current build with zero
  browser console/page errors.
- During development, an exploratory test-only autopilot (not bundled) played
  *Feiteira* and *SILVIA* end-to-end in the browser from start to victory using
  only player inputs, confirming both campaigns are winnable by real play. All
  five campaigns' maps were also checked for reachability, enemy killability and
  sufficient ammo/Energy budgets.

### TopDog 2 tests

`tests/run-tests2.js` uses the same headless Chrome / `playwright-core` setup
against `topdog2.html` from `file://` and drives its deterministic debug API.
It also verifies that `index.html` is still byte-identical to the classic build
(SHA-256 `8602751f…`).

```sh
npm run test2          # or: node tests/run-tests2.js
CHROME_PATH=/path/to/chrome npm run test2
```

The 21 tests cover:

1. Offline load from `topdog2.html`: 640×400 canvas, 32×32 sprites (normal,
   flipped and hit-flash variants) in both palette banks, five campaigns, the
   SILVIA2 patch record, TopDog 2 backdrop pixels, 2× HUD band/separator/floor,
   no external requests and the unchanged classic `index.html`.
2. Menu copy (“pages”, not screens), five campaign cards, hover/focus previews,
   metadata and instant start with no fade or transition state.
3. Continuous movement: smooth acceleration to 4 px/tick, sub-pixel positions,
   deceleration glide and facing.
4. Jumping: Enter jumps 1 tile (32 px), Space jumps 2 tiles (64 px) with apex
   hold, no auto-repeat while held and landing dust.
5. Collision: blocked at a 1-tile crate then landing on it with jump 1, smooth
   multi-tick fall off the ledge, and a 2-tile wall requiring jump 2.
6. Air control: steering left/right while airborne and firing mid-air; walls
   stop player bullets.
7. Jump edge rules: a zero-headroom tunnel consumes the jump, a low ceiling
   caps jump 2 to one tile, coyote time, jump buffer on touchdown and `rng5()`
   upper clamp.
8. Combat: enemy fire only on the player's row; walls stop bullets; enemy
   bullets travel 2.5 px/tick (vs 3.5 for player shots); type 1/2/3 damage
   formulas, one-bullet limit, hit flash, kill, map-cell clearing, death
   particles and dead-enemy silence.
9. Pickups: points, ammo, health, 200 caps, map clearing, particle burst and
   body-centre collection only.
10. SILVIA2 accessibility patch opens `(13,5)`, `(14,5)`, `(15,5)` on its final
    page; SILVIA3 keeps those walls.
11. Instant page warp: same-tick load of the next page with cyan warp flash and
    particles, no overlay/transition, preserved height/facing/velocity, cleared
    bullets, new enemies, and a solid right edge on the final page.
12. Mid-air warps: falling keeps `feetY`/`vy`; a rising warp becomes a fall
    with upward momentum; portal alignment on SILVIA page 2.
13. Exhaustive portal sweep: every page boundary in all five campaigns at
    reachable exit heights — 100% warps, free entry, grounded settling.
14. Lose flow: Energy below 1 ends the run after the tick, freezes the sim,
    shows the overlay and *Try again* restarts.
15. Win flow: final boss defeat wins, overlay shows Page 4 / 4, *Next campaign*
    starts SILVIA immediately.
16. Pause/resume/restart/abandon/menu via Escape and buttons; frozen ticks,
    cleared inputs and momentum glide.
17. Keyboard controls: arrows run, Space jumps 2, Enter jumps 1, A/S/D fire 1/2/3
    and empty-weapon refusal.
18. Palette toggle redraws menu and gameplay; sound toggle mutes cleanly.
19. Live unfrozen rAF loop: ticks advance, keyboard drives movement, pause
    freezes time and resume restarts it.
20. Mobile 390×844: layout fits, touch controls appear while playing, hold/tap
    drives movement, both jumps and firing.
21. Warp frame rendering: cyan left-edge flash, black HUD band, white separator,
    green floor and visible night backdrop.

### TopDog 2 debug API

`window.TopDog` on `topdog2.html` exposes the same core debug namespace plus
TopDog 2 helpers: `startPage(campaignIndex, screenIndex)`,
`warpPx(px, feetY, opts)` (`vx`, `vy`, `facing`, `mode`, jump options),
`render()` and extended `getState()` (player velocity/mode/cells, enemy
bullets, map, FX timers, warp count, overlay actions, etc.). `spriteInfo(key,
flipped, flash)` reports sprite canvas dimensions and palette availability.

### TopDog 2 evidence

- `screenshots/topdog2/` contains captures produced by `tools/screenshots2.js`
  (or `npm run screenshots2`), leaving the classic `screenshots/` files
  untouched:
  - `01-menu-desktop.png`, `09-menu-paint-palette.png`
  - `02-feiteira-action.png`, `10-silvia4-action.png`, `03-page-warp.png`
  - `04-pause-desktop.png`, `05-victory-desktop.png`, `06-lose-desktop.png`
  - `07-mobile-menu.png`, `08-mobile-gameplay.png`
- `npm run test2` reports **21 passed, 0 failed** on the current build with
  zero browser console/page errors.

## GitHub Pages

The repository is ready to publish as a static site with GitHub Pages:

- **Landing page:** `index.html` (classic port); `topdog2.html` is served at the
  same level and links back to the classic page. Both pages use only relative
  links and inline assets, so they work under the `/TopDog/` base path.
- **Deployment:** [`.github/workflows/pages.yml`](.github/workflows/pages.yml)
  runs on pushes to `main` (and manually), rebuilds both HTML files to confirm
  the committed builds are current, and deploys the repository root with
  `actions/deploy-pages`. `.nojekyll` is included so static files are served
  verbatim if you instead choose *Deploy from a branch* → `main` / `(root)`.
- **First-time setup:** in GitHub, open **Settings → Pages → Build and
  deployment**, set **Source** to **GitHub Actions** (or choose *Deploy from a
  branch* → `main` / `(root)`). Once enabled, the site is available at
  <https://feiteira.github.io/TopDog/> and
  <https://feiteira.github.io/TopDog/topdog2.html>.

## Credits and legacy material

- Original game: **TopDog** (1998), ZLFF / ASD. Maps, sprites, configurations,
  `DOG.PAS`, `PROCFILE.PAS` and related files are preserved unmodified in
  `legacy/`.
- This browser port reimplements the original mechanics and reuses the original
  art and map data directly; it is intended as a preservation/playability port
  of the legacy DOS game.
