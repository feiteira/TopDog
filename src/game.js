/* TopDog — browser port of the 1998 DOS/Delphi game.
 * Behaviour mirrors DOG.PAS / PROCFILE.PAS from legacy/TopDog/TopDog.
 * This file is inlined into index.html by tools/build.py.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------------
  // Constants & data
  // ---------------------------------------------------------------------

  const DATA = JSON.parse(document.getElementById('topdog-data').textContent);

  const W = 320;
  const H = 200;
  const CELL = 16;
  const COLS = 20;
  const ROWS = 10;
  const WALL_START = 15;
  const MAX_STAT = 200;

  const TICK_MS = 1000 / 60;

  // Original idle loop timings, in 60 Hz ticks:
  // projectile = 1 pixel/tick (16 ticks per tile), jump/fall = 17 frames/tile.
  const WALK_TICKS = 8;
  const JUMP_TICKS = 17;
  const FALL_TICKS = 17;
  const FADE_OUT_TICKS = 14;
  const FADE_IN_TICKS = 14;

  const ARROW_REPEAT = WALK_TICKS;
  const FIRE_REPEAT = 6;
  const QUEUE_TTL = 36;
  const MAX_MOVE_QUEUE = 4;

  // Original colour indices used by MenuBaixo.
  const C_BLUE = 1;
  const C_GREEN = 2;
  const C_RED = 4;
  const C_YELLOW = 14;
  const C_WHITE = 15;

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
      'The original TopDog campaign: three guards, one Boss 1 and a clean run to the exit on the far right of each screen.',
    SILVIA:
      'A four-screen tour of the Sílvia maps with the original enemy stats. Watch for the guard perched to the right on the opening screen.',
    SILVIA2:
      'Seven enemies and two Boss 1 fights. One small accessibility fix opens the walled-off final boss chamber from the original map.',
    SILVIA3:
      'Nine enemies, including two bosses on the last screen. Several targets can only be hit from the right row while falling or jumping.',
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

  function makeSpriteCanvas(raw, palette, flipped) {
    const c = document.createElement('canvas');
    c.width = CELL;
    c.height = CELL;
    const g = c.getContext('2d');
    const img = g.createImageData(CELL, CELL);
    const d = img.data;
    for (let sy = 0; sy < CELL; sy++) {
      for (let sx = 0; sx < CELL; sx++) {
        const srcX = flipped ? CELL - 1 - sx : sx;
        // IMG payload is column-major: pixel(x,y) = payload[x*16 + y].
        const v = raw[srcX * CELL + sy];
        if (!v) continue;
        const pal = palette[v];
        const o = (sy * CELL + sx) * 4;
        d[o] = pal[0];
        d[o + 1] = pal[1];
        d[o + 2] = pal[2];
        d[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  const SPRITE_BANKS = {};
  for (const pname of Object.keys(PALETTES)) {
    const bank = {};
    for (const key of Object.keys(RAW_IMAGES)) {
      bank[key] = [
        makeSpriteCanvas(RAW_IMAGES[key], PALETTES[pname], false),
        makeSpriteCanvas(RAW_IMAGES[key], PALETTES[pname], true),
      ];
    }
    SPRITE_BANKS[pname] = bank;
  }

  function color(index) {
    return COLOR_STRINGS[paletteName][index];
  }

  function sprite(key, flip) {
    const bank = SPRITE_BANKS[paletteName];
    const pair = bank && bank[key];
    if (!pair) return null;
    return pair[flip ? 1 : 0];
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
        tone(170, 0.26, { type: 'triangle', vol: 0.03, to: 430 });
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
  // DOM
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

  // ---------------------------------------------------------------------
  // Game state
  // ---------------------------------------------------------------------

  function makeBullet() {
    return { active: false, type: 1, tx: 0, ty: 0, u: 0, dir: 1 };
  }

  function makePlayer() {
    return {
      px: 1,
      py: 1,
      facing: 1, // 1 = right, 0 = left (TurnRight in the Pascal source)
      energy: MAX_STAT,
      ammo: [0, 0, 0],
      points: 0,
      mode: 'idle', // idle | walk | jump | fall
      walkFromX: 1,
      walkToX: 1,
      walkTicks: 0,
      jumpStartY: 1,
      jumpTargetY: 1,
      jumpSteps: 0,
      jumpTicks: 0,
      jumpDur: 0,
      fallTicks: 0,
      airActed: false,
    };
  }

  const G = {
    phase: 'menu', // menu | playing | paused | transition | result
    campaignIndex: 0,
    previewIndex: 0,
    campaign: DATA.campaigns[0],
    screenIndex: 0,
    map: new Uint8Array(COLS * ROWS),
    enemies: [],
    playerBullet: makeBullet(),
    player: makePlayer(),
    transition: null,
    result: null,
    tick: 0,
  };

  // Deterministic RNG hook for the test harness (Math.random in normal play).
  let rng = Math.random;
  function rng5() {
    return clamp(Math.floor(rng() * 5), 0, 4);
  }

  // Input state
  const held = {
    left: false,
    right: false,
    jump1: false,
    jump2: false,
    fire1: false,
    fire2: false,
    fire3: false,
  };
  const repeatTimers = {
    left: 0,
    right: 0,
    jump1: 0,
    jump2: 0,
    fire1: 0,
    fire2: 0,
    fire3: 0,
  };
  const moveQueue = [];
  const fireRequests = [];

  const ACTION_NAMES = Object.keys(held);
  const FIRE_ACTIONS = ['fire1', 'fire2', 'fire3'];
  const MOVE_ACTIONS = ['left', 'right', 'jump1', 'jump2'];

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
  // Map helpers
  // ---------------------------------------------------------------------

  function mapIndex(x, y) {
    return (y - 1) * COLS + (x - 1);
  }

  function tileAt(x, y) {
    if (x < 1 || x > COLS || y < 1 || y > ROWS) return WALL_START;
    return G.map[mapIndex(x, y)];
  }

  function isSolid(x, y) {
    return tileAt(x, y) >= WALL_START;
  }

  function enemyAt(x, y) {
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (e.alive && e.x === x && e.y === y) return e;
    }
    return null;
  }

  function aliveEnemyCount() {
    let n = 0;
    for (let i = 0; i < G.enemies.length; i++) if (G.enemies[i].alive) n++;
    return n;
  }

  // ---------------------------------------------------------------------
  // Loading a screen
  // ---------------------------------------------------------------------

  function makeEnemyFromCell(campaign, x, y, tile) {
    const boss = tile >= 5;
    const tier = boss ? tile - 4 : tile - 1; // 1..3 (weapon / HP bucket)
    const hp = boss ? campaign.bossHp[tier - 1] : campaign.enemyHp[tier - 1];
    return {
      id: G.enemies.length,
      x,
      y,
      tile, // 2..7: selects the sprite in tileImages
      tier, // 1..3: fire type, damage formula and HP array
      boss,
      hp,
      maxHp: hp,
      alive: true,
      bullet: makeBullet(),
    };
  }

  function loadScreen(screenIndex, entryRow) {
    const c = G.campaign;
    G.screenIndex = screenIndex;
    G.map = new Uint8Array(c.maps[screenIndex]);
    G.enemies = [];

    for (let y = 1; y <= ROWS; y++) {
      for (let x = 1; x <= COLS; x++) {
        const t = G.map[mapIndex(x, y)];
        if (t >= 2 && t <= 7) {
          G.enemies.push(makeEnemyFromCell(c, x, y, t));
        }
      }
    }

    G.playerBullet = makeBullet();

    const p = G.player;
    p.px = 1;
    p.py = entryRow;
    p.mode = 'idle';
    p.walkFromX = p.px;
    p.walkToX = p.px;
    p.walkTicks = 0;
    p.jumpTicks = 0;
    p.jumpSteps = 0;
    p.jumpDur = 0;
    p.fallTicks = 0;
    p.airActed = false;
  }

  // ---------------------------------------------------------------------
  // Pickups, damage and combat
  // ---------------------------------------------------------------------

  function collectPickup() {
    const p = G.player;
    const idx = mapIndex(p.px, p.py);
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
    sfx.hurt();
  }

  function damageEnemy(enemy, type) {
    if (!enemy.alive) return;
    const dmg = damageFor(type, enemy.hp);
    enemy.hp -= dmg;
    sfx.hit();
    if (enemy.hp < 1) {
      enemy.alive = false;
      enemy.hp = 0;
      // The original map keeps the dead tile; clearing it lets us use the
      // map array directly and avoids the dead-enemy projectile quirk.
      const idx = mapIndex(enemy.x, enemy.y);
      const t = G.map[idx];
      if (t >= 2 && t <= 7) G.map[idx] = 0;
      sfx.enemyDown();
    }
  }

  function spawnBullet(b, x, y, type, dir) {
    b.active = true;
    b.type = type;
    b.tx = x + dir;
    b.ty = y;
    b.u = 0; // distance travelled (in pixels) inside the current cell, 0..15
    b.dir = dir;
  }

  function bulletPixelX(b) {
    // u=0 is the entry edge of the cell along the direction of travel.
    return (b.tx - 1) * CELL + (b.dir > 0 ? b.u : CELL - 1 - b.u);
  }

  function updateBullet(b, fromPlayer) {
    if (!b.active) return;

    // Collision is evaluated on the currently occupied target cell.
    if (b.tx < 1 || b.tx > COLS || b.ty < 1 || b.ty > ROWS) {
      b.active = false;
      return;
    }
    if (tileAt(b.tx, b.ty) >= WALL_START) {
      b.active = false;
      return;
    }

    if (fromPlayer) {
      const enemy = enemyAt(b.tx, b.ty);
      if (enemy) {
        damageEnemy(enemy, b.type);
        b.active = false;
        return;
      }
    } else {
      const p = G.player;
      if (b.tx === p.px && b.ty === p.py) {
        damagePlayer(b.type);
        b.active = false;
        return;
      }
      const enemy = enemyAt(b.tx, b.ty);
      if (enemy) {
        // Enemy bullets hurt other enemies (original friendly-fire rule).
        damageEnemy(enemy, b.type);
        b.active = false;
        return;
      }
    }

    // 1 pixel per tick; wrap into the next cell at the cell edge.
    b.u += 1;
    if (b.u >= CELL) {
      b.u = 0;
      b.tx += b.dir;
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
    if (p.mode === 'fall') p.airActed = true;
    const dir = p.facing === 1 ? 1 : -1;
    spawnBullet(G.playerBullet, p.px, p.py, type, dir);
    sfx.shoot(type);
    return true;
  }

  // ---------------------------------------------------------------------
  // Player movement state machine
  // ---------------------------------------------------------------------

  function startFall() {
    const p = G.player;
    if (p.py >= ROWS || isSolid(p.px, p.py + 1)) {
      p.mode = 'idle';
      p.fallTicks = 0;
      p.airActed = false;
      return false;
    }
    p.mode = 'fall';
    p.fallTicks = 0;
    p.airActed = false;
    collectPickup();
    return true;
  }

  function settleAfterArrival() {
    const p = G.player;
    p.mode = 'idle';
    p.fallTicks = 0;
    p.airActed = false;
    collectPickup();
    if (p.py < ROWS && !isSolid(p.px, p.py + 1)) {
      startFall();
    }
  }

  function startWalk(dir) {
    const p = G.player;
    const nx = p.px + dir;
    if (nx < 1 || nx > COLS || isSolid(nx, p.py)) return false;
    p.facing = dir > 0 ? 1 : 0;
    p.mode = 'walk';
    p.walkFromX = p.px;
    p.walkToX = nx;
    p.walkTicks = 0;
    return true;
  }

  function finishWalk() {
    const p = G.player;
    p.px = p.walkToX;
    p.mode = 'idle';
    p.walkTicks = 0;
    p.walkFromX = p.px;
    p.walkToX = p.px;
    collectPickup();
    if (!isSolid(p.px, p.py + 1)) {
      startFall();
    }
  }

  function jumpRiseCells(hops) {
    const p = G.player;
    let k = 0;
    for (let h = 1; h <= hops; h++) {
      const ny = p.py - h;
      if (ny < 1 || isSolid(p.px, ny)) break;
      k = h;
    }
    return k;
  }

  function startJump(hops) {
    const p = G.player;
    if (p.mode !== 'idle') return false;
    const k = jumpRiseCells(hops);
    if (k < 1) return false;
    p.mode = 'jump';
    p.jumpStartY = p.py;
    p.jumpTargetY = p.py - k;
    p.jumpSteps = k;
    p.jumpTicks = 0;
    p.jumpDur = k * JUMP_TICKS;
    p.airActed = false;
    sfx.jump();
    return true;
  }

  function advanceWalk() {
    const p = G.player;
    p.walkTicks += 1;
    if (p.walkTicks >= WALK_TICKS) finishWalk();
  }

  function advanceJump() {
    const p = G.player;
    p.jumpTicks += 1;
    const done = Math.min(p.jumpSteps, Math.floor(p.jumpTicks / JUMP_TICKS));
    p.py = p.jumpStartY - done;
    if (p.jumpTicks >= p.jumpDur) {
      p.py = p.jumpTargetY;
      p.mode = 'fall';
      p.fallTicks = 0;
      p.airActed = false;
      collectPickup();
      // Apex is free by construction, so the player immediately falls.
      if (isSolid(p.px, p.py + 1) || p.py >= ROWS) {
        p.mode = 'idle';
      }
    }
  }

  function completeFallDrop() {
    const p = G.player;
    p.py += 1;
    p.fallTicks = 0;
    p.airActed = false;
    collectPickup();
    if (p.py >= ROWS || isSolid(p.px, p.py + 1)) {
      p.mode = 'idle';
      p.airActed = false;
      sfx.land();
    }
  }

  function advanceFall() {
    const p = G.player;
    p.fallTicks += 1;
    if (p.fallTicks >= FALL_TICKS) completeFallDrop();
  }

  function advancePlayerAnimation() {
    const p = G.player;
    if (p.mode === 'walk') advanceWalk();
    else if (p.mode === 'jump') advanceJump();
    else if (p.mode === 'fall') advanceFall();
  }

  // Air steering: at most one action per falling row. Moving sideways into a
  // column with solid ground below lands immediately at the current row;
  // otherwise the drop animation restarts in the new column.
  function airMove(dir) {
    const p = G.player;
    p.airActed = true;
    const nx = p.px + dir;
    if (nx < 1 || nx > COLS || isSolid(nx, p.py)) {
      return false; // blocked, but the row's action is still spent
    }
    p.px = nx;
    p.facing = dir > 0 ? 1 : 0;
    if (p.py >= ROWS || isSolid(p.px, p.py + 1)) {
      p.mode = 'idle';
      p.fallTicks = 0;
      p.airActed = false;
      collectPickup();
      sfx.land();
    } else {
      p.fallTicks = 0;
      p.airActed = true;
      collectPickup();
    }
    return true;
  }

  // ---------------------------------------------------------------------
  // Screen transitions, win / lose
  // ---------------------------------------------------------------------

  function beginTransition() {
    if (G.phase !== 'playing') return;
    if (G.screenIndex >= G.campaign.screens - 1) return;
    const entryRow = G.player.py;
    clearInputs();
    G.transition = {
      phase: 'out',
      ticks: 0,
      outDur: FADE_OUT_TICKS,
      inDur: FADE_IN_TICKS,
      nextScreen: G.screenIndex + 1,
      entryRow,
    };
    G.phase = 'transition';
    sfx.transition();
    syncUi(true);
  }

  function advanceTransition() {
    const tr = G.transition;
    if (!tr) {
      G.phase = 'playing';
      return;
    }
    tr.ticks += 1;
    if (tr.phase === 'out') {
      if (tr.ticks >= tr.outDur) {
        // The original keeps px reset to 1 and py unchanged across screens.
        loadScreen(tr.nextScreen, tr.entryRow);
        tr.phase = 'in';
        tr.ticks = 0;
        syncUi(true);
      }
    } else if (tr.ticks >= tr.inDur) {
      G.transition = null;
      G.phase = 'playing';
      settleAfterArrival();
      clearInputs();
      syncUi(true);
    }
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

  function startCampaign(index) {
    const c = DATA.campaigns[index];
    if (!c) return;
    clearInputs();
    G.campaignIndex = index;
    G.previewIndex = index;
    G.campaign = c;
    G.screenIndex = 0;
    G.result = null;
    G.transition = null;
    G.tick = 0;

    const p = G.player;
    p.energy = MAX_STAT;
    p.ammo = c.startAmmo.slice();
    p.points = 0;
    p.facing = 1;

    loadScreen(0, 1);
    G.phase = 'transition';
    G.transition = {
      phase: 'in',
      ticks: 0,
      outDur: FADE_IN_TICKS,
      inDur: FADE_IN_TICKS,
      nextScreen: 0,
      entryRow: 1,
    };

    hideOverlay();
    tickAcc = 0;
    sfx.start();
    syncUi(true);
    focusCanvas();
  }

  function setMenuPreview(index) {
    const i = clamp(index | 0, 0, DATA.campaigns.length - 1);
    const c = DATA.campaigns[i];
    G.previewIndex = i;
    G.campaignIndex = i;
    G.campaign = c;
    G.screenIndex = 0;
    G.result = null;
    G.transition = null;
    G.tick = 0;

    const p = G.player;
    p.energy = MAX_STAT;
    p.ammo = c.startAmmo.slice();
    p.points = 0;
    p.facing = 1;

    loadScreen(0, 1);

    // Let the attract preview settle on the first floor below (1,1).
    let y = 1;
    while (y < ROWS && !isSolid(1, y + 1)) y++;
    p.py = y;
    p.mode = 'idle';
    collectPickup();

    markPreviewCard();
    syncUi(true);
  }

  // ---------------------------------------------------------------------
  // Input processing
  // ---------------------------------------------------------------------

  function clearInputs() {
    for (const a of ACTION_NAMES) {
      held[a] = false;
      repeatTimers[a] = 0;
    }
    moveQueue.length = 0;
    fireRequests.length = 0;
  }

  function pushMoveAction(action) {
    if (moveQueue.length >= MAX_MOVE_QUEUE) moveQueue.shift();
    moveQueue.push({ type: action, ttl: QUEUE_TTL });
  }

  function pushFireRequest(type) {
    if (fireRequests.length >= 4) fireRequests.shift();
    fireRequests.push(type);
  }

  function pressAction(rawAction, source) {
    if (G.phase !== 'playing') return false;
    const action = normalizeAction(rawAction);
    if (!action) return false;
    if (held[action]) return false;
    held[action] = true;

    if (action === 'left' || action === 'right') {
      pushMoveAction(action);
      repeatTimers[action] = ARROW_REPEAT;
    } else if (action === 'jump1' || action === 'jump2') {
      pushMoveAction(action);
      repeatTimers[action] = 0;
    } else if (action === 'fire1' || action === 'fire2' || action === 'fire3') {
      pushFireRequest(Number(action.slice(4)));
      repeatTimers[action] = FIRE_REPEAT;
    }
    return true;
  }

  function releaseAction(rawAction) {
    const action = normalizeAction(rawAction);
    if (!action) return;
    held[action] = false;
    repeatTimers[action] = 0;
  }

  function tickHeldInputs() {
    for (const a of ['left', 'right']) {
      if (!held[a]) continue;
      if (repeatTimers[a] > 0) repeatTimers[a] -= 1;
      if (repeatTimers[a] <= 0) {
        if (!moveQueue.some((q) => q.type === a)) pushMoveAction(a);
        repeatTimers[a] = ARROW_REPEAT;
      }
    }
    for (const a of FIRE_ACTIONS) {
      if (!held[a]) continue;
      if (repeatTimers[a] > 0) repeatTimers[a] -= 1;
      if (repeatTimers[a] <= 0) {
        if (fireRequests.length === 0) pushFireRequest(Number(a.slice(4)));
        repeatTimers[a] = FIRE_REPEAT;
      }
    }
  }

  function canProcessMoveHead() {
    const p = G.player;
    if (p.mode === 'jump' || p.mode === 'walk') return false;
    if (p.mode === 'fall' && p.airActed) return false;
    return true;
  }

  function executeMoveAction(action) {
    const p = G.player;

    if (p.mode === 'fall') {
      // Falling: one action per row. Jump requests are simply consumed.
      if (action === 'jump1' || action === 'jump2') return;
      if (action === 'left') {
        if (p.facing === 1) {
          p.facing = 0;
          p.airActed = true;
        } else {
          airMove(-1);
        }
        return;
      }
      if (action === 'right') {
        if (p.px >= COLS) {
          if (G.screenIndex < G.campaign.screens - 1) {
            beginTransition();
          } else {
            p.airActed = true;
          }
          return;
        }
        if (p.facing === 0) {
          p.facing = 1;
          p.airActed = true;
        } else {
          airMove(1);
        }
      }
      return;
    }

    // Grounded (idle; walk and jump requests wait in the queue).
    if (p.mode !== 'idle') return;

    if (action === 'left') {
      if (p.px > 1 && p.facing === 0 && !isSolid(p.px - 1, p.py)) {
        startWalk(-1);
      } else if (p.facing === 1) {
        // Turn to face left. (Unlike the Pascal source, this also works at
        // the left edge so the player is never stuck facing right there.)
        p.facing = 0;
      }
      return;
    }

    if (action === 'right') {
      if (p.px >= COLS) {
        if (G.screenIndex < G.campaign.screens - 1) {
          beginTransition();
        } else if (p.facing === 0) {
          p.facing = 1;
        }
        return;
      }
      if (p.facing === 0) {
        p.facing = 1;
      } else if (!isSolid(p.px + 1, p.py)) {
        startWalk(1);
      }
      return;
    }

    if (action === 'jump1') {
      startJump(1);
    } else if (action === 'jump2') {
      startJump(2);
    }
  }

  function processMoveQueue() {
    if (!moveQueue.length) return;
    if (!canProcessMoveHead()) return;
    const item = moveQueue.shift();
    executeMoveAction(item.type);
  }

  function processFireRequests() {
    if (!fireRequests.length) return;
    const p = G.player;
    if (p.mode === 'jump') return; // buffered until the apex
    if (p.mode === 'fall' && p.airActed) {
      // The row's single action was already used.
      fireRequests.length = 0;
      return;
    }
    const type = fireRequests.shift();
    attemptFire(type);
  }

  // ---------------------------------------------------------------------
  // One simulation tick
  // ---------------------------------------------------------------------

  function stepTick() {
    if (G.phase !== 'playing') return;
    G.tick += 1;

    // Expire stale buffered actions.
    for (let i = moveQueue.length - 1; i >= 0; i--) {
      moveQueue[i].ttl -= 1;
      if (moveQueue[i].ttl <= 0) moveQueue.splice(i, 1);
    }

    tickHeldInputs();
    processMoveQueue();
    if (G.phase !== 'playing') return;

    processFireRequests();
    if (G.phase !== 'playing') return;

    advancePlayerAnimation();

    // MovAll order: player projectile, then enemies decide to shoot, then
    // every enemy projectile moves (including ones just fired).
    updateBullet(G.playerBullet, true);

    const p = G.player;
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (e.alive && !e.bullet.active && e.y === p.py) {
        const dir = e.x < p.px ? 1 : -1;
        spawnBullet(e.bullet, e.x, e.y, e.tier, dir);
        sfx.enemyShoot(e.tier);
      }
    }

    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (e.bullet.active) updateBullet(e.bullet, false);
    }

    // Lose takes precedence if the last enemy and the player fall together.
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
  // Rendering (320 x 200 framebuffer)
  // ---------------------------------------------------------------------

  function drawSprite(key, x, y, flip) {
    const c = sprite(key, !!flip);
    if (c) ctx.drawImage(c, x | 0, y | 0);
  }

  function hline(x1, x2, y, colorIndex) {
    ctx.fillStyle = color(colorIndex);
    ctx.fillRect(x1, y, x2 - x1 + 1, 1);
  }

  function drawHud() {
    const p = G.player;
    const tiles = G.campaign.tileImages;

    // Icons, exactly where MenuBaixo puts them.
    drawSprite(tiles['8'], 2, 159, false); // Balas[1] (ammo 1 pickup sprite)
    drawSprite(tiles['9'], 22, 160, false); // Balas[2]
    drawSprite(tiles['10'], 38, 160, false); // Balas[3]
    drawSprite(tiles['14'], 57, 159, false); // Saude

    // Green HUD floor rows 180..199.
    ctx.fillStyle = color(C_GREEN);
    ctx.fillRect(0, 180, W, 20);

    const a1 = clamp(p.ammo[0] | 0, 0, MAX_STAT);
    const a2 = clamp(p.ammo[1] | 0, 0, MAX_STAT);
    const a3 = clamp(p.ammo[2] | 0, 0, MAX_STAT);
    const en = clamp(p.energy | 0, 0, MAX_STAT);

    // Ammo 1, 2, 3 red tens.
    for (let cnt = 1; cnt <= Math.floor(a1 / 10); cnt++) hline(2, 18, 200 - cnt, C_RED);
    for (let cnt = 1; cnt <= Math.floor(a2 / 10); cnt++) hline(22, 38, 200 - cnt, C_RED);
    for (let cnt = 1; cnt <= Math.floor(a3 / 10); cnt++) hline(42, 58, 200 - cnt, C_RED);

    // Ammo 1, 2, 3 blue units.
    for (let cnt = 1; cnt <= a1 % 10; cnt++) hline(16, 18, 200 - cnt * 2, C_BLUE);
    for (let cnt = 1; cnt <= a2 % 10; cnt++) hline(36, 38, 200 - cnt * 2, C_BLUE);
    for (let cnt = 1; cnt <= a3 % 10; cnt++) hline(56, 58, 200 - cnt * 2, C_BLUE);

    // Energy: red tens, yellow units.
    for (let cnt = 1; cnt <= Math.floor(en / 10); cnt++) hline(60, 76, 200 - cnt, C_RED);
    for (let cnt = 1; cnt <= en % 10; cnt++) hline(62, 74, 200 - cnt * 2, C_YELLOW);
  }

  function playerPixelPos() {
    const p = G.player;
    let x = (p.px - 1) * CELL;
    let y = (p.py - 1) * CELL;
    if (p.mode === 'walk') {
      const t = clamp(p.walkTicks / WALK_TICKS, 0, 1);
      x = (lerp(p.walkFromX, p.walkToX, t) - 1) * CELL;
      y = (p.py - 1) * CELL;
    } else if (p.mode === 'jump') {
      const visualRow = p.jumpStartY - p.jumpTicks / JUMP_TICKS;
      x = (p.px - 1) * CELL;
      y = (visualRow - 1) * CELL;
    } else if (p.mode === 'fall') {
      const visualRow = p.py + p.fallTicks / FALL_TICKS;
      x = (p.px - 1) * CELL;
      y = (visualRow - 1) * CELL;
    }
    return { x, y };
  }

  function drawBullet(b, weaponImages) {
    if (!b.active) return;
    const key = weaponImages[b.type - 1];
    if (!key) return;
    drawSprite(key, bulletPixelX(b), (b.ty - 1) * CELL, b.dir < 0);
  }

  function render() {
    const p = G.player;
    const c = G.campaign;
    const tiles = c.tileImages;

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    // Map tiles. Enemy cells (2..7) are drawn from live enemy state below.
    for (let y = 1; y <= ROWS; y++) {
      for (let x = 1; x <= COLS; x++) {
        const t = G.map[mapIndex(x, y)];
        if (t === 0) continue;
        if (t >= 2 && t <= 7) continue;
        const key = tiles[String(t)];
        if (key) drawSprite(key, (x - 1) * CELL, (y - 1) * CELL, false);
      }
    }

    // Enemies. Natural art faces right; enemies at or to the right of the
    // player are mirrored to face left (ShowMap's cntx >= px rule).
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (!e.alive) continue;
      const key = tiles[String(e.tile)];
      if (!key) continue;
      drawSprite(key, (e.x - 1) * CELL, (e.y - 1) * CELL, e.x >= p.px);
    }

    // White separator and HUD.
    ctx.fillStyle = color(C_WHITE);
    ctx.fillRect(0, 160, W, 1);
    drawHud();

    // Player. Natural SuperDog faces right; flip when facing left.
    const pos = playerPixelPos();
    drawSprite(tiles['1'], pos.x, pos.y, p.facing === 0);

    // Projectiles (weapon images from Level.W1..W3).
    drawBullet(G.playerBullet, c.weaponImages);
    for (let i = 0; i < G.enemies.length; i++) {
      const eb = G.enemies[i].bullet;
      if (eb.active) drawBullet(eb, c.weaponImages);
    }

    // Fade overlay during screen changes / campaign start.
    if (G.transition) {
      const tr = G.transition;
      const dur = tr.phase === 'out' ? tr.outDur : tr.inDur;
      const t = clamp(tr.ticks / dur, 0, 1);
      const alpha = tr.phase === 'out' ? t : 1 - t;
      if (alpha > 0.001) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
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
          ' screens · ' +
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
      '<div class="menu-kicker">DOS · 1998 → BROWSER</div>' +
      '<h1 class="menu-title">TOP<span>DOG</span></h1>' +
      '<p class="menu-sub">Choose a campaign, clear every screen and take SuperDog to the final boss.</p>' +
      '<div class="campaign-grid" role="list" aria-label="Campaigns">' +
      cards +
      '</div>' +
      '<p class="menu-hint"><kbd>←</kbd> <kbd>→</kbd> walk · <kbd>Space</kbd> jump 2 · <kbd>Enter</kbd> jump 1 · <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> fire</p>' +
      '<p class="menu-foot">Hover or focus a campaign to preview its first screen. Original sprite art, maps, HUD and VGA BIOS palette.' +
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

  function showMenu() {
    clearInputs();
    G.phase = 'menu';
    G.transition = null;
    G.result = null;
    els.overlay.hidden = false;
    els.overlay.className = 'overlay overlay--menu';
    els.overlay.setAttribute('aria-label', 'TopDog campaign menu');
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
      G.campaign.label + ' · Screen ' + (G.screenIndex + 1) + ' / ' + G.campaign.screens,
      'Paused',
      '<p>The simulation is frozen. Energy, ammo and every bullet stay exactly where you left them.</p>',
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
      copy = 'The energy bar ran dry on ' + escapeHtml(c.label) + ', screen ' + (r.screenIndex + 1) + '.';
    }

    const hasNext = r.kind === 'win' && r.campaignIndex < DATA.campaigns.length - 1;
    const primary = hasNext
      ? '<button type="button" class="btn btn-primary" data-act="next">Next campaign</button>'
      : '<button type="button" class="btn btn-primary" data-act="replay">' +
        (r.kind === 'win' ? 'Play again' : 'Try again') +
        '</button>';
    const replaySecondary =
      hasNext ? '<button type="button" class="btn" data-act="replay">Play again</button>' : '';
    const actions = primary + replaySecondary + '<button type="button" class="btn btn-ghost" data-act="menu">Choose campaign</button>';

    const body =
      '<div class="result-points">' +
      r.points +
      ' PONTOS</div>' +
      '<p class="result-meta">' +
      escapeHtml(c.label) +
      ' · Screen ' +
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

  function cabinetModeLabel() {
    if (G.phase === 'menu') return 'ATTRACT MODE';
    if (G.phase === 'playing') return 'PLAYING';
    if (G.phase === 'paused') return 'PAUSED';
    if (G.phase === 'transition') {
      if (G.transition && G.transition.phase === 'out') return 'LOADING SCREEN…';
      if (G.transition && G.transition.phase === 'in' && G.transition.nextScreen === 0) return 'STARTING…';
      return 'ENTERING SCREEN…';
    }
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
      G.screenIndex,
      Math.round(p.energy),
      p.ammo[0],
      p.ammo[1],
      p.ammo[2],
      p.points,
      alive,
      total,
      G.transition ? G.transition.phase + ':' + G.transition.nextScreen : '',
    ].join('|');
    if (!force && uiKey === lastUiKey) return;
    lastUiKey = uiKey;

    els.body.dataset.phase = G.phase;
    els.cabMode.textContent = cabinetModeLabel();

    els.missionScreen.textContent = 'Screen ' + (G.screenIndex + 1) + ' / ' + c.screens;
    els.missionTitle.textContent = c.label;
    els.missionAuthor.textContent = 'Map by ' + c.author;
    els.missionBlurb.textContent = BLURBS[c.id] || 'Clear every screen and reach the final boss.';

    els.statEnergy.textContent = Math.max(0, Math.round(p.energy)) + ' / ' + MAX_STAT;
    els.statAmmo.textContent = p.ammo[0] + ' / ' + p.ammo[1] + ' / ' + p.ammo[2];
    els.statEnemies.textContent = String(alive);
    els.statPoints.textContent = String(p.points);
    els.statEnergy.classList.toggle('is-low', p.energy <= 40);

    // Sidebar buttons.
    const canPause = G.phase === 'playing' || G.phase === 'paused';
    els.btnPause.disabled = !canPause;
    els.btnPause.textContent = G.phase === 'paused' ? 'Resume (Esc)' : 'Pause (Esc)';
    els.btnMenu.disabled = G.phase === 'menu' || G.phase === 'transition';
  }

  // ---------------------------------------------------------------------
  // Event wiring
  // ---------------------------------------------------------------------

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
        pressAction(action, 'keyboard');
        return;
      }
      if (G.phase === 'transition') {
        e.preventDefault();
        return;
      }
      // In menu / paused / result, let Space/Enter activate the focused
      // overlay button and let arrows scroll the overlay if needed.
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
    if (G.phase === 'menu' || G.phase === 'transition') return;
    sfx.unlock();
    sfx.click();
    showMenu();
  });

  // Top bar toggles.
  els.btnPalette.addEventListener('click', () => {
    sfx.unlock();
    sfx.click();
    paletteName = paletteName === 'bios' ? 'paint' : 'bios';
    updatePaletteButton();
  });

  function updatePaletteButton() {
    const isBios = paletteName === 'bios';
    els.btnPalette.textContent = isBios ? 'Palette: VGA BIOS' : 'Palette: Paint 6×6×6';
    els.btnPalette.title = isBios
      ? 'Authentic VGA BIOS palette (click for the alternate Paint palette)'
      : 'Alternate Paint 6×6×6 palette (click for the authentic VGA BIOS palette)';
  }

  let soundEnabled = true;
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
      pressAction(action, 'touch');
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

  // Clicking the canvas ensures keyboard focus goes to the game.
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
    else if (G.phase === 'transition') advanceTransition();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(80, Math.max(0, now - lastTime));
    lastTime = now;

    if (!frozen && (G.phase === 'playing' || G.phase === 'transition')) {
      tickAcc += dt;
      let guard = 0;
      while (tickAcc >= TICK_MS && guard < 5) {
        tickAcc -= TICK_MS;
        guard += 1;
        advanceOneTick();
        if (G.phase !== 'playing' && G.phase !== 'transition') {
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
  // Debug / test API (used by tests and for inspecting state; not linked in UI)
  // ---------------------------------------------------------------------

  function stateSnapshot() {
    const p = G.player;
    return {
      phase: G.phase,
      campaignIndex: G.campaignIndex,
      campaignId: G.campaign.id,
      screenIndex: G.screenIndex,
      screenCount: G.campaign.screens,
      previewIndex: G.previewIndex,
      tick: G.tick,
      player: {
        px: p.px,
        py: p.py,
        facing: p.facing === 1 ? 'right' : 'left',
        facingValue: p.facing,
        energy: p.energy,
        ammo: p.ammo.slice(),
        points: p.points,
        mode: p.mode,
        airActed: p.airActed,
        walkTicks: p.walkTicks,
        jumpTicks: p.jumpTicks,
        fallTicks: p.fallTicks,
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
        bullet: e.bullet.active
          ? { tx: e.bullet.tx, ty: e.bullet.ty, u: e.bullet.u, dir: e.bullet.dir, type: e.bullet.type }
          : null,
      })),
      playerBullet: G.playerBullet.active
        ? {
            tx: G.playerBullet.tx,
            ty: G.playerBullet.ty,
            u: G.playerBullet.u,
            dir: G.playerBullet.dir,
            type: G.playerBullet.type,
          }
        : null,
      map: Array.from(G.map),
      moveQueue: moveQueue.map((q) => ({ type: q.type, ttl: q.ttl })),
      fireRequests: fireRequests.slice(),
      transition: G.transition
        ? { phase: G.transition.phase, ticks: G.transition.ticks, nextScreen: G.transition.nextScreen, entryRow: G.transition.entryRow }
        : null,
      result: G.result ? Object.assign({}, G.result) : null,
      palette: paletteName,
    };
  }

  window.TopDog = {
    getState: stateSnapshot,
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
      },
      press(action) {
        return pressAction(action, 'debug');
      },
      release(action) {
        releaseAction(action);
      },
      tap(action, waitTicks) {
        const ok = pressAction(action, 'debug');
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
      showMenu() {
        showMenu();
        render();
      },
      warp(x, y) {
        const p = G.player;
        p.px = clamp(x | 0, 1, COLS);
        p.py = clamp(y | 0, 1, ROWS);
        p.mode = 'idle';
        p.walkTicks = 0;
        p.jumpTicks = 0;
        p.fallTicks = 0;
        p.airActed = false;
        collectPickup();
        if (!isSolid(p.px, p.py + 1)) startFall();
        render();
      },
      // Test-only helpers: set player resources and clear the current screen's
      // enemies so overlay / win / lose flows can be exercised deterministically.
      setStats(stats) {
        if (!stats) return;
        const p = G.player;
        if (stats.energy != null) p.energy = clamp(Math.round(stats.energy), 0, MAX_STAT);
        if (Array.isArray(stats.ammo)) {
          p.ammo = [0, 1, 2].map((i) => clamp(stats.ammo[i] == null ? p.ammo[i] : Math.round(stats.ammo[i]), 0, MAX_STAT));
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
          G.map[(e.y - 1) * COLS + (e.x - 1)] = 0;
        }
        if (G.phase === 'playing' && G.screenIndex === G.campaign.screens - 1 && aliveEnemyCount() === 0) {
          finishRun('win');
        } else {
          syncUi(true);
          render();
        }
      },
    },
  };

  // ---------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------

  updatePaletteButton();
  setMenuPreview(0);
  showMenu();
  requestAnimationFrame(frame);
})();
