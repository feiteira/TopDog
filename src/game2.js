/* TopDog 2 — Nightfall remaster engine.
 *
 * A separate 640x400 remaster of the classic TopDog port:
 *   - 32x32 sprites (2x EPX/Scale2x upscale of the original 16x16 IMG art)
 *   - smooth continuous running, jumping and falling with AABB tile physics
 *   - instant page warps (no fade-out / fade-in) when crossing the right edge
 *   - TopDog 2's BKCEU.BK night sky/mountain/sea backdrop behind the playfield
 *
 * Same maps, pickups, enemy HP, damage formulas, ammo rules and HUD as the
 * 1998 game; movement and collision are continuous instead of tile-stepped.
 * This file is inlined into topdog2.html by tools/build2.py.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------------
  // Constants & data
  // ---------------------------------------------------------------------

  const DATA = JSON.parse(document.getElementById('topdog-data').textContent);

  const W = 640;
  const H = 400;
  const PLAY_H = 320; // 10 rows * 32px; the bottom 80px are the classic HUD
  const CELL = 32;
  const COLS = 20;
  const ROWS = 10;
  const WALL_START = 15;
  const MAX_STAT = 200;

  const TICK_MS = 1000 / 60;

  // Continuous physics, in pixels per 60 Hz tick. 4 px/tick at 32px tiles is
  // exactly the classic 8 ticks per tile walking pace, but without tile hops.
  const RUN_SPEED = 4.0;
  const RUN_ACCEL = 0.7;
  const RUN_DECEL = 0.95;
  const AIR_ACCEL = 0.5;
  const AIR_DECEL = 0.22;
  const GRAVITY = 0.3;
  const MAX_FALL = 7.5;
  const JUMP_RISE_TICKS = 12; // per tile, quadratic ease-out
  const JUMP_HOLD_BASE = 4; // extra apex ticks so ledges are easy to clear
  const JUMP_HOLD_PER_TILE = 2;
  const COYOTE_TICKS = 5;
  const JUMP_BUFFER_TICKS = 8;

  // Player bullets: 3.5 px/tick (210 px/s), slower than the 240 px/s run so the
  // classic "you can outrun a shot" feel survives the remaster.
  // Enemy bullets are a little slower still (2.5 px/tick, 150 px/s) so incoming
  // fire is easier to read, jump over or run away from.
  const BULLET_SPEED = 3.5;
  const ENEMY_BULLET_SPEED = 2.5;
  const FIRE_REPEAT = 6; // ticks between auto-fire attempts while held

  const PLAYER_HALF_W = 10;
  const PLAYER_H = 28;
  const ENEMY_INSET_X = 4;
  const ENEMY_INSET_TOP = 2;
  const BULLET_HALF_W = 5;
  const BULLET_HALF_H = 4;
  const WARP_FX_TICKS = 14;
  const HURT_FX_TICKS = 12;

  // Original colour indices used by MenuBaixo.
  const C_BLUE = 1;
  const C_GREEN = 2;
  const C_RED = 4;
  const C_YELLOW = 14;
  const C_WHITE = 15;

  // Nightfall accent colours for FX layers (not part of the VGA palette).
  const FX = {
    cyan: '#7defff',
    cyanSoft: '#d5fbff',
    amber: '#ffd45c',
    red: '#ff6b7d',
    green: '#7cf5b0',
    white: '#ffffff',
    orange: '#ff9a4d',
    dust: '#94b3c9',
  };

  // Campaign summaries used by the menu / side panel.
  const CAMPAIGN_INFO = DATA.campaigns.map((c) => {
    let enemyCount = 0;
    let pickupCount = 0;
    for (const map of c.maps) {
      for (const v of map) {
        if (v >= 2 && v <= 7) enemyCount++;
        else if (v >= 8 && v <= 14) pickupCount++;
      }
    }
    return {
      screens: c.screens,
      enemyCount,
      pickupCount,
      patched: Array.isArray(c.patches) && c.patches.length > 0,
    };
  });

  const BLURBS = {
    Feiteira:
      'The original TopDog campaign: three guards, one Boss 1 and a clean run across four pages. Hop the crates and the next page warps in the instant you cross the edge.',
    SILVIA:
      'A four-page tour of the Sílvia maps with the original enemy stats. Watch for the guard perched to the right on the opening page.',
    SILVIA2:
      'Seven enemies and two Boss 1 fights. One small accessibility fix opens the walled-off final boss chamber from the original map.',
    SILVIA3:
      'Nine enemies, including two bosses on the last page. Jump, steer and fire in mid-air to reach targets perched on higher ledges.',
    SILVIA4:
      'The hard campaign: enemies have 50, 90 and 120 HP, and the final Boss 2 has 550. You start with 23 / 3 / 1 ammo and pick up more on the way.',
  };

  // ---------------------------------------------------------------------
  // Palettes & sprites
  // ---------------------------------------------------------------------

  function decodePalette(hex) {
    const out = [];
    for (let i = 0; i < 256; i++) {
      const o = i * 6;
      out.push([
        parseInt(hex.slice(o, o + 2), 16),
        parseInt(hex.slice(o + 2, o + 4), 16),
        parseInt(hex.slice(o + 4, o + 6), 16),
      ]);
    }
    return out;
  }

  function buildPaintPalette(bios) {
    // Optional alternative: EGA 0-15, xterm-style 6x6x6 colour cube,
    // then 24-step greyscale. The default stays the authentic BIOS palette.
    const pal = [];
    for (let i = 0; i < 16; i++) pal.push(bios[i].slice());
    const levels = [0, 95, 135, 175, 215, 255];
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 6; g++) {
        for (let b = 0; b < 6; b++) {
          pal.push([levels[r], levels[g], levels[b]]);
        }
      }
    }
    for (let i = 0; i < 24; i++) {
      const v = 8 + i * 10;
      pal.push([v, v, v]);
    }
    return pal;
  }

  const BIOS_PALETTE = decodePalette(DATA.palette);
  const PALETTES = {
    bios: BIOS_PALETTE,
    paint: buildPaintPalette(BIOS_PALETTE),
  };
  const COLOR_STRINGS = {
    bios: BIOS_PALETTE.map((c) => `rgb(${c[0]},${c[1]},${c[2]})`),
    paint: PALETTES.paint.map((c) => `rgb(${c[0]},${c[1]},${c[2]})`),
  };

  let paletteName = 'bios';

  const RAW_IMAGES = {};
  for (const key of Object.keys(DATA.images)) {
    const bin = atob(DATA.images[key]);
    const bytes = new Uint8Array(256);
    for (let i = 0; i < 256; i++) bytes[i] = bin.charCodeAt(i);
    RAW_IMAGES[key] = bytes;
  }

  // EPX / Scale2x: doubles a 16x16 indexed sprite to 32x32 by smoothing
  // diagonal pixel steps with neighbouring colours. It keeps the original
  // index-0 transparency and never invents new palette entries, so every
  // sprite is still the original artwork, just at the remaster's resolution.
  function upscaleEPX(raw) {
    const S = 16;
    const src = new Uint8Array(S * S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) src[y * S + x] = raw[x * S + y];
    }
    const out = new Uint8Array(CELL * CELL);
    const at = (x, y) => (x < 0 || y < 0 || x >= S || y >= S ? 0 : src[y * S + x]);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const P = src[y * S + x];
        if (P === 0) continue;
        const A = at(x, y - 1);
        const B = at(x + 1, y);
        const C = at(x - 1, y);
        const D = at(x, y + 1);
        let e0 = P;
        let e1 = P;
        let e2 = P;
        let e3 = P;
        if (C === A && C !== D && A !== B && A !== 0) e0 = A;
        if (A === B && A !== C && B !== D && B !== 0) e1 = B;
        if (D === C && D !== B && C !== A && C !== 0) e2 = C;
        if (B === D && B !== A && D !== C && D !== 0) e3 = D;
        const oy = y * 2;
        const ox = x * 2;
        out[oy * CELL + ox] = e0;
        out[oy * CELL + ox + 1] = e1;
        out[(oy + 1) * CELL + ox] = e2;
        out[(oy + 1) * CELL + ox + 1] = e3;
      }
    }
    return out;
  }

  function makeSpriteCanvas(up, palette, flipped, silhouette) {
    const c = document.createElement('canvas');
    c.width = CELL;
    c.height = CELL;
    const g = c.getContext('2d');
    const img = g.createImageData(CELL, CELL);
    const d = img.data;
    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < CELL; x++) {
        const srcX = flipped ? CELL - 1 - x : x;
        const v = up[y * CELL + srcX];
        if (!v) continue;
        const o = (y * CELL + x) * 4;
        if (silhouette) {
          d[o] = 255;
          d[o + 1] = 255;
          d[o + 2] = 255;
          d[o + 3] = 255;
        } else {
          const pal = palette[v];
          d[o] = pal[0];
          d[o + 1] = pal[1];
          d[o + 2] = pal[2];
          d[o + 3] = 255;
        }
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  const UPSCALED = {};
  for (const key of Object.keys(RAW_IMAGES)) UPSCALED[key] = upscaleEPX(RAW_IMAGES[key]);

  const SPRITE_BANKS = {};
  for (const pname of Object.keys(PALETTES)) {
    const bank = {};
    for (const key of Object.keys(UPSCALED)) {
      const up = UPSCALED[key];
      bank[key] = {
        normal: [
          makeSpriteCanvas(up, PALETTES[pname], false, false),
          makeSpriteCanvas(up, PALETTES[pname], true, false),
        ],
        flash: [
          makeSpriteCanvas(up, PALETTES[pname], false, true),
          makeSpriteCanvas(up, PALETTES[pname], true, true),
        ],
      };
    }
    SPRITE_BANKS[pname] = bank;
  }

  function color(index) {
    return COLOR_STRINGS[paletteName][index];
  }

  function sprite(key, flip, flash) {
    const bank = SPRITE_BANKS[paletteName];
    const entry = bank && bank[key];
    if (!entry) return null;
    return (flash ? entry.flash : entry.normal)[flip ? 1 : 0];
  }

  // ---------------------------------------------------------------------
  // Small utilities
  // ---------------------------------------------------------------------

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Deterministic PRNG for cosmetic particles (gameplay RNG stays separate).
  let fxSeed = 0x9e3779b9;
  function fxRand() {
    fxSeed = (Math.imul(fxSeed, 1664525) + 1013904223) >>> 0;
    return fxSeed / 4294967296;
  }

  // ---------------------------------------------------------------------
  // Sound (small WebAudio synth; only starts after a real user gesture)
  // ---------------------------------------------------------------------

  const sfx = (() => {
    let ctx = null;
    let enabled = true;
    let unlocked = false;
    let lastEmpty = 0;
    let lastEnemyShot = 0;

    function unlock() {
      unlocked = true;
      if (ctx) {
        if (ctx.state === 'suspended') {
          try {
            const p = ctx.resume();
            if (p && p.catch) p.catch(() => {});
          } catch (_) {
            /* ignore */
          }
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        ctx = new AC();
        if (ctx.state === 'suspended') {
          const p = ctx.resume();
          if (p && p.catch) p.catch(() => {});
        }
      } catch (_) {
        ctx = null;
      }
    }

    function ready() {
      if (!enabled || !unlocked || !ctx) return false;
      if (ctx.state === 'suspended') {
        try {
          const p = ctx.resume();
          if (p && p.catch) p.catch(() => {});
        } catch (_) {
          /* ignore */
        }
      }
      return true;
    }

    function tone(freq, dur, opts) {
      if (!ready()) return;
      const o = opts || {};
      const t0 = ctx.currentTime + (o.delay || 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const type = o.type || 'square';
      const vol = o.vol == null ? 0.028 : o.vol;
      const endFreq = o.to == null ? freq : o.to;
      osc.type = type;
      try {
        osc.frequency.setValueAtTime(Math.max(20, freq), t0);
        if (endFreq !== freq) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
        }
      } catch (_) {
        osc.frequency.value = freq;
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.min(0.012, dur * 0.3));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    }

    return {
      unlock,
      isEnabled() {
        return enabled;
      },
      setEnabled(v) {
        enabled = !!v;
        if (enabled) {
          unlocked = true;
          if (!ctx) unlock();
        }
      },
      click() {
        tone(540, 0.045, { type: 'square', vol: 0.022 });
      },
      start() {
        tone(392, 0.08, { type: 'square', vol: 0.024 });
        tone(523, 0.1, { type: 'square', vol: 0.024, delay: 0.08 });
      },
      shoot(type) {
        if (type === 1) {
          tone(620, 0.07, { type: 'square', vol: 0.026, to: 260 });
        } else if (type === 2) {
          tone(360, 0.085, { type: 'sawtooth', vol: 0.03, to: 120 });
          tone(900, 0.045, { type: 'square', vol: 0.014, to: 300 });
        } else {
          tone(880, 0.2, { type: 'sawtooth', vol: 0.028, to: 180 });
        }
      },
      empty() {
        const now = performance.now();
        if (now - lastEmpty < 220) return;
        lastEmpty = now;
        tone(120, 0.09, { type: 'square', vol: 0.028, to: 90 });
      },
      enemyShoot(type) {
        const now = performance.now();
        if (now - lastEnemyShot < 50) return;
        lastEnemyShot = now;
        const f = type === 1 ? 260 : type === 2 ? 180 : 420;
        tone(f, 0.09, { type: 'triangle', vol: 0.022, to: f * 0.55 });
      },
      hit() {
        tone(170, 0.05, { type: 'square', vol: 0.022, to: 95 });
      },
      enemyDown() {
        tone(560, 0.16, { type: 'triangle', vol: 0.04, to: 110 });
        tone(280, 0.12, { type: 'square', vol: 0.018, to: 70, delay: 0.04 });
      },
      hurt() {
        tone(170, 0.22, { type: 'sawtooth', vol: 0.05, to: 55 });
      },
      pickup() {
        tone(660, 0.07, { type: 'square', vol: 0.03 });
        tone(990, 0.1, { type: 'square', vol: 0.03, delay: 0.075 });
      },
      jump() {
        tone(250, 0.12, { type: 'square', vol: 0.02, to: 480 });
      },
      land() {
        tone(120, 0.055, { type: 'square', vol: 0.02, to: 70 });
      },
      transition() {
        // Quick two-note whoosh: the page is already on screen when it plays.
        tone(420, 0.09, { type: 'triangle', vol: 0.03, to: 760 });
        tone(840, 0.12, { type: 'square', vol: 0.022, delay: 0.06, to: 1180 });
      },
      win() {
        [523, 659, 784, 1047].forEach((f, i) => {
          tone(f, 0.17, { type: 'square', vol: 0.032, delay: i * 0.12 });
        });
        tone(1319, 0.32, { type: 'square', vol: 0.03, delay: 0.52 });
      },
      lose() {
        [330, 262, 196, 131].forEach((f, i) => {
          tone(f, 0.22, { type: 'sawtooth', vol: 0.038, delay: i * 0.16 });
        });
      },
      quit() {
        tone(392, 0.1, { type: 'triangle', vol: 0.03 });
        tone(294, 0.16, { type: 'triangle', vol: 0.03, delay: 0.1 });
      },
    };
  })();

  // ---------------------------------------------------------------------
  // DOM & background
  // ---------------------------------------------------------------------

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.imageSmoothingEnabled = false;

  const els = {
    body: document.body,
    overlay: document.getElementById('overlay'),
    cabMode: document.getElementById('cab-mode'),
    btnPalette: document.getElementById('btn-palette'),
    btnSound: document.getElementById('btn-sound'),
    btnPause: document.getElementById('btn-pause'),
    btnMenu: document.getElementById('btn-menu'),
    missionScreen: document.getElementById('mission-screen'),
    missionTitle: document.getElementById('mission-title'),
    missionAuthor: document.getElementById('mission-author'),
    missionBlurb: document.getElementById('mission-blurb'),
    statEnergy: document.getElementById('stat-energy'),
    statAmmo: document.getElementById('stat-ammo'),
    statEnemies: document.getElementById('stat-enemies'),
    statPoints: document.getElementById('stat-points'),
    touchControls: document.getElementById('touch-controls'),
  };

  // TopDog 2 night backdrop (BKCEU.BK, decoded to a 320x200 PNG by build2.py),
  // drawn 2x with nearest-neighbour scaling behind the live playfield.
  const bgImage = new Image();
  let bgReady = false;
  bgImage.onload = () => {
    bgReady = true;
    render();
  };
  bgImage.src = 'data:image/png;base64,' + DATA.background.png;

  // ---------------------------------------------------------------------
  // Game state
  // ---------------------------------------------------------------------

  function makeBullet() {
    return { active: false, type: 1, x: 0, y: 0, dir: 1, owner: -1 };
  }

  function makePlayer() {
    return {
      px: CELL / 2,
      feetY: 0,
      vx: 0,
      vy: 0,
      facing: 1,
      onGround: true,
      mode: 'ground', // 'ground' | 'rise' | 'fall'
      jumpPhase: '', // '' | 'rise' | 'hold'
      jumpStartFeet: 0,
      jumpRisePx: 0,
      riseTicks: 0,
      holdTicks: 0,
      jumpTicks: 0,
      jumpHoldT: 0,
      coyote: 0,
      jumpBuffer: null,
      airTicks: 0,
      animPhase: 0,
      energy: MAX_STAT,
      ammo: [0, 0, 0],
      points: 0,
    };
  }

  const G = {
    phase: 'menu', // menu | playing | paused | result
    campaignIndex: 0,
    previewIndex: 0,
    campaign: DATA.campaigns[0],
    screenIndex: 0,
    map: new Uint8Array(COLS * ROWS),
    enemies: [],
    playerBullet: makeBullet(),
    player: makePlayer(),
    result: null,
    tick: 0,
    warpCount: 0,
    fx: { particles: [], warpTicks: 0, warpY: 0, hurtTicks: 0 },
  };

  // Deterministic RNG hook for the test harness (Math.random in normal play).
  let rng = Math.random;
  function rng5() {
    return clamp(Math.floor(rng() * 5), 0, 4);
  }

  // Input state.
  const held = {
    left: false,
    right: false,
    jump1: false,
    jump2: false,
    fire1: false,
    fire2: false,
    fire3: false,
  };
  const fireTimers = { fire1: 0, fire2: 0, fire3: 0 };
  const fireRequests = [];

  const ACTION_NAMES = Object.keys(held);
  const FIRE_ACTIONS = ['fire1', 'fire2', 'fire3'];

  function normalizeAction(action) {
    if (typeof action !== 'string') return null;
    let a = action.toLowerCase();
    if (a === 'fire') a = 'fire1';
    if (a === 'jump') a = 'jump2';
    if (a === 'space') a = 'jump2';
    if (a === 'enter') a = 'jump1';
    return ACTION_NAMES.indexOf(a) !== -1 ? a : null;
  }

  // ---------------------------------------------------------------------
  // Map helpers & collision
  // ---------------------------------------------------------------------

  function mapIndex(x, y) {
    return (y - 1) * COLS + (x - 1);
  }

  function tileAtCell(x, y) {
    if (x < 1 || x > COLS || y < 1 || y > ROWS) return WALL_START;
    return G.map[mapIndex(x, y)];
  }

  function isSolidCell(x, y) {
    return tileAtCell(x, y) >= WALL_START;
  }

  function playerCell() {
    const p = G.player;
    return {
      x: clamp(Math.floor(p.px / CELL) + 1, 1, COLS),
      y: clamp(Math.floor((p.feetY - PLAYER_H / 2) / CELL) + 1, 1, ROWS),
    };
  }

  // Axis-aligned box vs solid tiles and outer walls. Touching a tile edge is
  // not an overlap; the bottom edge of the playfield is a solid floor.
  function boxHitsSolid(left, top, right, bottom) {
    if (left < 0 || right > W || top < 0 || bottom > PLAY_H) return true;
    const c0 = Math.floor(left / CELL) + 1;
    const c1 = Math.floor((right - 0.0001) / CELL) + 1;
    const r0 = Math.floor(top / CELL) + 1;
    const r1 = Math.floor((bottom - 0.0001) / CELL) + 1;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (c < 1 || c > COLS || r < 1 || r > ROWS) return true;
        if (G.map[(r - 1) * COLS + (c - 1)] >= WALL_START) return true;
      }
    }
    return false;
  }

  // Nearest floor surface at or below the player's feet (within `tolerance`
  // pixels), or null. The virtual floor at y = PLAY_H closes the bottom row.
  function findFloorUnder(feetY, tolerance) {
    const p = G.player;
    const top = Math.ceil(feetY / CELL - 1e-6) * CELL;
    if (top - feetY > tolerance + 1e-6) return null;
    if (top > PLAY_H) return null;
    const row = top / CELL + 1;
    if (row > ROWS) return top === PLAY_H ? PLAY_H : null;
    const c0 = Math.max(1, Math.floor((p.px - PLAYER_HALF_W) / CELL) + 1);
    const c1 = Math.min(COLS, Math.floor((p.px + PLAYER_HALF_W - 0.0001) / CELL) + 1);
    for (let c = c0; c <= c1; c++) {
      if (G.map[(row - 1) * COLS + (c - 1)] >= WALL_START) return top;
    }
    return null;
  }

  // Highest tile top crossed while falling from oldFeet to newFeet.
  function landingTopFall(oldFeet, newFeet) {
    const p = G.player;
    let best = null;
    if (newFeet > PLAY_H && oldFeet <= PLAY_H + 1e-6) best = PLAY_H;
    const left = p.px - PLAYER_HALF_W;
    const right = p.px + PLAYER_HALF_W;
    const c0 = Math.max(1, Math.floor(left / CELL) + 1);
    const c1 = Math.min(COLS, Math.floor((right - 0.0001) / CELL) + 1);
    const r0 = Math.ceil(oldFeet / CELL - 1e-9) + 1;
    const r1 = Math.min(ROWS, Math.floor(newFeet / CELL) + 1);
    for (let r = r0; r <= r1; r++) {
      const top = (r - 1) * CELL;
      if (top < oldFeet - 1e-6 || top > newFeet + 1e-6) continue;
      for (let c = c0; c <= c1; c++) {
        if (G.map[(r - 1) * COLS + (c - 1)] >= WALL_START) {
          if (best === null || top < best) best = top;
          break;
        }
      }
    }
    return best;
  }

  function aliveEnemyCount() {
    let n = 0;
    for (let i = 0; i < G.enemies.length; i++) if (G.enemies[i].alive) n++;
    return n;
  }

  // ---------------------------------------------------------------------
  // Loading a page
  // ---------------------------------------------------------------------

  function makeEnemyFromCell(campaign, x, y, tile, id) {
    const boss = tile >= 5;
    const tier = boss ? tile - 4 : tile - 1; // 1..3 (weapon / HP bucket)
    const hp = boss ? campaign.bossHp[tier - 1] : campaign.enemyHp[tier - 1];
    return {
      id,
      x,
      y,
      tile, // 2..7: selects the sprite in tileImages
      tier, // 1..3: fire type, damage formula and HP array
      boss,
      hp,
      maxHp: hp,
      alive: true,
      flash: 0,
      bullet: makeBullet(),
    };
  }

  function loadScreenData(screenIndex) {
    const c = G.campaign;
    G.screenIndex = screenIndex;
    G.map = new Uint8Array(c.maps[screenIndex]);
    G.enemies = [];
    let id = 0;
    for (let y = 1; y <= ROWS; y++) {
      for (let x = 1; x <= COLS; x++) {
        const t = G.map[mapIndex(x, y)];
        if (t >= 2 && t <= 7) G.enemies.push(makeEnemyFromCell(c, x, y, t, id++));
      }
    }
    G.playerBullet = makeBullet();
    fireRequests.length = 0;
    for (const a of FIRE_ACTIONS) fireTimers[a] = 0;
  }

  // Campaign start / preview: drop to the first floor in column 1, matching
  // where the classic port settles after its opening column-1 fall.
  function placePlayerAtStart() {
    const p = G.player;
    p.px = CELL / 2;
    p.vx = 0;
    p.vy = 0;
    p.facing = 1;
    p.onGround = true;
    p.mode = 'ground';
    p.jumpPhase = '';
    p.jumpBuffer = null;
    p.coyote = 0;
    p.airTicks = 0;
    p.animPhase = 0;
    let feet = PLAY_H;
    for (let r = 1; r <= ROWS; r++) {
      if (isSolidCell(1, r)) {
        feet = (r - 1) * CELL;
        break;
      }
    }
    p.feetY = feet;
    if (findFloorUnder(feet, 0.02) === null) {
      p.mode = 'fall';
      p.onGround = false;
    }
  }

  // ---------------------------------------------------------------------
  // Particles / cosmetic FX
  // ---------------------------------------------------------------------

  function resetFx() {
    G.fx.particles.length = 0;
    G.fx.warpTicks = 0;
    G.fx.warpY = 0;
    G.fx.hurtTicks = 0;
    fxSeed = 0x9e3779b9;
  }

  function addParticle(x, y, vx, vy, life, size, colorHex, gravity, drag) {
    const list = G.fx.particles;
    if (list.length >= 240) list.shift();
    list.push({
      x,
      y,
      vx,
      vy,
      life,
      maxLife: life,
      size,
      color: colorHex,
      gravity: gravity == null ? 0.1 : gravity,
      drag: drag == null ? 0.97 : drag,
    });
  }

  function spawnDust(x, feetY, count, dirBias) {
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      addParticle(
        x + (fxRand() - 0.5) * 12,
        feetY - 1 - fxRand() * 2,
        side * (0.35 + fxRand() * 1.0) + (dirBias || 0),
        -0.15 - fxRand() * 0.7,
        9 + Math.floor(fxRand() * 8),
        fxRand() < 0.35 ? 3 : 2,
        fxRand() < 0.5 ? FX.cyanSoft : FX.dust,
        -0.004,
        0.96
      );
    }
  }

  function spawnRunDust(x, feetY, facing) {
    addParticle(
      x - facing * 8,
      feetY - 1 - fxRand() * 2,
      -facing * (0.4 + fxRand() * 0.7),
      -0.15 - fxRand() * 0.45,
      7 + Math.floor(fxRand() * 5),
      2,
      fxRand() < 0.4 ? FX.cyanSoft : FX.dust,
      -0.003,
      0.96
    );
  }

  function spawnHitSparks(x, y, kind) {
    const colors = kind === 'player' ? [FX.red, FX.white, FX.orange] : [FX.amber, FX.white, FX.cyan];
    for (let i = 0; i < 9; i++) {
      const angle = fxRand() * Math.PI * 2;
      const speed = 0.7 + fxRand() * 2.3;
      addParticle(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 0.25,
        9 + Math.floor(fxRand() * 10),
        fxRand() < 0.3 ? 3 : 2,
        colors[i % colors.length],
        0.07,
        0.95
      );
    }
  }

  function spawnEnemyDeath(e) {
    const cx = (e.x - 0.5) * CELL;
    const cy = (e.y - 0.5) * CELL;
    const colors = [FX.amber, FX.red, FX.white, FX.cyan, FX.orange];
    for (let i = 0; i < 20; i++) {
      const angle = fxRand() * Math.PI * 2;
      const speed = 0.8 + fxRand() * 3.0;
      addParticle(
        cx + (fxRand() - 0.5) * 10,
        cy + (fxRand() - 0.5) * 10,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 0.7,
        16 + Math.floor(fxRand() * 16),
        fxRand() < 0.35 ? 4 : 2,
        colors[i % colors.length],
        0.11,
        0.965
      );
    }
    for (let i = 0; i < 5; i++) {
      addParticle(
        cx + (fxRand() - 0.5) * 18,
        cy + (fxRand() - 0.5) * 12,
        (fxRand() - 0.5) * 1.2,
        -0.4 - fxRand() * 0.8,
        18 + Math.floor(fxRand() * 12),
        3,
        FX.dust,
        -0.006,
        0.97
      );
    }
  }

  function pickupColor(tile) {
    if (tile === 8) return FX.amber;
    if (tile === 9) return FX.orange;
    if (tile === 10) return FX.cyan;
    if (tile === 14) return FX.green;
    return FX.white;
  }

  function spawnPickupBurst(x, y, tile) {
    const base = pickupColor(tile);
    for (let i = 0; i < 12; i++) {
      const angle = fxRand() * Math.PI * 2;
      const speed = 0.6 + fxRand() * 1.9;
      addParticle(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 0.8,
        16 + Math.floor(fxRand() * 12),
        fxRand() < 0.3 ? 3 : 2,
        i % 3 === 0 ? FX.white : base,
        -0.02,
        0.95
      );
    }
  }

  function spawnMuzzleFlash(x, y, dir, type) {
    const base = type === 1 ? FX.amber : type === 2 ? FX.orange : FX.cyan;
    for (let i = 0; i < 4; i++) {
      addParticle(
        x - dir * (2 + fxRand() * 5),
        y + (fxRand() - 0.5) * 6,
        dir * (1.0 + fxRand() * 2.2),
        (fxRand() - 0.5) * 0.7,
        4 + Math.floor(fxRand() * 4),
        fxRand() < 0.4 ? 3 : 2,
        i % 2 === 0 ? base : FX.white,
        0,
        0.92
      );
    }
  }

  function spawnWarpBurst(y) {
    for (let i = 0; i < 18; i++) {
      addParticle(
        2 + fxRand() * 10,
        y + (fxRand() - 0.5) * 52,
        1.6 + fxRand() * 4.6,
        (fxRand() - 0.5) * 0.9,
        12 + Math.floor(fxRand() * 12),
        fxRand() < 0.35 ? 4 : 2,
        i % 3 === 0 ? FX.white : FX.cyan,
        0,
        0.945
      );
    }
  }

  function updateParticles() {
    const list = G.fx.particles;
    for (let i = list.length - 1; i >= 0; i--) {
      const q = list[i];
      q.life -= 1;
      if (q.life <= 0) {
        list.splice(i, 1);
        continue;
      }
      q.x += q.vx;
      q.y += q.vy;
      q.vy += q.gravity;
      q.vx *= q.drag;
    }
    if (G.fx.warpTicks > 0) G.fx.warpTicks -= 1;
    if (G.fx.hurtTicks > 0) G.fx.hurtTicks -= 1;
  }

  // ---------------------------------------------------------------------
  // Pickups, damage and combat
  // ---------------------------------------------------------------------

  function collectPickup() {
    const p = G.player;
    const cell = playerCell();
    const idx = mapIndex(cell.x, cell.y);
    const tile = G.map[idx];
    if (tile < 8 || tile > 14) return false;

    switch (tile) {
      case 8:
        if (p.ammo[0] < MAX_STAT) p.ammo[0] += 20;
        break;
      case 9:
        if (p.ammo[1] < MAX_STAT) p.ammo[1] += 10;
        break;
      case 10:
        if (p.ammo[2] < MAX_STAT) p.ammo[2] += 5;
        break;
      case 11:
        p.points += 10;
        break;
      case 12:
        p.points += 50;
        break;
      case 13:
        p.points += 100;
        break;
      case 14:
        if (p.energy < MAX_STAT) p.energy += 5;
        break;
      default:
        break;
    }

    p.ammo[0] = clamp(p.ammo[0], 0, MAX_STAT);
    p.ammo[1] = clamp(p.ammo[1], 0, MAX_STAT);
    p.ammo[2] = clamp(p.ammo[2], 0, MAX_STAT);
    if (p.energy > MAX_STAT) p.energy = MAX_STAT;
    G.map[idx] = 0;
    spawnPickupBurst((cell.x - 0.5) * CELL, (cell.y - 0.5) * CELL, tile);
    sfx.pickup();
    return true;
  }

  function damageFor(type, currentHp) {
    const r = rng5();
    if (type === 1) return 20 + r;
    if (type === 2) return 50 + r;
    return Math.floor(currentHp / 2) - 10 - r;
  }

  function damagePlayer(type) {
    const p = G.player;
    const dmg = damageFor(type, p.energy);
    p.energy -= dmg;
    G.fx.hurtTicks = HURT_FX_TICKS;
    sfx.hurt();
  }

  function damageEnemy(enemy, type) {
    if (!enemy.alive) return;
    const dmg = damageFor(type, enemy.hp);
    enemy.hp -= dmg;
    enemy.flash = 8;
    sfx.hit();
    if (enemy.hp < 1) {
      enemy.alive = false;
      enemy.hp = 0;
      enemy.flash = 0;
      // Clear the map cell like the classic port does, so dead enemies never
      // linger as obstacles or targets.
      const idx = mapIndex(enemy.x, enemy.y);
      const t = G.map[idx];
      if (t >= 2 && t <= 7) G.map[idx] = 0;
      spawnEnemyDeath(enemy);
      sfx.enemyDown();
    }
  }

  function spawnBullet(b, x, y, type, dir, owner) {
    b.active = true;
    b.type = type;
    b.x = x;
    b.y = y;
    b.dir = dir;
    b.owner = owner == null ? -1 : owner;
  }

  function bulletHitsEnemy(b, e) {
    const left = (e.x - 1) * CELL + ENEMY_INSET_X;
    const right = e.x * CELL - ENEMY_INSET_X;
    const top = (e.y - 1) * CELL + ENEMY_INSET_TOP;
    const bottom = e.y * CELL;
    return (
      b.x + BULLET_HALF_W > left &&
      b.x - BULLET_HALF_W < right &&
      b.y + BULLET_HALF_H > top &&
      b.y - BULLET_HALF_H < bottom
    );
  }

  function bulletHitsPlayer(b, p) {
    return (
      b.x + BULLET_HALF_W > p.px - PLAYER_HALF_W &&
      b.x - BULLET_HALF_W < p.px + PLAYER_HALF_W &&
      b.y + BULLET_HALF_H > p.feetY - PLAYER_H &&
      b.y - BULLET_HALF_H < p.feetY
    );
  }

  function updateBullet(b, fromPlayer, owner) {
    if (!b.active) return;

    b.x += b.dir * (fromPlayer ? BULLET_SPEED : ENEMY_BULLET_SPEED);

    // Walls, screen edges and the HUD floor stop projectiles.
    if (boxHitsSolid(b.x - 4, b.y - 4, b.x + 4, b.y + 4)) {
      b.active = false;
      for (let i = 0; i < 4; i++) {
        addParticle(
          b.x - b.dir * 2,
          b.y + (fxRand() - 0.5) * 6,
          -b.dir * (0.4 + fxRand() * 1.2),
          (fxRand() - 0.5) * 1.6,
          7 + Math.floor(fxRand() * 5),
          2,
          i === 0 ? FX.white : fromPlayer ? FX.amber : FX.red,
          0.05,
          0.95
        );
      }
      return;
    }

    if (fromPlayer) {
      for (let i = 0; i < G.enemies.length; i++) {
        const e = G.enemies[i];
        if (!e.alive) continue;
        if (bulletHitsEnemy(b, e)) {
          b.active = false;
          spawnHitSparks(b.x, b.y, 'enemy');
          damageEnemy(e, b.type);
          return;
        }
      }
    } else {
      // Enemy bullets hit the player before other enemies (classic order).
      const p = G.player;
      if (bulletHitsPlayer(b, p)) {
        b.active = false;
        spawnHitSparks(b.x, b.y, 'player');
        damagePlayer(b.type);
        return;
      }
      for (let i = 0; i < G.enemies.length; i++) {
        const e = G.enemies[i];
        if (!e.alive) continue;
        if (owner >= 0 && e.id === owner) continue;
        if (bulletHitsEnemy(b, e)) {
          // Enemy bullets hurt other enemies (original friendly-fire rule).
          b.active = false;
          spawnHitSparks(b.x, b.y, 'enemy');
          damageEnemy(e, b.type);
          return;
        }
      }
    }
  }

  // ---------------------------------------------------------------------
  // Player movement (continuous AABB platforming)
  // ---------------------------------------------------------------------

  function landAt(topY, silent) {
    const p = G.player;
    const wasAir = p.mode !== 'ground';
    const airTicks = p.airTicks;
    p.feetY = topY;
    p.vy = 0;
    p.onGround = true;
    p.mode = 'ground';
    p.jumpPhase = '';
    p.coyote = 0;
    p.airTicks = 0;
    if (wasAir && !silent && airTicks > 2) {
      sfx.land();
      spawnDust(p.px, topY, Math.min(8, 3 + Math.floor(airTicks / 3)), 0);
    }
  }

  function maxJumpTiles(hops) {
    const p = G.player;
    let maxD = 0;
    const limit = hops * CELL;
    for (let d = 1; d <= limit; d++) {
      if (
        boxHitsSolid(
          p.px - PLAYER_HALF_W,
          p.feetY - d - PLAYER_H,
          p.px + PLAYER_HALF_W,
          p.feetY - d
        )
      ) {
        break;
      }
      maxD = d;
    }
    return Math.min(hops, Math.floor((maxD + 1e-6) / CELL));
  }

  function tryJump(hops) {
    const p = G.player;
    const tiles = maxJumpTiles(hops);
    if (tiles < 1) return false;
    p.onGround = false;
    p.coyote = 0;
    p.mode = 'rise';
    p.jumpPhase = 'rise';
    p.jumpStartFeet = p.feetY;
    p.jumpRisePx = tiles * CELL;
    p.riseTicks = JUMP_RISE_TICKS * tiles;
    p.holdTicks = JUMP_HOLD_BASE + JUMP_HOLD_PER_TILE * tiles;
    p.jumpTicks = 0;
    p.jumpHoldT = 0;
    p.vy = 0;
    p.airTicks = 0;
    spawnDust(p.px, p.feetY, 4, 0);
    sfx.jump();
    return true;
  }

  function tryLandAtApex() {
    const p = G.player;
    const top = findFloorUnder(p.feetY, 0.9);
    if (top !== null) {
      landAt(top);
      return true;
    }
    return false;
  }

  // Jump ascent: ease-out rise to the target height, a short apex hold so
  // steering onto ledges feels generous, then regular gravity takes over.
  function stepRise() {
    const p = G.player;
    p.jumpTicks += 1;
    if (p.jumpPhase === 'rise') {
      const u = Math.min(1, p.jumpTicks / p.riseTicks);
      const ease = 1 - (1 - u) * (1 - u);
      const target = p.jumpStartFeet - p.jumpRisePx * ease;
      if (
        boxHitsSolid(
          p.px - PLAYER_HALF_W,
          target - PLAYER_H,
          p.px + PLAYER_HALF_W,
          target
        )
      ) {
        p.mode = 'fall';
        p.jumpPhase = '';
        p.vy = 0;
        return;
      }
      p.feetY = target;
      if (p.jumpTicks >= p.riseTicks) {
        p.feetY = p.jumpStartFeet - p.jumpRisePx;
        p.jumpPhase = 'hold';
        p.jumpHoldT = 0;
        tryLandAtApex();
      }
    } else {
      p.jumpHoldT += 1;
      if (tryLandAtApex()) return;
      if (p.jumpHoldT >= p.holdTicks) {
        p.mode = 'fall';
        p.jumpPhase = '';
        p.vy = 0;
      }
    }
  }

  function stepFall() {
    const p = G.player;
    p.vy = Math.min(MAX_FALL, p.vy + GRAVITY);
    const oldFeet = p.feetY;
    const newFeet = oldFeet + p.vy;
    if (
      boxHitsSolid(
        p.px - PLAYER_HALF_W,
        newFeet - PLAYER_H,
        p.px + PLAYER_HALF_W,
        newFeet
      )
    ) {
      const top = landingTopFall(oldFeet, newFeet);
      if (top !== null) {
        landAt(top);
        return;
      }
      p.feetY = oldFeet;
      p.vy = 0;
      return;
    }
    p.feetY = newFeet;
  }

  function stepPlayer() {
    const p = G.player;

    if (p.coyote > 0) p.coyote -= 1;

    // Buffered jump: fires as soon as the player is grounded (or in coyote time).
    if (p.jumpBuffer) {
      if (p.onGround || p.coyote > 0) {
        tryJump(p.jumpBuffer.hops);
        p.jumpBuffer = null;
      } else {
        p.jumpBuffer.ttl -= 1;
        if (p.jumpBuffer.ttl <= 0) p.jumpBuffer = null;
      }
    }

    // Horizontal run: smooth acceleration and deceleration, no tile hops.
    const dir = (held.right ? 1 : 0) - (held.left ? 1 : 0);
    if (dir !== 0) p.facing = dir;
    const accel = p.onGround ? RUN_ACCEL : AIR_ACCEL;
    const decel = p.onGround ? RUN_DECEL : AIR_DECEL;
    if (dir !== 0) {
      const target = dir * RUN_SPEED;
      if (p.vx < target) p.vx = Math.min(target, p.vx + accel);
      else if (p.vx > target) p.vx = Math.max(target, p.vx - accel);
    } else if (p.vx > 0) {
      p.vx = Math.max(0, p.vx - decel);
    } else if (p.vx < 0) {
      p.vx = Math.min(0, p.vx + decel);
    }

    if (p.vx !== 0) {
      const nx = p.px + p.vx;
      if (nx + PLAYER_HALF_W >= W) {
        if (G.screenIndex + 1 < G.campaign.screens) {
          warpToNextPage(nx);
          return 'warp';
        }
        // Last page: the right edge is a solid wall.
        const stopX = W - PLAYER_HALF_W;
        if (
          !boxHitsSolid(
            stopX - PLAYER_HALF_W,
            p.feetY - PLAYER_H,
            stopX + PLAYER_HALF_W,
            p.feetY
          )
        ) {
          p.px = stopX;
        }
        p.vx = 0;
      } else if (
        boxHitsSolid(
          nx - PLAYER_HALF_W,
          p.feetY - PLAYER_H,
          nx + PLAYER_HALF_W,
          p.feetY
        )
      ) {
        // Back off to the wall contact point; velocity is absorbed.
        const stepDir = p.vx > 0 ? 1 : -1;
        let test = nx;
        let guard = 0;
        while (
          guard < 64 &&
          boxHitsSolid(
            test - PLAYER_HALF_W,
            p.feetY - PLAYER_H,
            test + PLAYER_HALF_W,
            p.feetY
          )
        ) {
          test -= stepDir * 0.25;
          guard += 1;
        }
        if (
          !boxHitsSolid(
            test - PLAYER_HALF_W,
            p.feetY - PLAYER_H,
            test + PLAYER_HALF_W,
            p.feetY
          )
        ) {
          p.px = test;
        }
        p.vx = 0;
      } else {
        p.px = nx;
      }
    }

    // Vertical movement.
    if (p.mode === 'ground') {
      const top = findFloorUnder(p.feetY, 0.02);
      if (top === null) {
        p.onGround = false;
        p.mode = 'fall';
        p.vy = 0;
        p.coyote = COYOTE_TICKS;
        p.airTicks = 0;
      } else {
        p.feetY = top;
      }
    } else if (p.mode === 'rise') {
      p.airTicks += 1;
      stepRise();
    } else {
      p.airTicks += 1;
      stepFall();
    }

    // Run animation phase + light footstep dust.
    if (p.mode === 'ground' && Math.abs(p.vx) > 0.6) {
      p.animPhase += 0.24 * (Math.abs(p.vx) / RUN_SPEED);
      if (Math.abs(p.vx) > 2.5 && G.tick % 11 === 0) spawnRunDust(p.px, p.feetY, p.facing);
    } else {
      p.animPhase = 0;
    }

    return 'ok';
  }

  // ---------------------------------------------------------------------
  // Instant page warps
  // ---------------------------------------------------------------------

  // If the entry spot overlaps solid tiles (for example jumping across the
  // edge into a walled column), lift onto the floor if possible, otherwise
  // push right out of the left-edge wall, or find the nearest free cell.
  function resolveEntryOverlap(p) {
    const collides = () =>
      boxHitsSolid(p.px - PLAYER_HALF_W, p.feetY - PLAYER_H, p.px + PLAYER_HALF_W, p.feetY);
    if (!collides()) return;

    for (let d = 1; d <= 64; d++) {
      const y = p.feetY - d;
      if (y < PLAYER_H) break;
      if (!boxHitsSolid(p.px - PLAYER_HALF_W, y - PLAYER_H, p.px + PLAYER_HALF_W, y)) {
        p.feetY = y;
        const top = findFloorUnder(y, 0.02);
        if (top !== null) {
          p.feetY = top;
          p.mode = 'ground';
          p.onGround = true;
          p.vy = 0;
          p.jumpPhase = '';
        }
        return;
      }
    }

    for (let d = 1; d <= 8 * CELL; d++) {
      const x = p.px + d;
      if (x + PLAYER_HALF_W > W) break;
      if (!boxHitsSolid(x - PLAYER_HALF_W, p.feetY - PLAYER_H, x + PLAYER_HALF_W, p.feetY)) {
        p.px = x;
        return;
      }
    }

    const cx0 = clamp(Math.floor(p.px / CELL) + 1, 1, 3);
    const cy0 = clamp(Math.floor((p.feetY - PLAYER_H / 2) / CELL) + 1, 1, ROWS);
    let best = null;
    for (let rad = 0; rad <= ROWS && !best; rad++) {
      for (let dy = -rad; dy <= rad && !best; dy++) {
        for (let dx = 0; dx <= 2 && !best; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
          const cx = cx0 + dx;
          const cy = cy0 + dy;
          if (cx < 1 || cx > COLS || cy < 1 || cy > ROWS) continue;
          if (isSolidCell(cx, cy)) continue;
          const x = (cx - 0.5) * CELL;
          const y = cy * CELL;
          if (!boxHitsSolid(x - PLAYER_HALF_W, y - PLAYER_H, x + PLAYER_HALF_W, y)) {
            best = { x, y };
          }
        }
      }
    }
    if (best) {
      p.px = best.x;
      p.feetY = best.y;
      p.vx = 0;
      p.vy = 0;
      p.jumpPhase = '';
      const top = findFloorUnder(p.feetY, 0.02);
      p.mode = top !== null ? 'ground' : 'fall';
      p.onGround = p.mode === 'ground';
      if (top !== null) p.feetY = top;
    }
  }

  function warpToNextPage(nx) {
    const p = G.player;
    const overshoot = clamp(nx + PLAYER_HALF_W - W, 0, 8);
    const wasRising = p.mode === 'rise';
    const prevVy = p.vy;

    // Direct cut: the next page is loaded and drawn on this very tick.
    loadScreenData(G.screenIndex + 1);
    G.warpCount += 1;

    p.px = PLAYER_HALF_W + 1 + overshoot;
    if (wasRising) {
      p.mode = 'fall';
      p.onGround = false;
      p.jumpPhase = '';
      p.vy = -3;
      p.coyote = 0;
      p.airTicks = 0;
    } else if (p.mode === 'fall') {
      p.vy = prevVy;
    }

    resolveEntryOverlap(p);

    const top = findFloorUnder(p.feetY, 0.02);
    if (p.mode === 'ground') {
      if (top === null) {
        p.mode = 'fall';
        p.onGround = false;
        p.vy = 0;
        p.coyote = 0;
        p.airTicks = 0;
      } else {
        p.feetY = top;
      }
    } else if (top !== null && Math.abs(top - p.feetY) < 0.02 && p.vy >= 0) {
      landAt(top, true);
    }

    G.fx.warpTicks = WARP_FX_TICKS;
    G.fx.warpY = clamp(p.feetY - 16, 24, PLAY_H - 24);
    spawnWarpBurst(G.fx.warpY);
    sfx.transition();
    collectPickup();
    syncUi(true);
  }

  // ---------------------------------------------------------------------
  // Input processing
  // ---------------------------------------------------------------------

  function clearInputs() {
    for (const a of ACTION_NAMES) held[a] = false;
    fireTimers.fire1 = 0;
    fireTimers.fire2 = 0;
    fireTimers.fire3 = 0;
    fireRequests.length = 0;
    if (G.player) G.player.jumpBuffer = null;
  }

  function pushFireRequest(type) {
    if (fireRequests.length >= 4) fireRequests.shift();
    fireRequests.push(type);
  }

  function pressAction(rawAction) {
    if (G.phase !== 'playing') return false;
    const action = normalizeAction(rawAction);
    if (!action) return false;
    if (held[action]) return false;
    held[action] = true;

    if (action === 'jump1' || action === 'jump2') {
      G.player.jumpBuffer = { hops: action === 'jump2' ? 2 : 1, ttl: JUMP_BUFFER_TICKS };
    } else if (action === 'fire1' || action === 'fire2' || action === 'fire3') {
      pushFireRequest(Number(action.slice(4)));
      fireTimers[action] = FIRE_REPEAT;
    }
    return true;
  }

  function releaseAction(rawAction) {
    const action = normalizeAction(rawAction);
    if (!action) return;
    held[action] = false;
    if (fireTimers[action] != null) fireTimers[action] = 0;
  }

  function tickHeldInputs() {
    for (const a of FIRE_ACTIONS) {
      if (!held[a]) continue;
      if (fireTimers[a] > 0) fireTimers[a] -= 1;
      if (fireTimers[a] <= 0) {
        if (fireRequests.length === 0) pushFireRequest(Number(a.slice(4)));
        fireTimers[a] = FIRE_REPEAT;
      }
    }
  }

  function attemptFire(type) {
    const p = G.player;
    if (G.playerBullet.active) return false;
    if (p.ammo[type - 1] < 1) {
      sfx.empty();
      return false;
    }
    p.ammo[type - 1] -= 1;
    const dir = p.facing;
    const bx = p.px + dir * (PLAYER_HALF_W + 8);
    const by = p.feetY - 16;
    spawnBullet(G.playerBullet, bx, by, type, dir, -1);
    spawnMuzzleFlash(bx, by, dir, type);
    sfx.shoot(type);
    return true;
  }

  function processFireRequests() {
    if (!fireRequests.length) return;
    const type = fireRequests.shift();
    attemptFire(type);
  }

  // ---------------------------------------------------------------------
  // One simulation tick
  // ---------------------------------------------------------------------

  function stepTick() {
    if (G.phase !== 'playing') return;
    G.tick += 1;

    tickHeldInputs();

    // 1. Player movement (may warp straight to the next page).
    const move = stepPlayer();
    if (move === 'warp') return;

    // 2. Pickups in the cell occupied by the player's body centre.
    collectPickup();

    // 3. Shooting.
    processFireRequests();
    updateBullet(G.playerBullet, true, -1);

    // 4. Enemies decide to fire when they share the player's row.
    const cell = playerCell();
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (e.flash > 0) e.flash -= 1;
      if (e.alive && !e.bullet.active && e.y === cell.y) {
        const dir = e.x < cell.x ? 1 : -1;
        const ex = (e.x - 0.5) * CELL;
        const ey = (e.y - 0.5) * CELL;
        spawnBullet(e.bullet, ex + dir * (CELL / 2), ey, e.tier, dir, e.id);
        sfx.enemyShoot(e.tier);
      }
    }

    // 5. Every enemy bullet moves (including ones just fired).
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (e.bullet.active) updateBullet(e.bullet, false, e.id);
    }

    // 6. Cosmetic particles and FX timers.
    updateParticles();

    // 7. Lose takes precedence if the last enemy and the player fall together.
    const p = G.player;
    if (p.energy < 1) {
      finishRun('lose');
      return;
    }
    if (G.screenIndex === G.campaign.screens - 1 && aliveEnemyCount() === 0) {
      finishRun('win');
      return;
    }

    syncUi(false);
  }

  // ---------------------------------------------------------------------
  // Rendering (640 x 400 framebuffer)
  // ---------------------------------------------------------------------

  function drawSprite(key, x, y, flip, flash) {
    const c = sprite(key, !!flip, !!flash);
    if (c) ctx.drawImage(c, x | 0, y | 0);
  }

  function drawBullet(b, weaponImages) {
    if (!b.active) return;
    const key = weaponImages[b.type - 1];
    if (!key) return;

    // Short light trail behind the 32x32 projectile sprite.
    const col = b.type === 1 ? FX.amber : b.type === 2 ? FX.orange : FX.cyan;
    ctx.save();
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.42;
    const x1 = b.x - b.dir * 24;
    const x2 = b.x - b.dir * 10;
    ctx.fillRect(Math.round(Math.min(x1, x2)), Math.round(b.y - 1), 14, 2);
    ctx.globalAlpha = 0.2;
    const x3 = b.x - b.dir * 38;
    const x4 = b.x - b.dir * 24;
    ctx.fillRect(Math.round(Math.min(x3, x4)), Math.round(b.y - 1), 14, 2);
    ctx.restore();

    drawSprite(
      key,
      Math.round(b.x - CELL / 2),
      Math.round(b.y - CELL / 2),
      b.dir < 0,
      false
    );
  }

  function drawHud() {
    const p = G.player;
    const tiles = G.campaign.tileImages;

    // Opaque classic HUD band + white separator, all doubled to 640x400.
    ctx.fillStyle = '#000';
    ctx.fillRect(0, PLAY_H, W, H - PLAY_H);
    ctx.fillStyle = color(C_WHITE);
    ctx.fillRect(0, PLAY_H, W, 2);

    // Icons, where MenuBaixo puts them (scaled 2x).
    drawSprite(tiles['8'], 4, 318, false, false);
    drawSprite(tiles['9'], 44, 320, false, false);
    drawSprite(tiles['10'], 76, 320, false, false);
    drawSprite(tiles['14'], 114, 318, false, false);

    // Green HUD floor, rows 360..399.
    ctx.fillStyle = color(C_GREEN);
    ctx.fillRect(0, 360, W, 40);

    const a1 = clamp(p.ammo[0] | 0, 0, MAX_STAT);
    const a2 = clamp(p.ammo[1] | 0, 0, MAX_STAT);
    const a3 = clamp(p.ammo[2] | 0, 0, MAX_STAT);
    const en = clamp(p.energy | 0, 0, MAX_STAT);

    // Ammo 1, 2, 3 red tens.
    ctx.fillStyle = color(C_RED);
    for (let cnt = 1; cnt <= Math.floor(a1 / 10); cnt++) ctx.fillRect(4, 400 - cnt * 2, 34, 2);
    for (let cnt = 1; cnt <= Math.floor(a2 / 10); cnt++) ctx.fillRect(44, 400 - cnt * 2, 34, 2);
    for (let cnt = 1; cnt <= Math.floor(a3 / 10); cnt++) ctx.fillRect(84, 400 - cnt * 2, 34, 2);

    // Ammo 1, 2, 3 blue units.
    ctx.fillStyle = color(C_BLUE);
    for (let cnt = 1; cnt <= a1 % 10; cnt++) ctx.fillRect(32, 400 - cnt * 4, 6, 2);
    for (let cnt = 1; cnt <= a2 % 10; cnt++) ctx.fillRect(72, 400 - cnt * 4, 6, 2);
    for (let cnt = 1; cnt <= a3 % 10; cnt++) ctx.fillRect(112, 400 - cnt * 4, 6, 2);

    // Energy: red tens, yellow units.
    ctx.fillStyle = color(C_RED);
    for (let cnt = 1; cnt <= Math.floor(en / 10); cnt++) ctx.fillRect(120, 400 - cnt * 2, 34, 2);
    ctx.fillStyle = color(C_YELLOW);
    for (let cnt = 1; cnt <= en % 10; cnt++) ctx.fillRect(124, 400 - cnt * 4, 26, 2);
  }

  function drawParticles() {
    const list = G.fx.particles;
    if (!list.length) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, PLAY_H);
    ctx.clip();
    for (let i = 0; i < list.length; i++) {
      const q = list[i];
      ctx.globalAlpha = clamp(q.life / q.maxLife, 0, 1);
      ctx.fillStyle = q.color;
      ctx.fillRect(Math.round(q.x - q.size / 2), Math.round(q.y - q.size / 2), q.size, q.size);
    }
    ctx.restore();
  }

  function render() {
    const p = G.player;
    const c = G.campaign;
    const tiles = c.tileImages;

    // Night backdrop from TopDog 2's BKCEU.BK, 2x nearest-neighbour.
    if (bgReady) ctx.drawImage(bgImage, 0, 0, W, H);
    else {
      ctx.fillStyle = '#050b16';
      ctx.fillRect(0, 0, W, H);
    }
    // Gentle night veil over the backdrop so the VGA sprites pop.
    ctx.fillStyle = 'rgba(3, 7, 18, 0.22)';
    ctx.fillRect(0, 0, W, PLAY_H);

    // Map tiles. Enemy cells (2..7) are drawn from live enemy state below.
    for (let y = 1; y <= ROWS; y++) {
      for (let x = 1; x <= COLS; x++) {
        const t = G.map[mapIndex(x, y)];
        if (t === 0) continue;
        if (t >= 2 && t <= 7) continue;
        const key = tiles[String(t)];
        if (key) drawSprite(key, (x - 1) * CELL, (y - 1) * CELL, false, false);
      }
    }

    // Enemies. Natural art faces right; enemies at or to the right of the
    // player are mirrored to face left (classic ShowMap's cntx >= px rule).
    const cell = playerCell();
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (!e.alive) continue;
      const key = tiles[String(e.tile)];
      if (!key) continue;
      const ex = (e.x - 1) * CELL;
      const ey = (e.y - 1) * CELL;
      const flip = e.x >= cell.x;
      drawSprite(key, ex, ey, flip, false);
      if (e.flash > 0) {
        ctx.save();
        ctx.globalAlpha = clamp(e.flash / 8, 0, 1) * 0.85;
        drawSprite(key, ex, ey, flip, true);
        ctx.restore();
      }
    }

    // Player. Natural SuperDog faces right; flip when facing left. A tiny
    // one-pixel run bob adds life without touching the sprite art.
    let bob = 0;
    if (p.mode === 'ground' && Math.abs(p.vx) > 0.6) {
      bob = -Math.round(Math.abs(Math.sin(p.animPhase)));
    }
    drawSprite(
      tiles['1'],
      Math.round(p.px - CELL / 2),
      Math.round(p.feetY - CELL) + bob,
      p.facing === -1,
      false
    );

    // Projectiles (weapon images from Level.W1..W3).
    drawBullet(G.playerBullet, c.weaponImages);
    for (let i = 0; i < G.enemies.length; i++) {
      const eb = G.enemies[i].bullet;
      if (eb.active) drawBullet(eb, c.weaponImages);
    }

    drawParticles();

    // Instant warp flash on the left edge of the newly loaded page.
    if (G.fx.warpTicks > 0) {
      const a = clamp(G.fx.warpTicks / WARP_FX_TICKS, 0, 1);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, PLAY_H);
      ctx.clip();
      const grad = ctx.createLinearGradient(0, 0, 150, 0);
      grad.addColorStop(0, 'rgba(125, 239, 255, ' + (0.5 * a).toFixed(3) + ')');
      grad.addColorStop(0.45, 'rgba(125, 239, 255, ' + (0.16 * a).toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(125, 239, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 150, PLAY_H);
      ctx.fillStyle = 'rgba(220, 252, 255, ' + (0.85 * a).toFixed(3) + ')';
      ctx.fillRect(0, Math.round(G.fx.warpY) - 34, 4, 68);
      ctx.restore();
    }

    drawHud();

    // Damage feedback: a brief red wash.
    if (G.fx.hurtTicks > 0) {
      const a = G.fx.hurtTicks / HURT_FX_TICKS;
      ctx.fillStyle = 'rgba(255, 70, 96, ' + (0.12 * a).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  // ---------------------------------------------------------------------
  // Overlays & DOM UI
  // ---------------------------------------------------------------------

  let lastUiKey = '';

  function overlayCard(extraClass, kicker, title, body, actions) {
    return (
      '<div class="overlay-card ' +
      extraClass +
      '">' +
      '<div class="overlay-kicker">' +
      escapeHtml(kicker) +
      '</div>' +
      '<h2>' +
      escapeHtml(title) +
      '</h2>' +
      body +
      '<div class="overlay-actions">' +
      actions +
      '</div>' +
      '</div>'
    );
  }

  function markPreviewCard() {
    if (!els.overlay) return;
    const cards = els.overlay.querySelectorAll('[data-campaign]');
    for (const card of cards) {
      const isCurrent = Number(card.dataset.campaign) === G.previewIndex;
      card.classList.toggle('is-preview', isCurrent);
      card.setAttribute('aria-current', isCurrent ? 'true' : 'false');
    }
  }

  function menuHtml() {
    const cards = DATA.campaigns
      .map((c, i) => {
        const info = CAMPAIGN_INFO[i];
        const label = escapeHtml(c.label);
        return (
          '<button type="button" class="campaign-btn" data-campaign="' +
          i +
          '" aria-label="Play campaign ' +
          label +
          '">' +
          '<span class="campaign-index">0' +
          (i + 1) +
          '</span>' +
          '<span class="campaign-info"><strong>' +
          label +
          '</strong><small>' +
          info.screens +
          ' pages · ' +
          info.enemyCount +
          ' enemies' +
          (info.patched ? ' · accessible fix' : '') +
          '</small></span>' +
          '<span class="campaign-go" aria-hidden="true">▶</span>' +
          '</button>'
        );
      })
      .join('');

    const patched = DATA.campaigns.some((c) => c.id === 'SILVIA2');
    return (
      '<div class="menu-card">' +
      '<div class="menu-kicker">TOPDOG 2 · NIGHTFALL REMASTER · 640×400</div>' +
      '<h1 class="menu-title">TOP<span>DOG</span><em>2</em></h1>' +
      '<p class="menu-sub">Choose a campaign and take SuperDog across every page. Smooth continuous movement, 32×32 sprites upscaled from the original 16×16 art, and instant page warps.</p>' +
      '<div class="campaign-grid" role="list" aria-label="Campaigns">' +
      cards +
      '</div>' +
      '<p class="menu-hint"><kbd>←</kbd> <kbd>→</kbd> run · <kbd>Space</kbd> jump 2 · <kbd>Enter</kbd> jump 1 · <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> fire</p>' +
      '<p class="menu-foot">Hover or focus a campaign to preview its first page. Original maps, HUD, VGA BIOS palette and sprites (2× EPX-upscaled); night backdrop from the unfinished TopDog 2 editor.' +
      (patched ? ' SILVIA2 includes one accessibility fix so its final boss can be reached.' : '') +
      '</p>' +
      '</div>'
    );
  }

  function focusElement(el) {
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
    } catch (_) {
      try {
        el.focus();
      } catch (__) {
        /* ignore */
      }
    }
  }

  function focusCanvas() {
    focusElement(canvas);
  }

  function hideOverlay() {
    els.overlay.hidden = true;
    els.overlay.innerHTML = '';
    els.overlay.className = 'overlay';
  }

  function setMenuPreview(index) {
    const i = clamp(index | 0, 0, DATA.campaigns.length - 1);
    const c = DATA.campaigns[i];
    G.previewIndex = i;
    G.campaignIndex = i;
    G.campaign = c;
    G.result = null;
    G.tick = 0;
    resetFx();

    const p = G.player;
    p.energy = MAX_STAT;
    p.ammo = c.startAmmo.slice();
    p.points = 0;
    p.facing = 1;

    loadScreenData(0);
    placePlayerAtStart();
    collectPickup();

    markPreviewCard();
    syncUi(true);
  }

  function showMenu() {
    clearInputs();
    G.phase = 'menu';
    G.result = null;
    els.overlay.hidden = false;
    els.overlay.className = 'overlay overlay--menu';
    els.overlay.setAttribute('aria-label', 'TopDog 2 campaign menu');
    els.overlay.innerHTML = menuHtml();

    setMenuPreview(G.previewIndex);

    const cards = els.overlay.querySelectorAll('[data-campaign]');
    for (const card of cards) {
      const idx = Number(card.dataset.campaign);
      card.addEventListener('mouseenter', () => {
        if (G.phase === 'menu') setMenuPreview(idx);
      });
      card.addEventListener('focus', () => {
        if (G.phase === 'menu') setMenuPreview(idx);
      });
      card.addEventListener('click', () => {
        sfx.unlock();
        sfx.click();
        startCampaign(idx);
      });
    }

    markPreviewCard();
    syncUi(true);
    const current = els.overlay.querySelector('[data-campaign="' + G.previewIndex + '"]');
    focusElement(current || cards[0]);
  }

  function startCampaign(index) {
    const c = DATA.campaigns[index];
    if (!c) return;
    clearInputs();
    G.campaignIndex = index;
    G.previewIndex = index;
    G.campaign = c;
    G.result = null;
    G.tick = 0;
    G.warpCount = 0;
    resetFx();

    const p = G.player;
    p.energy = MAX_STAT;
    p.ammo = c.startAmmo.slice();
    p.points = 0;
    p.facing = 1;

    loadScreenData(0);
    placePlayerAtStart();
    collectPickup();

    // No fade-in: the first page is live immediately.
    G.phase = 'playing';
    hideOverlay();
    tickAcc = 0;
    sfx.start();
    syncUi(true);
    focusCanvas();
  }

  function pauseGame() {
    if (G.phase !== 'playing') return;
    clearInputs();
    G.phase = 'paused';
    tickAcc = 0;

    els.overlay.hidden = false;
    els.overlay.className = 'overlay overlay--pause';
    els.overlay.setAttribute('aria-label', 'Game paused');
    els.overlay.innerHTML = overlayCard(
      'overlay-card--pause',
      G.campaign.label + ' · Page ' + (G.screenIndex + 1) + ' / ' + G.campaign.screens,
      'Paused',
      '<p>The simulation is frozen. Energy, ammo, particles and every bullet stay exactly where you left them.</p>',
      '<button type="button" class="btn btn-primary" data-act="resume">Resume</button>' +
        '<button type="button" class="btn" data-act="restart">Restart campaign</button>' +
        '<button type="button" class="btn btn-ghost" data-act="quit">Abandon</button>' +
        '<button type="button" class="btn btn-ghost" data-act="menu">Choose campaign</button>'
    );

    bindOverlayActions(els.overlay, {
      resume: resumeGame,
      restart: () => startCampaign(G.campaignIndex),
      quit: () => finishRun('quit'),
      menu: showMenu,
    });

    syncUi(true);
    focusElement(els.overlay.querySelector('[data-act="resume"]'));
  }

  function resumeGame() {
    if (G.phase !== 'paused') return;
    hideOverlay();
    G.phase = 'playing';
    clearInputs();
    tickAcc = 0;
    syncUi(true);
    focusCanvas();
  }

  function finishRun(kind) {
    if (G.phase === 'result') return;
    clearInputs();
    G.phase = 'result';
    G.result = {
      kind,
      campaignIndex: G.campaignIndex,
      screenIndex: G.screenIndex,
      points: G.player.points,
      energy: G.player.energy,
    };
    if (kind === 'win') sfx.win();
    else if (kind === 'lose') sfx.lose();
    else sfx.quit();
    showResultOverlay();
    syncUi(true);
  }

  function showResultOverlay() {
    const r = G.result;
    const c = G.campaign;
    let kindClass = 'overlay-card--quit';
    let kicker = 'Campaign abandoned';
    let title = 'Cobarde, Desististe';
    let copy = 'You left ' + escapeHtml(c.label) + ' before the end. The enemies are still out there.';
    if (r.kind === 'win') {
      kindClass = 'overlay-card--win';
      kicker = 'Campaign complete';
      title = 'Parabéns, passaste!';
      copy = 'Every enemy is down. SuperDog cleared ' + escapeHtml(c.label) + '.';
    } else if (r.kind === 'lose') {
      kindClass = 'overlay-card--lose';
      kicker = 'Energy depleted';
      title = 'PALHAÇÃO, PERDES-TE';
      copy = 'The energy bar ran dry on ' + escapeHtml(c.label) + ', page ' + (r.screenIndex + 1) + '.';
    }

    const hasNext = r.kind === 'win' && r.campaignIndex < DATA.campaigns.length - 1;
    const primary = hasNext
      ? '<button type="button" class="btn btn-primary" data-act="next">Next campaign</button>'
      : '<button type="button" class="btn btn-primary" data-act="replay">' +
        (r.kind === 'win' ? 'Play again' : 'Try again') +
        '</button>';
    const replaySecondary = hasNext
      ? '<button type="button" class="btn" data-act="replay">Play again</button>'
      : '';
    const actions =
      primary + replaySecondary + '<button type="button" class="btn btn-ghost" data-act="menu">Choose campaign</button>';

    const body =
      '<div class="result-points">' +
      r.points +
      ' PONTOS</div>' +
      '<p class="result-meta">' +
      escapeHtml(c.label) +
      ' · Page ' +
      (r.screenIndex + 1) +
      ' / ' +
      c.screens +
      ' · Energy ' +
      Math.max(0, r.energy) +
      '</p>' +
      '<p>' +
      copy +
      '</p>';

    els.overlay.hidden = false;
    els.overlay.className = 'overlay overlay--result overlay--' + r.kind;
    els.overlay.setAttribute('aria-label', 'Campaign result');
    els.overlay.innerHTML = overlayCard(kindClass, kicker, title, body, actions);

    bindOverlayActions(els.overlay, {
      replay: () => startCampaign(r.campaignIndex),
      next: () => startCampaign(Math.min(DATA.campaigns.length - 1, r.campaignIndex + 1)),
      menu: showMenu,
    });

    focusElement(els.overlay.querySelector('.btn-primary'));
  }

  function bindOverlayActions(root, handlers) {
    const buttons = root.querySelectorAll('[data-act]');
    for (const btn of buttons) {
      btn.addEventListener('click', () => {
        const act = btn.dataset.act;
        const fn = handlers[act];
        if (!fn) return;
        sfx.unlock();
        sfx.click();
        fn();
      });
    }
  }

  // ---------------------------------------------------------------------
  // Sidebar / overlay sync
  // ---------------------------------------------------------------------

  function cabinetModeLabel() {
    if (G.phase === 'menu') return 'ATTRACT MODE';
    if (G.phase === 'playing') return 'PLAYING';
    if (G.phase === 'paused') return 'PAUSED';
    if (G.phase === 'result' && G.result) {
      if (G.result.kind === 'win') return 'VICTORY';
      if (G.result.kind === 'lose') return 'GAME OVER';
      return 'ABANDONED';
    }
    return '';
  }

  function syncUi(force) {
    const p = G.player;
    const c = G.campaign;
    const alive = aliveEnemyCount();
    const total = G.enemies.length;
    const uiKey = [
      G.phase,
      G.campaignIndex,
      G.previewIndex,
      G.screenIndex,
      Math.round(p.energy),
      p.ammo[0],
      p.ammo[1],
      p.ammo[2],
      p.points,
      alive,
      total,
      G.result ? G.result.kind : '',
      bgReady ? 'bg' : 'nobg',
    ].join('|');
    if (!force && uiKey === lastUiKey) return;
    lastUiKey = uiKey;

    els.body.dataset.phase = G.phase;
    els.cabMode.textContent = cabinetModeLabel();

    const pageLabel = 'Page ' + (G.screenIndex + 1) + ' / ' + c.screens;
    els.missionScreen.textContent = pageLabel;
    els.missionTitle.textContent = c.label;
    els.missionAuthor.textContent = 'Map by ' + c.author;
    els.missionBlurb.textContent = BLURBS[c.id] || 'Clear every page and defeat the final boss.';

    els.statEnergy.textContent = Math.max(0, Math.round(p.energy)) + ' / ' + MAX_STAT;
    els.statAmmo.textContent = p.ammo[0] + ' / ' + p.ammo[1] + ' / ' + p.ammo[2];
    els.statEnemies.textContent = String(alive);
    els.statPoints.textContent = String(p.points);
    els.statEnergy.classList.toggle('is-low', p.energy <= 40);

    const canPause = G.phase === 'playing' || G.phase === 'paused';
    els.btnPause.disabled = !canPause;
    els.btnPause.textContent = G.phase === 'paused' ? 'Resume (Esc)' : 'Pause (Esc)';
    els.btnMenu.disabled = G.phase === 'menu';
  }

  // ---------------------------------------------------------------------
  // Event wiring
  // ---------------------------------------------------------------------

  let soundEnabled = true;

  function mapEventKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return null;
    const key = e.key;
    if (key === 'ArrowLeft') return 'left';
    if (key === 'ArrowRight') return 'right';
    if (key === ' ' || key === 'Spacebar' || e.code === 'Space') return 'jump2';
    if (key === 'Enter') return 'jump1';
    if (key === 'a' || key === 'A') return 'fire1';
    if (key === 's' || key === 'S') return 'fire2';
    if (key === 'd' || key === 'D') return 'fire3';
    return null;
  }

  function isEditableTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  window.addEventListener('pointerdown', () => sfx.unlock(), { capture: true, passive: true });

  window.addEventListener('keydown', (e) => {
    if (isEditableTarget(e.target)) return;
    const action = mapEventKey(e);

    if (action) {
      if (G.phase === 'playing') {
        e.preventDefault();
        sfx.unlock();
        if (e.repeat) return;
        pressAction(action);
        return;
      }
      // Menu / paused / result: let Space / Enter activate the focused
      // overlay button (jump keys must not fire the game while paused).
      return;
    }

    if (e.key === 'Escape' || e.key === 'Esc') {
      if (G.phase === 'playing') {
        e.preventDefault();
        pauseGame();
      } else if (G.phase === 'paused') {
        e.preventDefault();
        resumeGame();
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    const action = mapEventKey(e);
    if (action) releaseAction(action);
  });

  window.addEventListener('blur', () => {
    clearInputs();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearInputs();
  });

  // Sidebar buttons.
  els.btnPause.addEventListener('click', () => {
    if (G.phase === 'playing') pauseGame();
    else if (G.phase === 'paused') resumeGame();
  });

  els.btnMenu.addEventListener('click', () => {
    if (G.phase === 'menu') return;
    sfx.unlock();
    sfx.click();
    showMenu();
  });

  // Top bar toggles.
  function updatePaletteButton() {
    const isBios = paletteName === 'bios';
    els.btnPalette.textContent = isBios ? 'Palette: VGA BIOS' : 'Palette: Paint 6×6×6';
    els.btnPalette.title = isBios
      ? 'Authentic VGA BIOS palette (click for the alternate Paint palette)'
      : 'Alternate Paint 6×6×6 palette (click for the authentic VGA BIOS palette)';
  }

  els.btnPalette.addEventListener('click', () => {
    sfx.unlock();
    sfx.click();
    paletteName = paletteName === 'bios' ? 'paint' : 'bios';
    updatePaletteButton();
    render();
  });

  els.btnSound.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    sfx.setEnabled(soundEnabled);
    els.btnSound.textContent = soundEnabled ? 'Sound: On' : 'Sound: Off';
    els.btnSound.setAttribute('aria-pressed', soundEnabled ? 'true' : 'false');
    if (soundEnabled) sfx.click();
  });

  // Touch controls.
  const touchButtons = els.touchControls.querySelectorAll('[data-action]');
  for (const btn of touchButtons) {
    const action = btn.dataset.action;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sfx.unlock();
      btn.classList.add('is-down');
      pressAction(action);
      try {
        btn.setPointerCapture(e.pointerId);
      } catch (_) {
        /* ignore */
      }
    });
    const up = (e) => {
      if (e) e.preventDefault();
      btn.classList.remove('is-down');
      releaseAction(action);
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', () => {
      btn.classList.remove('is-down');
      releaseAction(action);
    });
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Clicking the canvas keeps keyboard focus on the game.
  canvas.addEventListener('pointerdown', () => {
    if (G.phase === 'playing') focusCanvas();
  });

  // ---------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------

  let frozen = false;
  let tickAcc = 0;
  let lastTime = performance.now();

  function advanceOneTick() {
    if (G.phase === 'playing') stepTick();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(80, Math.max(0, now - lastTime));
    lastTime = now;

    if (!frozen && G.phase === 'playing') {
      tickAcc += dt;
      let guard = 0;
      while (tickAcc >= TICK_MS && guard < 5) {
        tickAcc -= TICK_MS;
        guard += 1;
        advanceOneTick();
        if (G.phase !== 'playing') {
          tickAcc = 0;
          break;
        }
      }
      if (guard >= 5) tickAcc = 0;
    } else {
      tickAcc = 0;
    }

    render();
  }

  // ---------------------------------------------------------------------
  // Debug / test API
  // ---------------------------------------------------------------------

  const EXPORT_CONSTANTS = Object.freeze({
    W,
    H,
    PLAY_H,
    CELL,
    COLS,
    ROWS,
    WALL_START,
    MAX_STAT,
    TICK_MS,
    SPRITE_SIZE: CELL,
    RUN_SPEED,
    RUN_ACCEL,
    RUN_DECEL,
    AIR_ACCEL,
    AIR_DECEL,
    GRAVITY,
    MAX_FALL,
    JUMP_RISE_TICKS,
    JUMP_HOLD_BASE,
    JUMP_HOLD_PER_TILE,
    COYOTE_TICKS,
    JUMP_BUFFER_TICKS,
    BULLET_SPEED,
    ENEMY_BULLET_SPEED,
    FIRE_REPEAT,
    PLAYER_HALF_W,
    PLAYER_H,
    ENEMY_INSET_X,
    ENEMY_INSET_TOP,
    BULLET_HALF_W,
    BULLET_HALF_H,
    WARP_FX_TICKS,
    HURT_FX_TICKS,
  });

  function bulletSnapshot(b) {
    return b.active ? { x: b.x, y: b.y, dir: b.dir, dirValue: b.dir, type: b.type, owner: b.owner } : null;
  }

  function startPage(campaignIndex, screenIndex) {
    const idx = clamp(campaignIndex | 0, 0, DATA.campaigns.length - 1);
    const c = DATA.campaigns[idx];
    clearInputs();
    G.campaignIndex = idx;
    G.previewIndex = idx;
    G.campaign = c;
    G.result = null;
    G.tick = 0;
    G.warpCount = 0;
    resetFx();
    const p = G.player;
    p.energy = MAX_STAT;
    p.ammo = c.startAmmo.slice();
    p.points = 0;
    p.facing = 1;
    loadScreenData(clamp(screenIndex | 0, 0, c.screens - 1));
    placePlayerAtStart();
    collectPickup();
    G.phase = 'playing';
    hideOverlay();
    tickAcc = 0;
    syncUi(true);
    render();
  }

  function stateSnapshot() {
    const p = G.player;
    const cell = playerCell();
    return {
      phase: G.phase,
      campaignIndex: G.campaignIndex,
      campaignId: G.campaign.id,
      screenIndex: G.screenIndex,
      screenCount: G.campaign.screens,
      previewIndex: G.previewIndex,
      tick: G.tick,
      warpCount: G.warpCount,
      palette: paletteName,
      soundEnabled,
      backgroundReady: bgReady,
      player: {
        px: p.px,
        feetY: p.feetY,
        vx: p.vx,
        vy: p.vy,
        onGround: p.onGround,
        mode: p.mode,
        jumpPhase: p.jumpPhase,
        jumpTicks: p.jumpTicks,
        airTicks: p.airTicks,
        coyote: p.coyote,
        jumpBuffer: p.jumpBuffer ? p.jumpBuffer.hops : 0,
        facing: p.facing === 1 ? 'right' : 'left',
        facingValue: p.facing,
        supported: findFloorUnder(p.feetY, 0.02) !== null,
        cell: { x: cell.x, y: cell.y },
        energy: p.energy,
        ammo: p.ammo.slice(),
        points: p.points,
      },
      enemies: G.enemies.map((e) => ({
        id: e.id,
        x: e.x,
        y: e.y,
        tile: e.tile,
        tier: e.tier,
        boss: e.boss,
        hp: e.hp,
        maxHp: e.maxHp,
        alive: e.alive,
        flash: e.flash,
        bullet: bulletSnapshot(e.bullet),
      })),
      playerBullet: bulletSnapshot(G.playerBullet),
      map: Array.from(G.map),
      fx: {
        particles: G.fx.particles.length,
        warpTicks: G.fx.warpTicks,
        hurtTicks: G.fx.hurtTicks,
      },
      result: G.result ? Object.assign({}, G.result) : null,
      overlay: {
        hidden: els.overlay.hidden,
        className: els.overlay.className,
        acts: Array.from(els.overlay.querySelectorAll('[data-act]')).map((b) => b.dataset.act),
        campaigns: Array.from(els.overlay.querySelectorAll('[data-campaign]')).map((b) => Number(b.dataset.campaign)),
        preview: (() => {
          const cur = els.overlay.querySelector('.campaign-btn.is-preview');
          return cur ? Number(cur.dataset.campaign) : -1;
        })(),
      },
    };
  }

  function debugWarp(col, row) {
    const p = G.player;
    const cx = clamp(col | 0, 1, COLS);
    const cy = clamp(row | 0, 1, ROWS);
    p.px = (cx - 0.5) * CELL;
    p.feetY = cy * CELL;
    p.vx = 0;
    p.vy = 0;
    p.jumpBuffer = null;
    p.coyote = 0;
    p.airTicks = 0;
    p.jumpPhase = '';
    const top = findFloorUnder(p.feetY, 0.02);
    if (top !== null) {
      p.feetY = top;
      p.mode = 'ground';
      p.onGround = true;
    } else {
      p.mode = 'fall';
      p.onGround = false;
    }
    collectPickup();
    syncUi(true);
    render();
  }

  function debugWarpPx(px, feetY, opts) {
    const o = opts || {};
    const p = G.player;
    p.px = clamp(Number(px), PLAYER_HALF_W, W - PLAYER_HALF_W);
    p.feetY = clamp(Number(feetY), PLAYER_H, PLAY_H);
    p.vx = o.vx != null ? Number(o.vx) : 0;
    p.vy = o.vy != null ? Number(o.vy) : 0;
    if (o.facing === -1 || o.facing === 'left') p.facing = -1;
    else if (o.facing === 1 || o.facing === 'right') p.facing = 1;
    p.jumpBuffer = null;
    p.coyote = 0;
    p.airTicks = 0;
    const floor = findFloorUnder(p.feetY, 0.02);
    if (o.mode === 'rise') {
      p.mode = 'rise';
      p.onGround = false;
      p.jumpPhase = o.jumpPhase || 'hold';
      p.jumpRisePx = o.jumpRisePx != null ? Number(o.jumpRisePx) : CELL;
      p.riseTicks = o.riseTicks != null ? Number(o.riseTicks) : JUMP_RISE_TICKS;
      p.holdTicks = o.holdTicks != null ? Number(o.holdTicks) : JUMP_HOLD_BASE + JUMP_HOLD_PER_TILE;
      p.jumpTicks = p.jumpPhase === 'rise' ? 0 : p.riseTicks;
      p.jumpHoldT = 0;
      p.jumpStartFeet = p.feetY;
    } else if (o.mode === 'fall') {
      p.mode = 'fall';
      p.onGround = false;
      p.jumpPhase = '';
    } else if (floor !== null) {
      p.feetY = floor;
      p.mode = 'ground';
      p.onGround = true;
      p.vy = 0;
      p.jumpPhase = '';
    } else {
      p.mode = 'fall';
      p.onGround = false;
      p.jumpPhase = '';
    }
    collectPickup();
    syncUi(true);
    render();
  }

  window.TopDog = {
    version: 2,
    getState: stateSnapshot,
    constants: EXPORT_CONSTANTS,
    images: Object.keys(RAW_IMAGES),
    campaigns: DATA.campaigns.map((c, i) => ({
      id: c.id,
      label: c.label,
      author: c.author,
      screens: c.screens,
      startAmmo: c.startAmmo.slice(),
      enemyHp: c.enemyHp.slice(),
      bossHp: c.bossHp.slice(),
      patches: c.patches ? JSON.parse(JSON.stringify(c.patches)) : [],
      info: Object.assign({}, CAMPAIGN_INFO[i]),
    })),
    debug: {
      freeze(value) {
        frozen = !!value;
        tickAcc = 0;
      },
      step(n) {
        const count = n == null ? 1 : Math.max(0, n | 0);
        for (let i = 0; i < count; i++) advanceOneTick();
        render();
        return stateSnapshot();
      },
      press(action) {
        return pressAction(action);
      },
      release(action) {
        releaseAction(action);
      },
      tap(action, waitTicks) {
        const ok = pressAction(action);
        releaseAction(action);
        const wait = waitTicks == null ? 1 : waitTicks;
        if (wait > 0) {
          for (let i = 0; i < wait; i++) advanceOneTick();
          render();
        }
        return ok;
      },
      setRng(fn) {
        rng = typeof fn === 'function' ? fn : Math.random;
      },
      startCampaign(index) {
        startCampaign(index);
        render();
      },
      startPage(campaignIndex, screenIndex) {
        startPage(campaignIndex, screenIndex);
      },
      showMenu() {
        showMenu();
        render();
      },
      warp: debugWarp,
      warpPx: debugWarpPx,
      setStats(stats) {
        if (!stats) return;
        const p = G.player;
        if (stats.energy != null) p.energy = clamp(Math.round(stats.energy), 0, MAX_STAT);
        if (Array.isArray(stats.ammo)) {
          p.ammo = [0, 1, 2].map((i) =>
            clamp(stats.ammo[i] == null ? p.ammo[i] : Math.round(stats.ammo[i]), 0, MAX_STAT)
          );
        }
        if (stats.points != null) p.points = clamp(Math.round(stats.points), 0, 999999);
        syncUi(true);
        render();
      },
      defeatEnemies() {
        for (const e of G.enemies) {
          if (!e.alive) continue;
          e.hp = 0;
          e.alive = false;
          e.bullet.active = false;
          G.map[mapIndex(e.x, e.y)] = 0;
        }
        G.playerBullet.active = false;
        if (G.phase === 'playing' && G.screenIndex === G.campaign.screens - 1 && aliveEnemyCount() === 0) {
          finishRun('win');
        } else {
          syncUi(true);
          render();
        }
      },
      spriteInfo(key, flip, flash) {
        const c = sprite(key, !!flip, !!flash);
        if (!c) return null;
        return {
          key,
          width: c.width,
          height: c.height,
          bank: paletteName,
          hasBios: !!(SPRITE_BANKS.bios && SPRITE_BANKS.bios[key]),
          hasPaint: !!(SPRITE_BANKS.paint && SPRITE_BANKS.paint[key]),
        };
      },
      render() {
        render();
      },
    },
  };

  // ---------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------

  updatePaletteButton();
  showMenu();
  render();
  requestAnimationFrame(frame);
})();
