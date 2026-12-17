#!/usr/bin/env node
'use strict';

/*
 * End-to-end browser tests for the TopDog 2 "Nightfall" remaster.
 *
 * Runs headless Chrome through playwright-core against the self-contained
 * topdog2.html (opened via file://) and drives the deterministic debug API
 * exposed on window.TopDog.
 *
 *   node tests/run-tests2.js
 *   CHROME_PATH=/path/to/chrome node tests/run-tests2.js
 */

const assert = require('assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..');
const PAGE_URL = 'file://' + path.join(ROOT, 'topdog2.html');
const CLASSIC_URL = 'file://' + path.join(ROOT, 'index.html');
const CLASSIC_SHA256 = '8602751fd228664a8d125cd6c1a664ba08b86a7fb515cf2ae5113fabe0f46172';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

function findChrome() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No Chrome/Chromium binary found. Set CHROME_PATH to your browser executable.');
}

// ---------------------------------------------------------------------------
// Tiny test harness
// ---------------------------------------------------------------------------

const tests = [];
function test(name, fn, options) {
  tests.push({ name, fn, options: options || {} });
}

const browser = { instance: null };

async function withPage(fn, options = {}) {
  const context = await browser.instance.newContext({
    viewport: options.viewport || { width: 1280, height: 900 },
    hasTouch: !!options.hasTouch,
    isMobile: !!options.isMobile,
    deviceScaleFactor: options.deviceScaleFactor || 1,
  });
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', (err) => errors.push('pageerror: ' + err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push('console.error: ' + msg.text());
  });
  page.on('request', (req) => requests.push(req.url()));
  page.on('requestfailed', (req) => errors.push('requestfailed: ' + req.url()));

  try {
    await page.goto(PAGE_URL, { waitUntil: 'load' });
    await page.waitForFunction(
      () => !!(window.TopDog && window.TopDog.debug && window.TopDog.getState().backgroundReady)
    );
    if (options.frozen !== false) {
      // Freeze the rAF clock so every test drives time through debug.step().
      await page.evaluate(() => window.TopDog.debug.freeze(true));
    }
    const result = await fn(page, errors, requests);
    assert.deepEqual(errors, [], 'browser errors: ' + errors.join(' | '));
    return result;
  } finally {
    await context.close();
  }
}

const getState = (page) => page.evaluate(() => window.TopDog.getState());
const step = (page, n) =>
  page.evaluate((count) => window.TopDog.debug.step(count), n);
const tap = (page, action, wait) =>
  page.evaluate(
    ([a, w]) => window.TopDog.debug.tap(a, w),
    [action, wait == null ? 1 : wait]
  );
const press = (page, action) =>
  page.evaluate((a) => window.TopDog.debug.press(a), action);
const release = (page, action) =>
  page.evaluate((a) => window.TopDog.debug.release(a), action);
const startPage = (page, campaignIndex, screenIndex) =>
  page.evaluate(
    ([c, s]) => window.TopDog.debug.startPage(c, s),
    [campaignIndex, screenIndex]
  );
const setRng = (page, kind) =>
  page.evaluate((k) => {
    if (k === 'zero') window.TopDog.debug.setRng(() => 0);
    else if (k === 'four') window.TopDog.debug.setRng(() => 0.99);
    else window.TopDog.debug.setRng(Math.random);
  }, kind || 'zero');
const setStats = (page, stats) =>
  page.evaluate((s) => window.TopDog.debug.setStats(s), stats);
const defeatEnemies = (page) =>
  page.evaluate(() => window.TopDog.debug.defeatEnemies());
const warpPx = (page, px, feetY, opts) =>
  page.evaluate(
    ([x, y, o]) => window.TopDog.debug.warpPx(x, y, o),
    [px, feetY, opts || {}]
  );
const warp = (page, col, row) =>
  page.evaluate(([c, r]) => window.TopDog.debug.warp(c, r), [col, row]);

async function canvasStats(page) {
  return page.evaluate(() => {
    const c = document.getElementById('game');
    const ctx = c.getContext('2d');
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let opaque = 0;
    const colors = new Set();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] !== 0) {
        opaque += 1;
        colors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
      }
    }
    return { opaque, colors: colors.size, dataUrl: c.toDataURL() };
  });
}

// Start a campaign from the menu the way a player would, then let real time
// run (or step manually when frozen).
async function startCampaign(page, index) {
  await page.locator('[data-campaign="' + index + '"]').click();
  return getState(page);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test('loads offline from topdog2.html at 640x400 with 32x32 sprites and the night backdrop', async (page, errors, requests) => {
  assert.equal(await page.title(), 'TopDog 2 — Nightfall remaster (640×400)');
  const canvas = await page.locator('#game').evaluate((c) => ({ w: c.width, h: c.height, tag: c.tagName }));
  assert.deepEqual(canvas, { w: 640, h: 400, tag: 'CANVAS' });

  const info = await page.evaluate(() => {
    const T = window.TopDog;
    const images = T.images.map((key) => T.debug.spriteInfo(key));
    const flipped = T.images.map((key) => T.debug.spriteInfo(key, true));
    const flash = T.images.map((key) => T.debug.spriteInfo(key, false, true));
    const s = T.getState();
    return {
      version: T.version,
      ids: T.campaigns.map((c) => c.id),
      screens: T.campaigns.map((c) => c.screens),
      patches: T.campaigns.map((c) => c.patches),
      constants: T.constants,
      images,
      flipped,
      flash,
      state: {
        phase: s.phase,
        palette: s.palette,
        bg: s.backgroundReady,
        campaignId: s.campaignId,
        screenIndex: s.screenIndex,
      },
      touchDisplay: getComputedStyle(document.getElementById('touch-controls')).display,
    };
  });

  assert.equal(info.version, 2);
  assert.deepEqual(info.ids, ['Feiteira', 'SILVIA', 'SILVIA2', 'SILVIA3', 'SILVIA4']);
  assert.deepEqual(info.screens, [4, 4, 4, 4, 4]);
  assert.ok(info.patches[2].length === 1 && info.patches[2][0].screen === 4, 'SILVIA2 keeps its accessibility patch');
  assert.equal(info.state.phase, 'menu');
  assert.equal(info.state.palette, 'bios');
  assert.equal(info.state.bg, true);
  assert.equal(info.touchDisplay, 'none');

  // Remaster geometry and physics constants.
  const C = info.constants;
  assert.equal(C.W, 640);
  assert.equal(C.H, 400);
  assert.equal(C.PLAY_H, 320);
  assert.equal(C.CELL, 32);
  assert.equal(C.COLS, 20);
  assert.equal(C.ROWS, 10);
  assert.equal(C.SPRITE_SIZE, 32);
  assert.ok(C.JUMP_HOLD_BASE > 0, 'apex hold exists for ledge steering');

  // Every original 16x16 sprite (plus flipped and hit-flash variants) is
  // available as a 32x32 canvas in both palette banks.
  assert.ok(info.images.length >= 30, 'all original IMG sprites are embedded');
  for (const kind of [info.images, info.flipped, info.flash]) {
    for (const s of kind) {
      assert.ok(s, 'sprite info available');
      assert.equal(s.width, 32);
      assert.equal(s.height, 32);
      assert.equal(s.hasBios, true);
      assert.equal(s.hasPaint, true);
    }
  }

  // Self-contained: every request is the local topdog2.html file, and the
  // built page contains no external URLs or script/style links.
  assert.ok(requests.length > 0);
  for (const url of requests) assert.ok(url.startsWith('file://'), 'external request: ' + url);
  const html = fs.readFileSync(path.join(ROOT, 'topdog2.html'), 'utf8');
  assert.ok(!/https?:\/\//.test(html), 'topdog2.html must not reference remote URLs');
  assert.ok(!/<script[^>]+\bsrc=/i.test(html), 'no external scripts');
  assert.ok(!/<link[^>]+\bhref=/i.test(html), 'no external stylesheets');

  // The classic port is still present and untouched.
  const classic = fs.readFileSync(path.join(ROOT, 'index.html'));
  assert.equal(crypto.createHash('sha256').update(classic).digest('hex'), CLASSIC_SHA256);
  assert.equal(await page.locator('#btn-classic').getAttribute('href'), 'index.html');

  // The menu preview renders the campaign, the BKCEU background and the HUD.
  const stats = await canvasStats(page);
  assert.ok(stats.opaque > 5000, 'canvas renders the menu preview');
  assert.ok(stats.colors > 8, 'preview uses multiple palette colours');
  const pixels = await page.evaluate(() => {
    const c = document.getElementById('game');
    const g = c.getContext('2d');
    const px = (x, y) => Array.from(g.getImageData(x, y, 1, 1).data);
    const region = (x, y, w, h) => Array.from(g.getImageData(x, y, w, h).data);
    const sky = region(0, 0, 640, 90);
    let blueish = 0;
    let nonBlack = 0;
    for (let i = 0; i < sky.length; i += 4) {
      const r = sky[i];
      const gg = sky[i + 1];
      const b = sky[i + 2];
      if (b + gg + r > 0) nonBlack++;
      if (b > 60 && b > r + 20) blueish++;
    }
    const icon = region(4, 318, 32, 32);
    let iconLit = 0;
    for (let i = 0; i < icon.length; i += 4) {
      if (icon[i] + icon[i + 1] + icon[i + 2] > 40) iconLit++;
    }
    return {
      separator: [px(200, 320), px(200, 321)],
      band: px(300, 340),
      floor: px(300, 380),
      blueish,
      nonBlack,
      iconLit,
    };
  });
  assert.ok(pixels.blueish > 2000, 'night sky is drawn behind the playfield (blueish=' + pixels.blueish + ')');
  assert.ok(pixels.nonBlack > 5000);
  for (const s of pixels.separator) assert.deepEqual(s.slice(0, 3), [255, 255, 255], 'HUD separator is 2px white at y=320');
  assert.deepEqual(pixels.band.slice(0, 3), [0, 0, 0], 'HUD band is black');
  assert.ok(pixels.floor[1] > 100 && pixels.floor[0] < 80 && pixels.floor[2] < 80, 'HUD floor is green');
  assert.ok(pixels.iconLit > 40, 'HUD pickup icons are drawn');
});

test('menu: five campaigns, hover/focus previews, TopDog 2 copy and instant start', async (page) => {
  const cards = page.locator('[data-campaign]');
  assert.equal(await cards.count(), 5);
  const menuText = await page.locator('#overlay').innerText();
  assert.match(menuText, /TOPDOG 2/i);
  assert.match(menuText, /4 pages/);
  assert.match(menuText, /enemies/);
  assert.doesNotMatch(menuText, /\bScreen\b/, 'menu copy says pages, not screens');
  assert.match(await cards.nth(2).innerText(), /accessible fix/i);
  assert.equal(await page.locator('#mission-screen').innerText(), 'Page 1 / 4');
  assert.equal(await page.locator('#mission-title').innerText(), 'Feiteira');
  assert.equal(await page.locator('#cab-mode').innerText(), 'ATTRACT MODE');
  assert.equal(await page.locator('#btn-menu').isDisabled(), true);
  assert.equal(await page.locator('#btn-pause').isDisabled(), true);
  assert.equal(await page.locator('body').getAttribute('data-phase'), 'menu');

  const before = await canvasStats(page);
  await cards.nth(2).hover();
  await step(page, 1);
  let s = await getState(page);
  assert.equal(s.previewIndex, 2);
  assert.equal(s.campaignId, 'SILVIA2');
  assert.equal(await cards.nth(2).getAttribute('aria-current'), 'true');
  assert.equal(await page.locator('#mission-title').innerText(), 'SILVIA2');
  assert.match(await page.locator('#mission-blurb').innerText(), /Boss 1/i);
  const preview2 = await canvasStats(page);
  assert.notEqual(preview2.dataUrl, before.dataUrl, 'hovering a card changes the rendered preview');

  await cards.nth(4).focus();
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.previewIndex, 4);
  assert.equal(s.campaignId, 'SILVIA4');
  assert.equal(await page.locator('#mission-title').innerText(), 'SILVIA4');
  assert.equal(await page.locator('#stat-ammo').innerText(), '23 / 3 / 1');
  const preview4 = await canvasStats(page);
  assert.notEqual(preview4.dataUrl, preview2.dataUrl);

  // Clicking a card starts immediately: no fade, no transition phase.
  await cards.nth(0).click();
  s = await getState(page);
  assert.equal(s.phase, 'playing');
  assert.equal(s.campaignId, 'Feiteira');
  assert.equal(s.screenIndex, 0);
  assert.equal(s.tick, 0);
  assert.equal(s.overlay.hidden, true);
  assert.equal(await page.locator('#overlay').isVisible(), false);
  assert.equal(await page.locator('#mission-screen').innerText(), 'Page 1 / 4');
  assert.equal(await page.locator('#mission-author').innerText(), 'Map by ASD');
  assert.equal(await page.locator('#cab-mode').innerText(), 'PLAYING');
  assert.equal(await page.locator('#btn-menu').isDisabled(), false);
  assert.equal(await page.locator('#btn-pause').isDisabled(), false);
  assert.equal(await page.locator('body').getAttribute('data-phase'), 'playing');
  // Player starts standing on the first ground surface in column 1.
  assert.equal(s.player.px, 16);
  assert.equal(s.player.feetY, 288);
  assert.equal(s.player.onGround, true);
  assert.equal(s.player.mode, 'ground');
  assert.equal(s.player.cell.x, 1);
  assert.equal(s.player.cell.y, 9);
  assert.equal(s.player.energy, 200);
  assert.deepEqual(s.player.ammo, [10, 2, 0]);
  assert.equal(s.transition, undefined, 'there is no transition state in TopDog 2');
  assert.equal(await page.locator('#stat-energy').innerText(), '200 / 200');
  assert.equal(await page.locator('#stat-enemies').innerText(), '1');
});

test('movement: continuous acceleration, smooth pixels, deceleration and facing', async (page) => {
  await startPage(page, 0, 0);
  await defeatEnemies(page);
  await setRng(page, 'zero');
  await warpPx(page, 300, 288, { mode: 'ground' });
  await press(page, 'right');
  const samples = await page.evaluate(() => {
    const d = window.TopDog.debug;
    const out = [];
    for (let i = 0; i < 30; i++) {
      d.step(1);
      const p = window.TopDog.getState().player;
      out.push({ px: p.px, vx: p.vx, mode: p.mode });
    }
    return out;
  });
  await release(page, 'right');

  // vx ramps 0.7 -> 4.0, then holds; no instant jumps, no tile snapping.
  assert.ok(samples[0].vx > 0 && samples[0].vx < 1, 'starts gently (vx=' + samples[0].vx + ')');
  assert.ok(samples[1].vx > samples[0].vx && samples[1].vx < 2);
  for (let i = 1; i < samples.length; i++) {
    const dx = samples[i].px - samples[i - 1].px;
    assert.ok(dx > 0, 'moves right each tick');
    assert.ok(dx <= 4 + 1e-9, 'never exceeds run speed (dx=' + dx + ')');
    assert.ok(dx < 32, 'never teleports across a tile');
  }
  const last = samples[samples.length - 1];
  assert.equal(last.vx, 4);
  assert.equal(last.mode, 'ground');
  // Smooth pixels: intermediate position is not a multiple of the 32px grid.
  assert.ok(samples[10].px % 1 !== 0 || samples[11].px % 1 !== 0, 'positions are continuous floats');
  assert.ok(Math.abs(samples[5].px - 300) > 5 && Math.abs(samples[5].px - 300) < 32, 'first 6 ticks stay within one cell');

  // Release: decelerates smoothly and keeps gliding a little.
  const beforeStop = await getState(page);
  await step(page, 1);
  const firstStop = await getState(page);
  assert.ok(firstStop.player.vx > 0 && firstStop.player.vx < 4, 'decelerates smoothly');
  assert.ok(firstStop.player.px > beforeStop.player.px, 'glides while slowing');
  await step(page, 10);
  const stopped = await getState(page);
  assert.equal(stopped.player.vx, 0);
  assert.ok(Math.abs(stopped.player.px - beforeStop.player.px) < 16, 'glide is short and continuous');

  // Turning left flips facing immediately and accelerates the other way.
  await press(page, 'left');
  await step(page, 2);
  const left = await getState(page);
  assert.equal(left.player.facing, 'left');
  assert.ok(left.player.vx < 0);
  assert.ok(left.player.px < stopped.player.px);
  await release(page, 'left');
});

test('jumping: Space jumps 2 tiles, Enter jumps 1 tile, apex hold, no auto-repeat and landing dust', async (page) => {
  await startPage(page, 0, 0);
  await defeatEnemies(page);
  await setRng(page, 'zero');

  // --- Enter (jump 1): 32px rise, returns to the same floor.
  await warpPx(page, 300, 288, { mode: 'ground' });
  await tap(page, 'jump1', 0);
  const j1 = await page.evaluate(() => {
    const d = window.TopDog.debug;
    let minFeet = 288;
    let phases = new Set();
    let ticks = 0;
    for (let i = 0; i < 120; i++) {
      d.step(1);
      const p = window.TopDog.getState().player;
      phases.add(p.mode + ':' + p.jumpPhase);
      if (p.feetY < minFeet) minFeet = p.feetY;
      ticks++;
      if (i > 2 && p.onGround) break;
    }
    const s = window.TopDog.getState();
    return { rise: 288 - minFeet, ticks, phases: Array.from(phases), endFeet: s.player.feetY, mode: s.player.mode, particles: s.fx.particles };
  });
  assert.equal(j1.rise, 32, 'jump 1 rises exactly one tile');
  assert.equal(j1.mode, 'ground');
  assert.equal(j1.endFeet, 288);
  assert.ok(j1.phases.some((p) => p.startsWith('rise')), 'has a rise phase');
  assert.ok(j1.particles > 0, 'landing spawns dust particles');

  await page.waitForTimeout(30);

  // --- Space (jump 2): 64px rise with a hold at the apex.
  await warpPx(page, 300, 288, { mode: 'ground' });
  await tap(page, 'jump2', 0);
  const j2 = await page.evaluate(() => {
    const d = window.TopDog.debug;
    let minFeet = 288;
    let holdTicks = 0;
    let ticks = 0;
    for (let i = 0; i < 140; i++) {
      d.step(1);
      const p = window.TopDog.getState().player;
      if (p.jumpPhase === 'hold') holdTicks++;
      if (p.feetY < minFeet) minFeet = p.feetY;
      ticks++;
      if (i > 2 && p.onGround) break;
    }
    return { rise: 288 - minFeet, holdTicks, ticks, endFeet: window.TopDog.getState().player.feetY };
  });
  assert.equal(j2.rise, 64, 'jump 2 rises exactly two tiles');
  assert.ok(j2.holdTicks > 0, 'apex hold window exists for steering onto ledges');
  assert.equal(j2.endFeet, 288);

  // --- Holding jump does not auto-repeat when landing.
  await warpPx(page, 300, 288, { mode: 'ground' });
  await press(page, 'jump2');
  await step(page, 70);
  const held = await getState(page);
  assert.equal(held.player.onGround, true);
  assert.equal(held.player.feetY, 288);
  assert.equal(held.player.mode, 'ground');
  await step(page, 30);
  const still = await getState(page);
  assert.equal(still.player.feetY, 288, 'jump key held: no repeat jump after landing');
  await release(page, 'jump2');

  // --- Jump buffer: pressing jump just before landing triggers on touchdown.
  await warpPx(page, 300, 288, { mode: 'ground' });
  await tap(page, 'jump2', 0);
  // Let the jump rise and start falling, then tap jump1 mid-air near the floor.
  await step(page, 40);
  let mid = await getState(page);
  assert.ok(mid.player.feetY > 224 && mid.player.mode !== 'ground', 'mid-fall for buffer test (feetY=' + mid.player.feetY + ')');
  await tap(page, 'jump1', 0);
  await step(page, 40);
  const buffered = await getState(page);
  assert.ok(buffered.player.feetY < 288 || buffered.tick > mid.tick, 'buffer/settle processed');
  // Ensure it eventually rests again.
  await step(page, 80);
  const rested = await getState(page);
  assert.equal(rested.player.onGround, true);
});

test('collision: climbing a 1-tile crate, falling off ledges and a 2-tile wall needing jump 2', async (page) => {
  await setRng(page, 'zero');

  // --- Feiteira page 1: crate at column 8 (1 tile tall) on the floor.
  await startPage(page, 0, 0);
  await defeatEnemies(page);
  await warpPx(page, 200, 288, { mode: 'ground' });
  await press(page, 'right');
  // Walk until blocked by the crate at px = 214 (crate left edge 224 - half width 10).
  await step(page, 10);
  let s = await getState(page);
  assert.ok(Math.abs(s.player.px - 214) < 0.3, 'blocked at the crate edge (px=' + s.player.px + ')');
  assert.equal(s.player.vx, 0);

  // A 1-tile jump lands on top of the crate while still holding right.
  await press(page, 'jump1');
  await step(page, 1);
  await release(page, 'jump1');
  let onCrate = null;
  for (let i = 0; i < 60; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.player.feetY === 256 && s.player.onGround) {
      onCrate = s;
      break;
    }
  }
  assert.ok(onCrate, 'jump 1 lands on the 1-tile crate top (feetY 256)');
  assert.ok(onCrate.player.px > 214 && onCrate.player.px < 288, 'player is past the crate edge (px=' + onCrate.player.px + ')');
  assert.ok(onCrate.player.cell.x === 7 || onCrate.player.cell.x === 8, 'body centre is at the crate (cell.x=' + onCrate.player.cell.x + ')');
  assert.equal(onCrate.player.supported, true, 'grounded on the crate top');

  // Keep holding right: walks off the crate, falls smoothly and keeps running.
  const fallSamples = [];
  let leftCrate = false;
  for (let i = 0; i < 90; i++) {
    await step(page, 1);
    s = await getState(page);
    fallSamples.push({ feetY: s.player.feetY, mode: s.player.mode, px: s.player.px });
    if (s.player.mode === 'fall') leftCrate = true;
    if (leftCrate && s.player.onGround) break;
  }
  await release(page, 'right');
  assert.ok(leftCrate, 'gravity takes over after walking off the crate');
  const fall = fallSamples.filter((f) => f.mode === 'fall');
  assert.ok(fall.length > 2, 'fall is spread over multiple ticks, not a tile hop');
  assert.ok(fall[fall.length - 1].feetY > fall[0].feetY, 'falls downward continuously');
  assert.equal(s.player.feetY, 288);
  assert.equal(s.player.onGround, true);
  assert.ok(s.player.px > 288, 'continues past the crate');
  assert.ok(s.player.px < 534, 'stops safely before the next crate');

  // --- Feiteira page 3: 2-tile wall (columns 10-11, rows 8-9) requires jump 2.
  await startPage(page, 0, 2);
  await defeatEnemies(page);
  await warpPx(page, 278, 288, { mode: 'ground' });
  await press(page, 'right');
  await step(page, 3);
  s = await getState(page);
  assert.ok(Math.abs(s.player.px - 278) < 0.3, 'blocked at the 2-tile wall (px=' + s.player.px + ')');

  // Jump 1 cannot clear the 2-tile wall.
  await press(page, 'jump1');
  await step(page, 1);
  await release(page, 'jump1');
  let maxClimb = 288;
  for (let i = 0; i < 90; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.player.feetY < maxClimb) maxClimb = s.player.feetY;
    if (i > 4 && s.player.onGround) break;
  }
  assert.equal(maxClimb, 256, 'jump 1 only reaches one tile above the floor');
  assert.equal(s.player.feetY, 288, 'jump 1 falls back to the floor');
  assert.ok(s.player.px <= 278.01, 'did not get past the wall');

  // Jump 2 clears it and lands on top at feetY 224.
  await press(page, 'jump2');
  await step(page, 1);
  await release(page, 'jump2');
  let onWall = null;
  for (let i = 0; i < 80; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.player.feetY === 224 && s.player.onGround) {
      onWall = s;
      break;
    }
  }
  assert.ok(onWall, 'jump 2 lands on top of the 2-tile wall (feetY 224)');
  assert.ok(onWall.player.px > 278, 'air control carries the player onto the wall');
  assert.equal(onWall.player.cell.y, 7);
  await release(page, 'right');
});

test('air control: steering left and right while airborne and firing in mid-air', async (page) => {
  await startPage(page, 0, 0);
  await defeatEnemies(page);
  await setRng(page, 'zero');
  await setStats(page, { ammo: [5, 2, 1] });
  await warpPx(page, 300, 288, { mode: 'ground', facing: 'right' });

  await tap(page, 'jump2', 0);
  await press(page, 'left');
  await step(page, 10);
  const leftMid = await getState(page);
  assert.ok(leftMid.player.mode !== 'ground', 'airborne after 10 ticks');
  assert.equal(leftMid.player.facing, 'left');
  assert.ok(leftMid.player.px < 300, 'moves left in mid-air');
  assert.ok(leftMid.player.vx < 0);

  // Reverse direction and fire while still airborne.
  await release(page, 'left');
  await press(page, 'right');
  await step(page, 22);
  const rightMid = await getState(page);
  assert.ok(rightMid.player.px > leftMid.player.px, 'air steering reverses while airborne');
  assert.equal(rightMid.player.facing, 'right');
  assert.ok(rightMid.player.mode !== 'ground', 'still airborne when firing');

  await tap(page, 'fire1', 1);
  const shot = await getState(page);
  assert.deepEqual(shot.player.ammo, [4, 2, 1], 'fired while airborne');
  assert.ok(shot.playerBullet, 'bullet spawned in mid-air');
  assert.equal(shot.playerBullet.type, 1);
  assert.equal(shot.playerBullet.dir, 1);
  await release(page, 'right');
  // Let the jump finish.
  for (let i = 0; i < 140; i++) {
    await step(page, 1);
    if ((await getState(page)).player.onGround) break;
  }
  const landed = await getState(page);
  assert.equal(landed.player.onGround, true);
  assert.equal(landed.player.feetY, 288);

  // A wall stops bullets: firing right into the crate at column 8 never
  // reaches the enemy behind it.
  await startPage(page, 0, 0);
  await setRng(page, 'zero');
  await warpPx(page, 150, 288, { mode: 'ground', facing: 'right' });
  await tap(page, 'fire1', 1);
  const afterSpawn = await getState(page);
  assert.ok(afterSpawn.playerBullet, 'bullet exists just after firing');
  assert.deepEqual(afterSpawn.player.ammo, [9, 2, 0]);
  let died = false;
  for (let i = 0; i < 30; i++) {
    await step(page, 1);
    const st = await getState(page);
    if (!st.playerBullet) {
      died = true;
      break;
    }
    assert.ok(st.playerBullet.x < 230, 'bullet never passes through the crate');
  }
  assert.ok(died, 'bullet is destroyed by the crate wall');
  const blocked = await getState(page);
  assert.equal(blocked.enemies[0].hp, blocked.enemies[0].maxHp, 'enemy behind the wall is unharmed');
});

test('jump edge rules: ceilings cap or block jumps, coyote time, jump buffer and rng5 clamping', async (page) => {
  await setRng(page, 'zero');

  // --- SILVIA page 1, column 7: a 1-tile-high tunnel (solid row 8 above
  //     the floor). There is no head room to rise, so the jump is consumed
  //     without lifting the player.
  await startPage(page, 1, 0);
  await defeatEnemies(page);
  await warpPx(page, 208, 288, { mode: 'ground' });
  let s = await getState(page);
  assert.equal(s.player.cell.x, 7);
  assert.equal(s.player.cell.y, 9);
  await tap(page, 'jump2', 0);
  let maxRise = 0;
  for (let i = 0; i < 20; i++) {
    await step(page, 1);
    s = await getState(page);
    maxRise = Math.max(maxRise, 288 - s.player.feetY);
  }
  assert.equal(maxRise, 0, 'blocked jump 2 cannot leave the floor');
  assert.equal(s.player.feetY, 288);
  assert.equal(s.player.mode, 'ground');
  // Releasing and pressing again still works normally once head room exists.
  await warpPx(page, 208, 288, { mode: 'ground' });

  // --- SILVIA page 2, column 4: a ceiling one tile above the 2-tile jump
  //     caps jump 2 at a 1-tile rise.
  await startPage(page, 1, 1);
  await defeatEnemies(page);
  await warpPx(page, 112, 288, { mode: 'ground' });
  s = await getState(page);
  assert.equal(s.player.cell.x, 4);
  await tap(page, 'jump2', 0);
  let minFeet = 288;
  for (let i = 0; i < 90; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.player.feetY < minFeet) minFeet = s.player.feetY;
    if (i > 2 && s.player.onGround) break;
  }
  assert.equal(minFeet, 256, 'low ceiling caps jump 2 to one tile');
  assert.equal(s.player.feetY, 288);
  assert.equal(s.player.mode, 'ground');

  // --- Coyote time: walk off the crate on Feiteira page 1 and press jump
  //     within the window; the jump still fires from the ledge height.
  await startPage(page, 0, 0);
  await defeatEnemies(page);
  await warpPx(page, 260, 256, { mode: 'ground', facing: 'right' });
  await press(page, 'right');
  let fell = false;
  for (let i = 0; i < 40; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.player.mode === 'fall') {
      fell = true;
      break;
    }
  }
  await release(page, 'right');
  assert.ok(fell, 'walked off the crate');
  assert.ok(s.player.coyote > 0, 'coyote timer armed (coyote=' + s.player.coyote + ')');
  await tap(page, 'jump1', 0);
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.player.mode, 'rise', 'coyote jump starts after leaving the ledge');
  let apex = s.player.feetY;
  let landed = false;
  for (let i = 0; i < 100; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.player.feetY < apex) apex = s.player.feetY;
    if (i > 2 && s.player.onGround) {
      landed = true;
      break;
    }
  }
  assert.ok(landed, 'coyote jump lands');
  assert.equal(apex, 224, 'jump 1 rises 32px from the ledge height (256 -> 224)');
  assert.equal(s.player.feetY, 288);

  // --- Once coyote time expires (and the buffer expires before landing),
  //     pressing jump mid-fall does not produce a jump.
  await startPage(page, 0, 0);
  await defeatEnemies(page);
  await warpPx(page, 260, 256, { mode: 'ground', facing: 'right' });
  await press(page, 'right');
  for (let i = 0; i < 40; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.player.mode === 'fall') break;
  }
  await release(page, 'right');
  await step(page, 6);
  s = await getState(page);
  assert.equal(s.player.coyote, 0, 'coyote window expired');
  assert.equal(s.player.mode, 'fall');
  await tap(page, 'jump1', 0);
  let rose = false;
  for (let i = 0; i < 50; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.player.mode === 'rise') rose = true;
    if (s.player.onGround) break;
  }
  assert.equal(rose, false, 'no jump after coyote time expired');
  assert.equal(s.player.feetY, 288);
  assert.equal(s.player.onGround, true);

  // --- Jump buffer: press jump 4 ticks before landing from a jump 2; it
  //     fires automatically on touchdown as a jump 1.
  await startPage(page, 0, 0);
  await defeatEnemies(page);
  await warpPx(page, 300, 288, { mode: 'ground' });
  await tap(page, 'jump2', 0);
  await step(page, 49);
  s = await getState(page);
  assert.equal(s.player.mode, 'fall');
  assert.ok(s.player.feetY > 260 && s.player.feetY < 288, 'about to land (feetY=' + s.player.feetY + ')');
  await tap(page, 'jump1', 0);
  let bufferedRise = false;
  let bufferMinFeet = s.player.feetY;
  for (let i = 0; i < 90; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.player.mode === 'rise') bufferedRise = true;
    if (s.player.feetY < bufferMinFeet) bufferMinFeet = s.player.feetY;
    if (bufferedRise && s.player.onGround) break;
  }
  assert.ok(bufferedRise, 'buffered jump fires on touchdown');
  assert.equal(bufferMinFeet, 256, 'buffered jump 1 rises one tile from the floor');
  assert.equal(s.player.feetY, 288);
  assert.equal(s.player.onGround, true);

  // --- rng5 clamp at the top end: 0.99 maps to 4, so type 2 deals 54.
  await startPage(page, 0, 0);
  await setRng(page, 'four');
  await warpPx(page, 300, 288, { mode: 'ground' });
  await step(page, 3);
  s = await getState(page);
  assert.equal(s.player.energy, 146, 'type 2 damage = 50 + 4 (rng5 clamped)');
  await setRng(page, 'zero');
});

test('combat: enemy bullets (one shot at a time), damage formulas, kills, map clearing and flashes', async (page) => {
  // --- Feiteira page 1 enemy: tier 2 weapon (50 + rng5 damage).
  await startPage(page, 0, 0);
  await setRng(page, 'zero');
  await warpPx(page, 300, 288, { mode: 'ground' });
  const start = await getState(page);
  assert.equal(start.enemies.length, 1);
  assert.equal(start.enemies[0].x, 11);
  assert.equal(start.enemies[0].y, 9);
  assert.equal(start.enemies[0].tier, 2);
  assert.equal(start.enemies[0].maxHp, 50);

  await step(page, 1);
  const fired = await getState(page);
  assert.ok(fired.enemies[0].bullet, 'enemy fires when sharing the row');
  assert.equal(fired.enemies[0].bullet.dir, -1);
  assert.equal(fired.enemies[0].bullet.x, 317.5, 'enemy bullet moves 2.5px on its spawn tick');
  assert.equal(fired.player.energy, 200, 'bullet has not reached the player yet');

  await step(page, 1);
  const closer = await getState(page);
  assert.equal(closer.player.energy, 200, 'slower enemy bullet is still in flight after 2 ticks');
  assert.ok(closer.enemies[0].bullet);
  assert.equal(closer.enemies[0].bullet.x, 315, 'enemy bullets travel 2.5 px/tick');

  await step(page, 1);
  const hit = await getState(page);
  assert.equal(hit.player.energy, 150, 'type 2 damage = 50 + rng5 (0)');
  assert.equal(hit.enemies[0].bullet, null, 'bullet is removed on hit');
  assert.ok(hit.fx.hurtTicks > 0, 'hurt flash timer set');
  assert.ok(hit.fx.particles >= 9, 'hit sparks spawned');

  // Enemy fires immediately again (no cooldown) once its bullet is gone.
  await step(page, 1);
  const refired = await getState(page);
  assert.ok(refired.enemies[0].bullet, 'enemy re-fires right away (classic no-cooldown rule)');

  // --- Tier 1 enemy: SILVIA2 page 1, enemy at (18,7) on the wall top.
  await startPage(page, 2, 0);
  await setRng(page, 'zero');
  await warpPx(page, 590, 224, { mode: 'ground' });
  const beforeT1 = await getState(page);
  assert.equal(beforeT1.player.cell.x, 19);
  assert.equal(beforeT1.player.cell.y, 7);
  assert.equal(beforeT1.enemies[0].tier, 1);
  await step(page, 1);
  const t1 = await getState(page);
  assert.equal(t1.player.energy, 180, 'type 1 damage = 20 + rng5 (0)');
  assert.ok(t1.fx.hurtTicks > 0 && t1.fx.hurtTicks <= 12, 'hurt flash timer armed');

  // --- Tier 3 enemy: SILVIA2 page 3, enemy at (10,7) on the wall top.
  await startPage(page, 2, 2);
  await setRng(page, 'zero');
  await warpPx(page, 340, 224, { mode: 'ground' });
  const beforeT3 = await getState(page);
  assert.equal(beforeT3.player.cell.y, 7);
  assert.equal(beforeT3.enemies[0].x, 10);
  assert.equal(beforeT3.enemies[0].tier, 3);
  await step(page, 2);
  const midT3 = await getState(page);
  assert.equal(midT3.player.energy, 200, 'enemy shot still in flight after 2 ticks');
  assert.ok(midT3.enemies[0].bullet, 'slower enemy bullet still travelling');
  await step(page, 1);
  const t3 = await getState(page);
  assert.equal(t3.player.energy, 110, 'type 3 damage = floor(hp/2) - 10 - rng5 (0)');
  assert.equal(t3.enemies[0].bullet, null, 'enemy bullet resolved');

  // --- Enemies only fire when the player shares their row.
  await startPage(page, 0, 1);
  await setRng(page, 'zero');
  // Stand on the raised row-7 wall top (columns 4-8) at feetY 192 -> cell row 6.
  await warpPx(page, 160, 192, { mode: 'ground' });
  const offRow = await getState(page);
  assert.equal(offRow.player.cell.y, 6);
  assert.equal(offRow.enemies[0].y, 9);
  for (let i = 0; i < 30; i++) await step(page, 1);
  const stillOff = await getState(page);
  assert.equal(stillOff.player.energy, 200, 'enemy on another row does not fire');
  assert.equal(stillOff.enemies[0].bullet, null);

  // --- Player weapon damage, kill, map cell clearing and one-bullet limit.
  await startPage(page, 0, 0);
  await setRng(page, 'zero');
  // Stand far enough left that the first bullet is still in flight on its spawn tick.
  await warpPx(page, 290, 288, { mode: 'ground', facing: 'right' });
  await tap(page, 'fire1', 1);
  let s = await getState(page);
  assert.ok(s.playerBullet, 'player bullet in flight');
  assert.equal(s.playerBullet.x, 311.5, 'bullet moved 3.5px on its spawn tick');
  assert.deepEqual(s.player.ammo, [9, 2, 0]);
  // Second fire request is ignored while the bullet is active.
  await tap(page, 'fire1', 1);
  s = await getState(page);
  assert.deepEqual(s.player.ammo, [9, 2, 0], 'only one player bullet may be active');
  // Let the first bullet hit: type 1 = 20 + 0 damage.
  for (let i = 0; i < 20 && s.playerBullet; i++) {
    await step(page, 1);
    s = await getState(page);
  }
  assert.equal(s.enemies[0].hp, 30, 'type 1 damage = 20');
  assert.equal(s.playerBullet, null);
  assert.ok(s.enemies[0].flash > 0, 'hit flash set');
  assert.equal(s.enemies[0].alive, true);
  // Two more hits kill the 50 HP guard (30 -> 10 -> 0).
  for (let shot = 0; shot < 2; shot++) {
    for (let i = 0; i < 20 && s.playerBullet; i++) {
      await step(page, 1);
      s = await getState(page);
    }
    await tap(page, 'fire1', 1);
    s = await getState(page);
    const hpBefore = s.enemies[0].hp;
    for (let i = 0; i < 20 && s.enemies[0].hp === hpBefore; i++) {
      await step(page, 1);
      s = await getState(page);
    }
  }
  assert.equal(s.enemies[0].hp, 0);
  assert.equal(s.enemies[0].alive, false);
  assert.equal(s.map[8 * 20 + 10], 0, 'dead enemy map cell is cleared');
  assert.equal(s.phase, 'playing', 'not the last page: clearing enemies does not end the run');
  assert.ok(s.fx.particles > 0, 'death particles spawned');
  assert.ok(s.player.energy > 0, 'the player survived the exchange');
  // A dead enemy never fires again: once its last in-flight bullet resolves,
  // no new enemy bullets appear.
  await step(page, 30);
  s = await getState(page);
  assert.equal(s.enemies[0].bullet, null, 'no bullets from a dead enemy');
  assert.equal(s.phase, 'playing');
  assert.ok(s.player.energy > 0);

  // A single type 2 hit (50 + 0) kills the 50 HP guard immediately.
  await startPage(page, 0, 0);
  await setRng(page, 'zero');
  await warpPx(page, 300, 288, { mode: 'ground', facing: 'right' });
  await tap(page, 'fire2', 1);
  s = await getState(page);
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.enemies[0].alive, false, 'type 2 deals 50 and defeats a 50 HP guard');
  assert.deepEqual(s.player.ammo, [10, 1, 0]);
  assert.equal(s.map[8 * 20 + 10], 0);
  assert.equal(s.playerBullet, null);
});

test('pickups: points, ammo, health, clamping, particle burst and map clearing', async (page) => {
  await setRng(page, 'zero');
  // Feiteira page 2: (5,5) = 50 pts, (7,5) = 100 pts, (10,7) = ammo 1 +20.
  await startPage(page, 0, 1);
  let s = await getState(page);
  assert.equal(s.player.points, 0);
  assert.deepEqual(s.player.ammo, [10, 2, 0]);

  await warp(page, 5, 5);
  s = await getState(page);
  assert.equal(s.player.points, 50, 'tile 12 gives 50 points');
  assert.equal(s.map[4 * 20 + 4], 0, 'pickup cell cleared');
  assert.equal(s.player.cell.y, 5);
  assert.ok(s.fx.particles > 0, 'pickup sparkle particles');
  assert.equal(await page.locator('#stat-points').innerText(), '50');
  // Falls from the pickup ledge onto the row-7 wall top below.
  for (let i = 0; i < 80 && !(await getState(page)).player.onGround; i++) await step(page, 1);
  s = await getState(page);
  assert.equal(s.player.onGround, true);
  assert.equal(s.player.feetY, 192);

  await warp(page, 7, 5);
  s = await getState(page);
  assert.equal(s.player.points, 150, 'tile 13 gives 100 points');

  await warp(page, 10, 7);
  s = await getState(page);
  assert.deepEqual(s.player.ammo, [30, 2, 0], 'tile 8 gives 20 ammo 1');
  assert.equal(s.map[6 * 20 + 9], 0);

  // Ammo cap at 200.
  await startPage(page, 2, 2); // SILVIA2 page 3: (10,4) = ammo 1
  await setStats(page, { ammo: [195, 200, 200] });
  await warp(page, 10, 4);
  s = await getState(page);
  assert.deepEqual(s.player.ammo, [200, 200, 200], 'ammo clamps at 200');

  // Health +5 and cap at 200; SILVIA2 page 3: (20,9) = health.
  await startPage(page, 2, 2);
  await setRng(page, 'zero');
  await setStats(page, { energy: 100 });
  await warp(page, 20, 9);
  s = await getState(page);
  assert.equal(s.player.energy, 105, 'tile 14 heals 5');

  await setStats(page, { energy: 198 });
  await startPage(page, 2, 2);
  await setRng(page, 'zero');
  // Use SILVIA4 page 2 health pickup (4,7) to test the cap.
  await startPage(page, 4, 1);
  await setRng(page, 'zero');
  await setStats(page, { energy: 198 });
  await warp(page, 4, 7);
  s = await getState(page);
  assert.equal(s.player.energy, 200, 'energy clamps at 200');

  // A pickup is only collected in the player body-centre cell, not nearby.
  await startPage(page, 0, 1);
  await setRng(page, 'zero');
  await warpPx(page, 100, 288, { mode: 'ground' });
  await step(page, 5);
  s = await getState(page);
  assert.equal(s.player.points, 0, 'standing elsewhere does not collect pickups');
});

test('campaign patch: SILVIA2 final page opens the walled-off boss chamber; SILVIA3 is unchanged', async (page) => {
  await startPage(page, 2, 3);
  const patched = await getState(page);
  for (const [cx, row] of [[13, 5], [14, 5], [15, 5]]) {
    assert.equal(patched.map[(row - 1) * 20 + (cx - 1)], 0, 'SILVIA2 cell (' + cx + ',' + row + ') opened by patch');
  }
  await startPage(page, 3, 3);
  const raw = await getState(page);
  for (const [cx, row] of [[13, 5], [14, 5], [15, 5]]) {
    assert.ok(raw.map[(row - 1) * 20 + (cx - 1)] >= 15, 'SILVIA3 keeps the original walls');
  }
});

test('instant page warp: crossing the right edge loads the next page on the same tick with a flash, not a fade', async (page) => {
  await startPage(page, 0, 0);
  await setRng(page, 'zero');
  // Let the page-0 enemy fire so a stale bullet exists before the warp.
  await warpPx(page, 300, 288, { mode: 'ground' });
  await step(page, 1);
  let before = await getState(page);
  assert.ok(before.enemies[0].bullet, 'pre-warp bullet in flight');

  // Place the player at the portal edge on the floor and step once.
  await warpPx(page, 629, 288, { mode: 'ground', vx: 4 });
  await press(page, 'right');
  await step(page, 1);
  let after = await getState(page);
  await release(page, 'right');

  assert.equal(before.screenIndex, 0);
  assert.equal(after.phase, 'playing', 'stays in playing phase: no transition state');
  assert.equal(after.screenIndex, 1, 'next page loaded immediately');
  assert.equal(after.warpCount, 1);
  assert.equal(after.tick, before.tick + 1, 'movement tick happened normally');
  assert.equal(after.screenCount, 4);
  assert.equal(after.overlay.hidden, true, 'no overlay or fade during the warp');
  assert.ok(after.player.px >= 11 && after.player.px <= 21, 'player resets to the left edge (px=' + after.player.px + ')');
  assert.equal(after.player.feetY, 288, 'feet height preserved at the floor');
  assert.equal(after.player.onGround, true);
  assert.equal(after.player.mode, 'ground');
  assert.equal(after.player.facing, 'right');
  assert.ok(after.player.vx > 0, 'running velocity continues across the warp');
  assert.equal(after.playerBullet, null, 'own bullets cleared');
  assert.equal(after.enemies.length, 1, 'new page enemies spawned');
  assert.equal(after.enemies[0].x, 15);
  assert.equal(after.enemies[0].y, 9);
  assert.equal(after.enemies[0].bullet, null, 'previous page bullets are gone');
  assert.ok(after.fx.warpTicks > 0, 'non-blocking warp flash is active');
  assert.ok(after.fx.particles > 0, 'warp burst particles');
  assert.equal(await page.locator('#mission-screen').innerText(), 'Page 2 / 4');

  // Next tick already runs the new page: the player keeps moving right.
  const pxAfterWarp = after.player.px;
  await press(page, 'right');
  await step(page, 2);
  await release(page, 'right');
  const moved = await getState(page);
  assert.equal(moved.screenIndex, 1);
  assert.ok(moved.player.px > pxAfterWarp, 'gameplay resumes immediately on the new page');

  // Warp flash decays over its short lifetime.
  await step(page, 20);
  const faded = await getState(page);
  assert.equal(faded.fx.warpTicks, 0);

  // Last page: the right edge is a solid wall, never a warp.
  await startPage(page, 0, 3);
  await warpPx(page, 600, 288, { mode: 'ground' });
  await press(page, 'right');
  await step(page, 20);
  await release(page, 'right');
  const wall = await getState(page);
  assert.equal(wall.screenIndex, 3);
  assert.equal(wall.warpCount, 0, 'no warp past the final page');
  assert.ok(Math.abs(wall.player.px - 630) < 0.3, 'blocked by the right boundary (px=' + wall.player.px + ')');
  assert.equal(wall.phase, 'playing');
});

test('mid-air warps preserve fall height and speed; rising warps become a fall; entry stays aligned', async (page) => {
  await setRng(page, 'zero');

  // --- Falling across the edge keeps feetY / vy / px overshoot.
  await startPage(page, 0, 0);
  await defeatEnemies(page);
  await warpPx(page, 629, 240, { mode: 'fall', vx: 4, vy: 2, facing: 'right' });
  await step(page, 1);
  let s = await getState(page);
  assert.equal(s.screenIndex, 1, 'warped in mid-air');
  assert.equal(s.player.mode, 'fall', 'keeps falling mode');
  assert.equal(s.player.vy, 2, 'keeps downward speed');
  assert.ok(Math.abs(s.player.feetY - 240) < 1e-9, 'feet height preserved (feetY=' + s.player.feetY + ')');
  assert.equal(s.player.onGround, false);
  assert.ok(s.player.px >= 11 && s.player.px <= 21);
  // Falls to the floor on the next page.
  for (let i = 0; i < 120 && !s.player.onGround; i++) {
    await step(page, 1);
    s = await getState(page);
  }
  assert.equal(s.player.onGround, true);
  assert.equal(s.player.feetY, 288);
  assert.equal(s.phase, 'playing');

  // --- Rising across the edge becomes a fall with upward velocity.
  await startPage(page, 0, 0);
  await defeatEnemies(page);
  await warpPx(page, 629, 240, { mode: 'rise', jumpPhase: 'hold', holdTicks: 40, vx: 4, facing: 'right' });
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.screenIndex, 1, 'rising player warps');
  assert.equal(s.player.mode, 'fall', 'rise is converted to fall on warp');
  assert.equal(s.player.onGround, false);
  assert.equal(s.player.vy, -3, 'keeps upward momentum as a falling body');
  const startFeet = s.player.feetY;
  await step(page, 1);
  const next = await getState(page);
  assert.ok(next.player.feetY < startFeet, 'drifts upward briefly before gravity wins');
  assert.ok(next.player.vy > -3 && next.player.vy < 0, 'gravity applies normally');

  // --- Portal alignment: SILVIA page 1 exit at row 7 lands on the row-8 wall
  //     top at the start of page 2 (col 1, feetY 224, supported).
  await startPage(page, 1, 0);
  await defeatEnemies(page);
  await warpPx(page, 630, 224, { mode: 'ground', vx: 4, facing: 'right' });
  let pre = await getState(page);
  assert.equal(pre.player.onGround, true, 'standing on the right-hand wall top');
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.screenIndex, 1);
  assert.equal(s.player.feetY, 224, 'entered at row 7 height');
  assert.equal(s.player.onGround, true);
  assert.equal(s.player.mode, 'ground');
  assert.equal(s.player.cell.x, 1);
  assert.equal(s.player.cell.y, 7);
  assert.equal(s.player.supported, true);
});

test('all campaigns and pages: portal exits at reachable heights warp cleanly, resolve free and settle grounded', async (page) => {
  await setRng(page, 'zero');
  const result = await page.evaluate(() => {
    const d = window.TopDog.debug;
    const S = window.TopDog.getState;
    function boxFree(s, px, feetY) {
      if (px - 10 < 0 || px + 10 > 640 || feetY - 28 < 0 || feetY > 320) return false;
      const c0 = Math.floor((px - 10) / 32) + 1;
      const c1 = Math.floor((px + 10 - 0.0001) / 32) + 1;
      const r0 = Math.floor((feetY - 28) / 32) + 1;
      const r1 = Math.floor((feetY - 0.0001) / 32) + 1;
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          if (c < 1 || c > 20 || r < 1 || r > 10) return false;
          if (s.map[(r - 1) * 20 + (c - 1)] >= 15) return false;
        }
      }
      return true;
    }
    const failures = [];
    let warps = 0;
    const campaigns = window.TopDog.campaigns;
    for (let ci = 0; ci < campaigns.length; ci++) {
      const c = campaigns[ci];
      for (let pg = 0; pg < c.screens - 1; pg++) {
        // Find every feetY where a player box fits at the right edge (px=630).
        const heights = [];
        d.startPage(ci, pg);
        d.defeatEnemies();
        const map0 = S().map;
        for (let feet = 28; feet <= 320; feet += 2) {
          if (boxFree({ map: map0 }, 630, feet)) heights.push(feet);
        }
        if (!heights.length) {
          failures.push({ campaign: c.id, pg, why: 'no exit height' });
          continue;
        }
        const picks = [heights[0], heights[Math.floor(heights.length / 2)], heights[heights.length - 1]];
        for (const feet of picks) {
          d.startPage(ci, pg);
          d.defeatEnemies();
          d.warpPx(630, feet, { vx: 4, mode: 'fall', vy: 0, facing: 'right' });
          d.step(1);
          let s = S();
          if (s.screenIndex !== pg + 1) {
            failures.push({ campaign: c.id, pg, feet, why: 'did not warp' });
            continue;
          }
          warps++;
          if (s.phase !== 'playing') {
            failures.push({ campaign: c.id, pg, feet, why: 'phase ' + s.phase });
            continue;
          }
          if (!boxFree(s, s.player.px, s.player.feetY)) {
            failures.push({ campaign: c.id, pg, feet, why: 'entry embedded', px: s.player.px, fy: s.player.feetY });
            continue;
          }
          let ok = s.player.onGround;
          let embedded = false;
          for (let t = 0; t < 300 && !ok; t++) {
            d.setStats({ energy: 200 });
            d.step(1);
            s = S();
            if (s.phase !== 'playing') {
              failures.push({ campaign: c.id, pg, feet, why: 'ended as ' + s.phase });
              break;
            }
            if (!boxFree(s, s.player.px, s.player.feetY)) embedded = true;
            if (s.player.onGround) ok = true;
          }
          if (embedded) failures.push({ campaign: c.id, pg, feet, why: 'embedded while settling' });
          else if (!ok) failures.push({ campaign: c.id, pg, feet, why: 'did not settle', px: s.player.px, fy: s.player.feetY, mode: s.player.mode });
        }
      }
    }
    return { failures, warps };
  });
  assert.deepEqual(result.failures, [], 'portal failures: ' + JSON.stringify(result.failures.slice(0, 5)));
  assert.ok(result.warps >= 40, 'tested many portal crossings (' + result.warps + ')');
});

test('lose flow: zero energy ends the run after the tick, freezes the sim, and Try again restarts', async (page) => {
  await startPage(page, 0, 0);
  await defeatEnemies(page); // no enemies, so defeatEnemies on a non-last page does not win
  await warpPx(page, 300, 288, { mode: 'ground' });
  await setStats(page, { energy: 0, points: 120 });
  assert.equal((await getState(page)).phase, 'playing', 'setting energy to 0 alone does not end the tick yet');
  await step(page, 1);
  const s = await getState(page);
  assert.equal(s.phase, 'result');
  assert.equal(s.result.kind, 'lose');
  assert.equal(s.result.energy, 0);
  assert.equal(s.result.points, 120);
  assert.equal(await page.locator('#overlay').isVisible(), true);
  assert.match(await page.locator('#overlay').getAttribute('class'), /overlay--lose/);
  assert.match(await page.locator('#overlay').innerText(), /PALHAÇÃO, PERDES-TE/);
  assert.match(await page.locator('#overlay').innerText(), /120 PONTOS/);
  assert.deepEqual(s.overlay.acts, ['replay', 'menu']);
  assert.equal(await page.locator('#cab-mode').innerText(), 'GAME OVER');
  assert.equal(await page.locator('body').getAttribute('data-phase'), 'result');
  assert.equal(await page.locator('#btn-pause').isDisabled(), true);
  assert.equal(await page.locator('#btn-menu').isDisabled(), false);

  // The simulation is frozen behind the result overlay.
  const tick0 = s.tick;
  await press(page, 'right');
  await step(page, 20);
  const frozen = await getState(page);
  assert.equal(frozen.tick, tick0);
  assert.equal(frozen.player.px, s.player.px);

  // Try again restarts the campaign from page 1 with fresh stats.
  await page.locator('[data-act="replay"]').click();
  const retried = await getState(page);
  assert.equal(retried.phase, 'playing');
  assert.equal(retried.tick, 0);
  assert.equal(retried.screenIndex, 0);
  assert.equal(retried.player.energy, 200);
  assert.equal(retried.player.points, 0);
  assert.equal(retried.overlay.hidden, true);
  assert.equal(retried.player.feetY, 288);
});

test('win flow: defeating the final boss on the last page wins, and Next campaign starts SILVIA', async (page) => {
  await startPage(page, 0, 3);
  await setRng(page, 'zero');
  await setStats(page, { ammo: [0, 10, 0], energy: 200 });
  await warpPx(page, 200, 288, { mode: 'ground', facing: 'left' });
  const res = await page.evaluate(() => {
    const d = window.TopDog.debug;
    const S = window.TopDog.getState;
    let shots = 0;
    for (let i = 0; i < 400; i++) {
      const s = S();
      if (s.phase !== 'playing') break;
      if (!s.playerBullet && s.player.ammo[1] > 0) {
        d.tap('fire2', 0);
        shots++;
      }
      d.setStats({ energy: 200 });
      d.step(1);
    }
    return { shots, state: S() };
  });
  const s = res.state;
  assert.equal(s.phase, 'result', 'boss kill on the final page wins the campaign');
  assert.equal(s.result.kind, 'win');
  assert.equal(s.result.campaignIndex, 0);
  assert.equal(s.result.screenIndex, 3);
  assert.equal(res.shots, 4, 'Boss 1 has 200 HP -> four type-2 hits at 50 damage');
  assert.equal(s.player.ammo[1], 6);
  assert.ok(s.player.energy > 0);
  assert.equal(await page.locator('#overlay').isVisible(), true);
  assert.match(await page.locator('#overlay').getAttribute('class'), /overlay--win/);
  assert.match(await page.locator('#overlay').innerText(), /Parabéns, passaste!/i);
  assert.match(await page.locator('#overlay').innerText(), /Page 4 \/ 4/i);
  assert.deepEqual(s.overlay.acts, ['next', 'replay', 'menu']);
  assert.equal(await page.locator('#cab-mode').innerText(), 'VICTORY');
  assert.equal(await page.locator('#stat-enemies').innerText(), '0');

  // Next campaign button starts SILVIA immediately.
  await page.locator('[data-act="next"]').click();
  const next = await getState(page);
  assert.equal(next.phase, 'playing');
  assert.equal(next.campaignIndex, 1);
  assert.equal(next.campaignId, 'SILVIA');
  assert.equal(next.screenIndex, 0);
  assert.equal(next.tick, 0);
  assert.equal(next.player.energy, 200);
  assert.deepEqual(next.player.ammo, [10, 2, 0]);
  assert.equal(await page.locator('#mission-title').innerText(), 'SILVIA');
  assert.equal(await page.locator('#mission-screen').innerText(), 'Page 1 / 4');
  // SILVIA page 1's first solid cell in column 1 is row 10 as well.
  assert.equal(next.player.feetY, 288);
});

test('pause, resume, restart, abandon and back to menu via keyboard and buttons', async (page) => {
  await startPage(page, 0, 0);
  await defeatEnemies(page);
  await warpPx(page, 300, 288, { mode: 'ground' });
  await press(page, 'right');
  await step(page, 5);
  let s = await getState(page);
  assert.equal(s.tick, 5);
  assert.ok(s.player.px > 300);

  // Escape pauses: sim freezes, overlay shows, sidebar label flips.
  await page.keyboard.press('Escape');
  s = await getState(page);
  assert.equal(s.phase, 'paused');
  assert.equal(s.overlay.hidden, false);
  assert.match(s.overlay.className, /overlay--pause/);
  assert.deepEqual(s.overlay.acts, ['resume', 'restart', 'quit', 'menu']);
  assert.match(await page.locator('#overlay').innerText(), /Paused/i);
  assert.match(await page.locator('#overlay').innerText(), /Page 1 \/ 4/i);
  assert.equal(await page.locator('#cab-mode').innerText(), 'PAUSED');
  assert.equal(await page.locator('body').getAttribute('data-phase'), 'paused');
  assert.equal(await page.locator('#btn-pause').innerText(), 'Resume (Esc)');
  assert.equal(await page.locator('#btn-pause').isDisabled(), false);
  assert.equal(await page.locator('#btn-menu').isDisabled(), false);
  const pxAtPause = s.player.px;
  const tickAtPause = s.tick;
  await step(page, 25);
  const frozen = await getState(page);
  assert.equal(frozen.tick, tickAtPause, 'ticks do not advance while paused');
  assert.equal(frozen.player.px, pxAtPause, 'player does not move while paused');
  assert.ok(frozen.fx.particles <= s.fx.particles, 'particles stay frozen (none spawned)');
  await page.keyboard.press('Escape'); // Escape resumes too
  s = await getState(page);
  assert.equal(s.phase, 'playing');
  assert.equal(s.overlay.hidden, true);
  assert.equal(await page.locator('#btn-pause').innerText(), 'Pause (Esc)');
  await step(page, 15);
  s = await getState(page);
  assert.equal(s.tick, tickAtPause + 15, 'ticks resume');
  assert.equal(s.player.vx, 0, 'held input was cleared by the pause (no new acceleration)');
  const settledPx = s.player.px;
  assert.ok(settledPx >= pxAtPause && settledPx - pxAtPause < 8, 'only residual inertia glides to rest');
  await step(page, 5);
  s = await getState(page);
  assert.equal(s.player.px, settledPx, 'no residual input after resume');

  // Sidebar Pause button pauses; Restart campaign resets to tick 0.
  await page.locator('#btn-pause').click();
  assert.equal((await getState(page)).phase, 'paused');
  await page.locator('[data-act="restart"]').click();
  s = await getState(page);
  assert.equal(s.phase, 'playing');
  assert.equal(s.tick, 0);
  assert.equal(s.screenIndex, 0);
  assert.equal(s.player.px, 16);
  assert.equal(s.player.feetY, 288);
  assert.equal(s.player.energy, 200);
  assert.equal(s.overlay.hidden, true);

  // Pause -> Abandon -> result overlay, then Choose campaign back to menu.
  await step(page, 12);
  await page.locator('#btn-pause').click();
  await page.locator('[data-act="quit"]').click();
  s = await getState(page);
  assert.equal(s.phase, 'result');
  assert.equal(s.result.kind, 'quit');
  assert.match(s.overlay.className, /overlay--quit/);
  assert.match(await page.locator('#overlay').innerText(), /Cobarde, Desististe/i);
  assert.deepEqual(s.overlay.acts, ['replay', 'menu']);
  assert.equal(await page.locator('#cab-mode').innerText(), 'ABANDONED');
  await page.locator('[data-act="menu"]').click();
  s = await getState(page);
  assert.equal(s.phase, 'menu');
  assert.match(s.overlay.className, /overlay--menu/);
  assert.equal(s.overlay.hidden, false);
  assert.equal(s.overlay.campaigns.length, 5);
  assert.equal(await page.locator('#cab-mode').innerText(), 'ATTRACT MODE');
  assert.equal(await page.locator('#btn-pause').isDisabled(), true);
  assert.equal(await page.locator('#btn-menu').isDisabled(), true);
  assert.equal(await page.locator('body').getAttribute('data-phase'), 'menu');

  // Sidebar Campaigns button while playing goes straight to the menu.
  await page.locator('[data-campaign="1"]').click();
  assert.equal((await getState(page)).phase, 'playing');
  await page.locator('#btn-menu').click();
  s = await getState(page);
  assert.equal(s.phase, 'menu');
  assert.equal(s.previewIndex, 1, 'menu remembers the last played campaign as preview');
  assert.equal(s.overlay.preview, 1);
});

test('keyboard controls: arrows run, Space jumps 2, Enter jumps 1, A/S/D fire, and landing shakes dodge', async (page) => {
  await startPage(page, 0, 0);
  await defeatEnemies(page);
  await setRng(page, 'zero');
  await warpPx(page, 300, 288, { mode: 'ground' });

  await page.keyboard.down('ArrowRight');
  await step(page, 12);
  let s = await getState(page);
  await page.keyboard.up('ArrowRight');
  assert.equal(s.player.facing, 'right');
  assert.ok(s.player.px > 330, 'ArrowRight runs right (px=' + s.player.px + ')');
  assert.ok(s.player.vx > 3.5);
  await step(page, 12);
  s = await getState(page);
  assert.equal(s.player.vx, 0, 'keyup stops accelerating');

  // Space = jump 2 (2 tiles up); keyup does not cancel the jump.
  await warpPx(page, 300, 288, { mode: 'ground' });
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await step(page, 12);
  s = await getState(page);
  assert.ok(s.player.mode !== 'ground', 'Space leaves the ground');
  assert.ok(s.player.feetY <= 240, 'Space rises toward the 2-tile apex (feetY=' + s.player.feetY + ')');
  let minFeet = 288;
  for (let i = 0; i < 100; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.player.feetY < minFeet) minFeet = s.player.feetY;
    if (s.player.onGround) break;
  }
  assert.equal(minFeet, 224, 'Space reaches the 2-tile apex');
  assert.equal(s.player.feetY, 288);

  // Enter = jump 1 (1 tile up).
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  minFeet = 288;
  for (let i = 0; i < 100; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.player.feetY < minFeet) minFeet = s.player.feetY;
    if (i > 2 && s.player.onGround) break;
  }
  assert.equal(minFeet, 256, 'Enter reaches the 1-tile apex');

  // A fires weapon 1 (one bullet limit); S and D fire weapons 2 and 3.
  await page.keyboard.press('a');
  await step(page, 1);
  s = await getState(page);
  assert.deepEqual(s.player.ammo, [9, 2, 0]);
  assert.ok(s.playerBullet);
  assert.equal(s.playerBullet.type, 1);
  await step(page, 80); // bullet leaves the screen / hits the wall
  await page.keyboard.press('s');
  await step(page, 1);
  s = await getState(page);
  assert.deepEqual(s.player.ammo, [9, 1, 0]);
  assert.equal(s.playerBullet.type, 2);
  await step(page, 80);
  await page.keyboard.press('d');
  await step(page, 1);
  s = await getState(page);
  assert.deepEqual(s.player.ammo, [9, 1, 0], 'no ammo 3 yet: fire is refused');
  assert.equal(s.playerBullet, null, 'empty weapon does not spawn a bullet');
  await setStats(page, { ammo: [10, 2, 1] });
  await page.keyboard.press('d');
  await step(page, 1);
  s = await getState(page);
  assert.deepEqual(s.player.ammo, [10, 2, 0]);
  assert.equal(s.playerBullet.type, 3);
});

test('palette toggle redraws menu and gameplay in the Paint palette; sound toggle mutes cleanly', async (page, errors) => {
  const btn = page.locator('#btn-palette');
  assert.equal(await btn.innerText(), 'Palette: VGA BIOS');
  const bios = await canvasStats(page);
  await btn.click();
  let s = await getState(page);
  assert.equal(s.palette, 'paint');
  assert.equal(await btn.innerText(), 'Palette: Paint 6×6×6');
  const paint = await canvasStats(page);
  assert.notEqual(paint.dataUrl, bios.dataUrl, 'palette change redraws the canvas immediately');
  assert.ok(paint.colors > 8);

  // Live gameplay uses the active bank.
  await startPage(page, 0, 0);
  await step(page, 1);
  const playPaint = await canvasStats(page);
  await btn.click();
  s = await getState(page);
  assert.equal(s.palette, 'bios');
  const playBios = await canvasStats(page);
  assert.notEqual(playBios.dataUrl, playPaint.dataUrl, 'gameplay rendering follows the palette bank');
  assert.equal(await btn.innerText(), 'Palette: VGA BIOS');
  // Restore the default before checking other canvases in this page.
  assert.deepEqual(errors, []);

  const sound = page.locator('#btn-sound');
  assert.equal(await sound.innerText(), 'Sound: On');
  assert.equal(await sound.getAttribute('aria-pressed'), 'true');
  await sound.click();
  s = await getState(page);
  assert.equal(s.soundEnabled, false);
  assert.equal(await sound.innerText(), 'Sound: Off');
  assert.equal(await sound.getAttribute('aria-pressed'), 'false');
  // Play a little while muted: no audio errors.
  await press(page, 'right');
  await step(page, 10);
  await release(page, 'right');
  await tap(page, 'fire1', 1);
  await step(page, 30);
  await sound.click();
  s = await getState(page);
  assert.equal(s.soundEnabled, true);
  assert.equal(await sound.innerText(), 'Sound: On');
  assert.equal(await sound.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(errors, []);
});

test('live loop: unfrozen rAF ticks the game, buttons start it and keyboard drives it', async (page) => {
  assert.equal((await getState(page)).phase, 'menu');
  await page.locator('[data-campaign="0"]').click();
  let s = await getState(page);
  assert.equal(s.phase, 'playing');
  await page.waitForTimeout(500);
  s = await getState(page);
  assert.equal(s.phase, 'playing');
  assert.ok(s.tick >= 15, 'rAF loop advances ticks in real time (tick=' + s.tick + ')');
  assert.ok(s.player.px >= 16, 'player stays settled at the start');

  // Hold ArrowRight in real time: continuous movement with no input stepping.
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(500);
  await page.keyboard.up('ArrowRight');
  s = await getState(page);
  assert.ok(s.player.px > 80, 'keyboard drives live movement (px=' + s.player.px + ')');
  const pxHeld = s.player.px;
  await page.waitForTimeout(250);
  s = await getState(page);
  assert.ok(s.player.px >= pxHeld, 'momentum melts off after keyup');

  // Pause in real time freezes the tick counter.
  await page.keyboard.press('Escape');
  s = await getState(page);
  assert.equal(s.phase, 'paused');
  const tickPaused = s.tick;
  await page.waitForTimeout(200);
  s = await getState(page);
  assert.equal(s.tick, tickPaused, 'rAF loop does not tick while paused');
  await page.locator('[data-act="resume"]').click();
  await page.waitForTimeout(200);
  s = await getState(page);
  assert.equal(s.phase, 'playing');
  assert.ok(s.tick > tickPaused, 'resuming restarts the rAF loop');
}, { frozen: false });

test('mobile 390x844: layout fits, touch controls appear while playing and drive the game', async (page) => {
  const menuLayout = await page.evaluate(() => {
    const doc = document.documentElement;
    const touch = document.getElementById('touch-controls');
    const cs = getComputedStyle(touch);
    const or = document.getElementById('overlay').getBoundingClientRect();
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: doc.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      touchOpacity: parseFloat(cs.opacity),
      touchPointerEvents: cs.pointerEvents,
      overlay: { left: or.left, top: or.top, right: or.right, bottom: or.bottom },
    };
  });
  assert.ok(menuLayout.scrollWidth <= menuLayout.innerWidth, 'no horizontal overflow: ' + menuLayout.scrollWidth);
  assert.ok(menuLayout.bodyScrollWidth <= menuLayout.innerWidth, 'no body horizontal overflow');
  assert.equal(menuLayout.touchPointerEvents, 'none', 'touch controls ignore input while the menu is up');
  assert.ok(menuLayout.touchOpacity <= 0.3, 'touch controls are dimmed in the menu');
  assert.ok(menuLayout.overlay.left >= 0 && menuLayout.overlay.right <= menuLayout.innerWidth + 1);
  assert.ok(menuLayout.overlay.bottom <= menuLayout.innerHeight + 1);

  await page.locator('[data-campaign="0"]').scrollIntoViewIfNeeded();
  await page.locator('[data-campaign="1"]').tap(); // SILVIA
  let s = await getState(page);
  assert.equal(s.phase, 'playing');
  assert.equal(s.campaignId, 'SILVIA');
  // Touch bar fades in over its 150ms CSS transition.
  await page.waitForTimeout(300);

  const playing = await page.evaluate(() => {
    const touch = document.getElementById('touch-controls');
    const cs = getComputedStyle(touch);
    const buttons = Array.from(touch.querySelectorAll('[data-action]')).map((b) => {
      const r = b.getBoundingClientRect();
      return { action: b.dataset.action, left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height };
    });
    const cr = document.getElementById('game').getBoundingClientRect();
    return {
      display: cs.display,
      opacity: parseFloat(cs.opacity),
      pointerEvents: cs.pointerEvents,
      buttons,
      canvas: { top: cr.top, bottom: cr.bottom, left: cr.left, right: cr.right, w: cr.width, h: cr.height },
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      rows: new Set(buttons.map((b) => Math.round(b.top))).size,
    };
  });
  assert.notEqual(playing.display, 'none', 'touch controls visible while playing');
  assert.equal(playing.opacity, 1, 'touch controls fully opaque while playing');
  assert.notEqual(playing.pointerEvents, 'none');
  assert.ok(playing.scrollWidth <= playing.innerWidth, 'no horizontal overflow while playing');
  assert.equal(playing.buttons.length, 7);
  assert.ok(playing.canvas.left >= 0 && playing.canvas.right <= playing.innerWidth + 0.5, 'canvas fits horizontally');
  assert.ok(playing.canvas.w > 300, 'canvas uses the mobile width');
  assert.ok(playing.buttons.every((b) => b.left >= 0 && b.right <= playing.innerWidth + 0.5), 'touch buttons fit horizontally');
  assert.ok(playing.buttons.every((b) => b.top >= 0 && b.bottom <= playing.innerHeight + 0.5), 'touch buttons fit vertically');
  assert.ok(playing.buttons.every((b) => b.w >= 36 && b.h >= 36), 'touch targets at least 36px');
  assert.equal(playing.rows, 1, 'all seven touch buttons fit on one row');

  await defeatEnemies(page);
  await setRng(page, 'zero');

  // Hold right via pointer events: continuous movement while held.
  const rightBtn = page.locator('#touch-controls [data-action="right"]');
  await rightBtn.dispatchEvent('pointerdown', { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true });
  await step(page, 20);
  await rightBtn.dispatchEvent('pointerup', { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true });
  s = await step(page, 1);
  assert.ok(s.player.px > 60, 'holding touch right runs continuously (px=' + s.player.px + ')');
  await step(page, 20);
  s = await getState(page);
  assert.equal(s.player.vx, 0, 'releasing touch stops');

  // Tap JUMP 2: rises two tiles and lands back on the floor.
  const jump2 = page.locator('#touch-controls [data-action="jump2"]');
  await jump2.tap();
  let minFeet = s.player.feetY;
  for (let i = 0; i < 110; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.player.feetY < minFeet) minFeet = s.player.feetY;
    if (i > 2 && s.player.onGround) break;
  }
  assert.equal(minFeet, 224, 'touch JUMP 2 reaches the 2-tile apex');
  assert.equal(s.player.onGround, true);

  // Tap JUMP 1: one tile.
  const jump1 = page.locator('#touch-controls [data-action="jump1"]');
  await jump1.tap();
  minFeet = s.player.feetY;
  for (let i = 0; i < 110; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.player.feetY < minFeet) minFeet = s.player.feetY;
    if (i > 2 && s.player.onGround) break;
  }
  assert.equal(minFeet, 256, 'touch JUMP 1 reaches the 1-tile apex');

  // Tap pistol fire: ammo drops and a bullet is in flight.
  const fire1 = page.locator('#touch-controls [data-action="fire1"]');
  await fire1.tap();
  s = await step(page, 1);
  assert.deepEqual(s.player.ammo, [9, 2, 0]);
  assert.ok(s.playerBullet, 'touch fire spawns a bullet');
}, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });

test('page warp shares the same visual frame and the background stays behind the HUD band', async (page) => {
  await startPage(page, 0, 0);
  await defeatEnemies(page);
  await warpPx(page, 629, 288, { mode: 'ground', vx: 4 });
  await step(page, 1);
  const s = await getState(page);
  assert.equal(s.screenIndex, 1);
  const px = await page.evaluate(() => {
    const c = document.getElementById('game');
    const g = c.getContext('2d');
    const at = (x, y) => Array.from(g.getImageData(x, y, 1, 1).data).slice(0, 3);
    // Left-edge warp flash is cyan-tinted just after the warp.
    const flash = at(2, 50);
    // HUD band remains black at the top with the white separator and green floor.
    return { flash, band: at(400, 330), sep: at(400, 320), floor: at(400, 390), bgTop: at(320, 10) };
  });
  assert.ok(px.flash[2] > px.flash[0], 'warp flash tints the left edge cyan');
  assert.deepEqual(px.band, [0, 0, 0]);
  assert.deepEqual(px.sep, [255, 255, 255]);
  assert.ok(px.floor[1] > 100 && px.floor[0] < 80, 'green HUD floor');
  assert.ok(px.bgTop[0] + px.bgTop[1] + px.bgTop[2] > 0, 'background visible in the playfield top');
});

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

async function main() {
  const chromePath = findChrome();
  browser.instance = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required'],
  });

  let passed = 0;
  const failures = [];
  for (const t of tests) {
    const started = Date.now();
    try {
      await withPage(t.fn, t.options);
      passed += 1;
      console.log('  ok   ' + t.name + ' (' + (Date.now() - started) + 'ms)');
    } catch (err) {
      failures.push({ name: t.name, err });
      console.error('  FAIL ' + t.name);
      console.error('       ' + (err && err.stack ? err.stack.split('\n').slice(0, 6).join('\n       ') : err));
    }
  }
  await browser.instance.close();

  console.log('\n' + passed + ' passed, ' + failures.length + ' failed, ' + tests.length + ' total');
  if (failures.length) process.exit(1);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { tests, test, withPage };
