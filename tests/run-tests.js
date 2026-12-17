#!/usr/bin/env node
'use strict';

/*
 * End-to-end browser tests for the TopDog web port.
 *
 * Runs headless Chrome through playwright-core against the self-contained
 * index.html (opened via file://) and drives the deterministic debug API
 * exposed on window.TopDog.
 *
 *   node tests/run-tests.js
 *   CHROME_PATH=/path/to/chrome node tests/run-tests.js
 */

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..');
const PAGE_URL = 'file://' + path.join(ROOT, 'index.html');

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
  throw new Error(
    'No Chrome/Chromium binary found. Set CHROME_PATH to your browser executable.'
  );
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
    await page.waitForFunction(() => !!(window.TopDog && window.TopDog.debug));
    // Freeze the rAF clock so every test drives time through debug.step().
    await page.evaluate(() => window.TopDog.debug.freeze(true));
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
const setRng = (page, kind) =>
  page.evaluate((k) => {
    if (k === 'zero') {
      window.TopDog.debug.setRng(() => 0);
    } else if (k === 'one') {
      window.TopDog.debug.setRng(() => 1);
    } else {
      let seed = 0x1234abcd;
      window.TopDog.debug.setRng(() => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      });
    }
  }, kind || 'prng');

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

// Advance until the player is grounded and idle again (bounded).
async function settle(page, maxTicks = 600) {
  await page.evaluate((limit) => {
    const d = window.TopDog.debug;
    for (let i = 0; i < limit; i++) {
      const s = window.TopDog.getState();
      if (s.phase === 'playing' && s.player.mode === 'idle') return;
      d.step(1);
    }
    throw new Error('player never settled');
  }, maxTicks);
  return getState(page);
}

// Start a campaign through the debug API and settle the intro drop.
async function startAndSettle(page, index) {
  await page.evaluate((i) => window.TopDog.debug.startCampaign(i), index);
  const afterStart = await getState(page);
  await step(page, 14);
  const afterFade = await getState(page);
  const settled = await settle(page);
  return { afterStart, afterFade, settled };
}

async function walk(page, dir, count = 1) {
  for (let i = 0; i < count; i++) await tap(page, dir, 8);
}

// Trigger the right-edge exit, run the full fade-out / fade-in transition.
async function goNextScreen(page, expectedScreen) {
  let s = await getState(page);
  assert.equal(s.player.px, 20);
  assert.equal(s.player.mode, 'idle');
  await tap(page, 'right', 1);
  s = await getState(page);
  assert.equal(s.phase, 'transition', 'exit should start a transition');
  assert.equal(s.transition.phase, 'out');
  assert.equal(s.transition.ticks, 0);
  assert.equal(s.transition.nextScreen, expectedScreen);
  assert.equal(s.transition.entryRow, s.player.py);

  await step(page, 14);
  s = await getState(page);
  assert.equal(s.phase, 'transition', 'fade-in in progress');
  assert.equal(s.transition.phase, 'in');
  assert.equal(s.transition.ticks, 0);
  assert.equal(s.screenIndex, expectedScreen, 'screen index advances after fade-out');
  assert.equal(s.player.px, 1);

  await step(page, 13);
  s = await getState(page);
  assert.equal(s.phase, 'transition', 'fade-in ends on tick 14');
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.phase, 'playing', 'fade-in finished');
  assert.equal(s.screenIndex, expectedScreen);
  return s;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test('loads offline from index.html with no errors and all five campaigns', async (page, errors, requests) => {
  assert.equal(await page.title(), 'TopDog — play the 1998 DOS game in your browser');
  const canvas = await page.locator('#game').evaluate((c) => ({
    w: c.width,
    h: c.height,
    tag: c.tagName,
  }));
  assert.deepEqual(canvas, { w: 320, h: 200, tag: 'CANVAS' });

  const info = await page.evaluate(() => ({
    ids: window.TopDog.campaigns.map((c) => c.id),
    screens: window.TopDog.campaigns.map((c) => c.screens),
    patches: window.TopDog.campaigns.map((c) => c.patches),
    state: window.TopDog.getState(),
  }));
  assert.deepEqual(info.ids, ['Feiteira', 'SILVIA', 'SILVIA2', 'SILVIA3', 'SILVIA4']);
  assert.deepEqual(info.screens, [4, 4, 4, 4, 4]);
  assert.equal(info.patches[2].length, 1, 'SILVIA2 records its accessibility patch');
  assert.equal(info.patches[2][0].screen, 4);
  assert.deepEqual(info.patches[2][0].cells, [[13, 5], [14, 5], [15, 5]]);
  assert.match(info.patches[2][0].reason, /Boss 1/);
  assert.equal(info.state.phase, 'menu');
  assert.equal(info.state.palette, 'bios');

  // Entire page is self-contained: every request is a local file:// URL.
  assert.ok(requests.length > 0, 'page should load');
  for (const url of requests) assert.ok(url.startsWith('file://'), 'external request: ' + url);
  assert.equal(await page.locator('#overlay').isVisible(), true);
  assert.equal(await page.locator('[data-campaign]').count(), 5);
  assert.equal(await page.locator('#cab-mode').innerText(), 'ATTRACT MODE');

  const stats = await canvasStats(page);
  assert.ok(stats.opaque > 5000, 'canvas renders the menu preview');
  assert.ok(stats.colors > 8, 'preview uses multiple palette colours');

  // Touch controls are hidden on a desktop pointer.
  const touchDisplay = await page.locator('#touch-controls').evaluate((el) => getComputedStyle(el).display);
  assert.equal(touchDisplay, 'none');
});

test('menu cards preview campaigns and show metadata', async (page) => {
  const cards = page.locator('[data-campaign]');
  assert.equal(await cards.count(), 5);

  const before = await canvasStats(page);
  await cards.nth(2).hover();
  await step(page, 1); // force a render even though the clock is frozen
  let s = await getState(page);
  assert.equal(s.previewIndex, 2);
  assert.equal(s.campaignId, 'SILVIA2');
  assert.equal(await cards.nth(2).getAttribute('aria-current'), 'true');
  const preview2 = await canvasStats(page);
  assert.notEqual(preview2.dataUrl, before.dataUrl, 'preview changes the rendered screen');

  await cards.nth(4).focus();
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.previewIndex, 4);
  assert.equal(s.campaignId, 'SILVIA4');
  const preview4 = await canvasStats(page);
  assert.notEqual(preview4.dataUrl, preview2.dataUrl);

  // SILVIA2 campaign card mentions the accessibility fix; metadata is shown.
  const s2Text = await cards.nth(2).innerText();
  assert.match(s2Text, /SILVIA2/);
  assert.match(s2Text, /accessible fix/i);
  assert.match(s2Text, /4 screens/);
  assert.match(s2Text, /enemies/);
  const menuText = await page.locator('#overlay').innerText();
  assert.match(menuText, /Space/);
  assert.match(menuText, /jump 2/i);
  assert.match(menuText, /VGA BIOS palette/);
});

test('clicking a campaign starts the intro fade and drops the player to the floor', async (page) => {
  await page.locator('[data-campaign="0"]').click();
  let s = await getState(page);
  assert.equal(s.phase, 'transition');
  assert.equal(s.campaignIndex, 0);
  assert.equal(s.screenIndex, 0);
  assert.equal(s.player.px, 1);
  assert.equal(s.player.py, 1);
  assert.equal(await page.locator('#overlay').isVisible(), false);
  assert.equal(await page.locator('#mission-title').innerText(), 'Feiteira');
  assert.equal(await page.locator('#mission-screen').innerText(), 'Screen 1 / 4');
  assert.equal(await page.locator('#cab-mode').innerText(), 'STARTING…');
  assert.equal(await page.locator('#btn-menu').isDisabled(), true);
  assert.equal(await page.locator('#btn-pause').isDisabled(), true);

  await step(page, 13);
  s = await getState(page);
  assert.equal(s.phase, 'transition', 'still fading in after 13 ticks');
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.phase, 'playing');
  assert.equal(s.tick, 0);
  assert.equal(s.player.mode, 'fall');
  assert.equal(s.player.py, 1);
  assert.equal(await page.locator('#cab-mode').innerText(), 'PLAYING');
  assert.equal(await page.locator('#btn-menu').isDisabled(), false);
  assert.equal(await page.locator('#btn-pause').isDisabled(), false);

  // 8 rows * 17 ticks = 136 ticks of falling.
  await step(page, 135);
  s = await getState(page);
  assert.equal(s.player.mode, 'fall', 'still one tick above the floor');
  assert.equal(s.player.py, 8);
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.player.mode, 'idle');
  assert.equal(s.player.px, 1);
  assert.equal(s.player.py, 9);
  assert.equal(s.player.energy, 200);
  assert.deepEqual(s.player.ammo, [10, 2, 0]);
  assert.equal(s.tick, 136);
  assert.equal(await page.locator('#stat-energy').innerText(), '200 / 200');
  assert.equal(await page.locator('#stat-ammo').innerText(), '10 / 2 / 0');
  assert.equal(await page.locator('#stat-enemies').innerText(), '1');
  const stats = await canvasStats(page);
  assert.ok(stats.opaque > 5000);
});

test('movement: walking, turning, jumps, air steering and wall tops', async (page) => {
  const { settled } = await startAndSettle(page, 0);
  assert.equal(settled.player.px, 1);
  assert.equal(settled.player.py, 9);
  await setRng(page, 'zero');

  // Walk three cells right.
  await walk(page, 'right', 3);
  let s = await getState(page);
  assert.equal(s.player.px, 4);
  assert.equal(s.player.py, 9);
  assert.equal(s.player.facing, 'right');
  assert.equal(s.player.mode, 'idle');

  // Turn around without moving, then walk left.
  await tap(page, 'left', 1);
  s = await getState(page);
  assert.equal(s.player.px, 4);
  assert.equal(s.player.facing, 'left');
  await walk(page, 'left');
  s = await getState(page);
  assert.equal(s.player.px, 3);
  assert.equal(s.player.facing, 'left');

  // Turning right does not move; then walk right to the wall at (8,9).
  await tap(page, 'right', 1);
  s = await getState(page);
  assert.equal(s.player.px, 3);
  assert.equal(s.player.facing, 'right');
  await walk(page, 'right', 4);
  s = await getState(page);
  assert.equal(s.player.px, 7);
  assert.equal(s.player.facing, 'right');
  await tap(page, 'right', 16);
  s = await getState(page);
  assert.equal(s.player.px, 7, 'wall at (8,9) blocks walking');
  assert.equal(s.player.mode, 'idle');

  // Jump 2 from (7,9): apex (7,7) after 34 ticks.
  await tap(page, 'jump2', 34);
  s = await getState(page);
  assert.equal(s.player.px, 7);
  assert.equal(s.player.py, 7);
  assert.equal(s.player.mode, 'fall');
  // Air-steer right onto the wall top: falls from row 7 to row 8 (16 more ticks).
  await tap(page, 'right', 1);
  s = await getState(page);
  assert.equal(s.player.px, 8);
  assert.equal(s.player.py, 7);
  assert.equal(s.player.mode, 'fall');
  await step(page, 15);
  s = await getState(page);
  assert.equal(s.player.py, 7, 'still falling for one more tick');
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.player.px, 8);
  assert.equal(s.player.py, 8);
  assert.equal(s.player.mode, 'idle', 'landed on top of the wall');

  // Walking off the wall top falls one row to the floor.
  await tap(page, 'right', 8);
  s = await getState(page);
  assert.equal(s.player.px, 9);
  assert.equal(s.player.py, 8);
  assert.equal(s.player.mode, 'fall');
  await step(page, 16);
  s = await getState(page);
  assert.equal(s.player.py, 8, 'still falling');
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.player.px, 9);
  assert.equal(s.player.py, 9);
  assert.equal(s.player.mode, 'idle');

  // A plain jump2 with no steering lands back where it started (68 ticks).
  await tap(page, 'jump2', 34);
  s = await getState(page);
  assert.equal(s.player.py, 7);
  await step(page, 34);
  s = await getState(page);
  assert.equal(s.player.px, 9);
  assert.equal(s.player.py, 9);
  assert.equal(s.player.mode, 'idle');

  // Jump 1 only rises one row (34 ticks round trip).
  await tap(page, 'jump1', 17);
  s = await getState(page);
  assert.equal(s.player.py, 8);
  assert.equal(s.player.mode, 'fall');
  await step(page, 17);
  s = await getState(page);
  assert.equal(s.player.py, 9);
  assert.equal(s.player.mode, 'idle');

  // The wall at (8,9) also blocks walking left from (9,9).
  await tap(page, 'left', 1);
  s = await getState(page);
  assert.equal(s.player.px, 9);
  assert.equal(s.player.facing, 'left');
  await walk(page, 'left', 3);
  s = await getState(page);
  assert.equal(s.player.px, 9, 'wall at (8,9) blocks walking left');
  assert.equal(s.player.mode, 'idle');

  // Left edge: walking left at column 1 does not move.
  await page.evaluate(() => window.TopDog.debug.warp(1, 9));
  await tap(page, 'left', 16);
  s = await getState(page);
  assert.equal(s.player.px, 1);
  assert.equal(s.player.py, 9);
  assert.equal(s.player.mode, 'idle');
});

test('exit transition, entry row, shields, wall top pickup and falling into screen 2', async (page) => {
  await startAndSettle(page, 0);
  await setRng(page, 'zero');
  // Clear screen 1 with the debug helper so the transition is tested alone.
  await page.evaluate(() => window.TopDog.debug.defeatEnemies());
  await page.evaluate(() => window.TopDog.debug.warp(20, 9));
  let s = await getState(page);
  assert.equal(s.player.mode, 'idle');
  assert.equal(s.phase, 'playing');

  await tap(page, 'right', 1);
  s = await getState(page);
  assert.equal(s.phase, 'transition');
  assert.equal(s.transition.phase, 'out');
  assert.equal(s.transition.nextScreen, 1);
  assert.equal(s.transition.entryRow, 9);
  assert.equal(await page.locator('#btn-menu').isDisabled(), true);
  assert.equal(await page.locator('#btn-pause').isDisabled(), true);
  assert.equal(await page.locator('#cab-mode').innerText(), 'LOADING SCREEN…');

  // Input during a transition is ignored.
  await tap(page, 'jump2', 1);
  await tap(page, 'fire1', 1);
  s = await getState(page);
  assert.equal(s.phase, 'transition');
  assert.equal(s.player.energy, 200);
  assert.deepEqual(s.player.ammo, [10, 2, 0]);

  await step(page, 12);
  s = await getState(page);
  assert.equal(s.phase, 'transition');
  assert.equal(s.transition.phase, 'in');
  assert.equal(s.screenIndex, 1);
  assert.equal(s.transition.entryRow, 9);
  assert.equal(await page.locator('#mission-screen').innerText(), 'Screen 2 / 4');
  assert.equal(await page.locator('#cab-mode').innerText(), 'ENTERING SCREEN…');

  await step(page, 13);
  s = await getState(page);
  assert.equal(s.phase, 'transition');
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.phase, 'playing');
  assert.equal(s.screenIndex, 1);
  assert.equal(s.campaignId, 'Feiteira');
  assert.equal(s.player.px, 1);
  assert.equal(s.player.py, 9);
  assert.equal(s.player.mode, 'idle');
  assert.equal(await page.locator('#btn-menu').isDisabled(), false);

  // Screen 2 has a wall at (10,9): walking right stops at column 9 and the
  // wall shields the player from the guard at (15,9).
  await walk(page, 'right', 8);
  s = await getState(page);
  assert.equal(s.player.px, 9);
  await tap(page, 'right', 16);
  s = await getState(page);
  assert.equal(s.player.px, 9, 'wall blocks walking');
  assert.equal(s.player.mode, 'idle');
  assert.equal(s.player.energy, 200, 'wall shields from the enemy behind it');

  // Jump 2 from (9,9), air-step right onto the wall top (10,7) and collect
  // the ammo pickup waiting there (+20 pistol ammo, tile 8).
  await tap(page, 'jump2', 34);
  s = await getState(page);
  assert.equal(s.player.px, 9);
  assert.equal(s.player.py, 7);
  assert.equal(s.player.mode, 'fall');
  await tap(page, 'right', 1);
  s = await getState(page);
  assert.equal(s.player.px, 10);
  assert.equal(s.player.py, 7);
  assert.equal(s.player.mode, 'idle');
  assert.deepEqual(s.player.ammo, [30, 2, 0], 'pickup +20 ammo 1 collected on landing');
  assert.equal(s.map[(7 - 1) * 20 + (10 - 1)], 0, 'pickup tile cleared');

  // Step off the wall top to the right: falls into the guard's chamber.
  await tap(page, 'right', 8);
  s = await getState(page);
  assert.equal(s.player.px, 11);
  assert.equal(s.player.mode, 'fall');
  await step(page, 17);
  s = await getState(page);
  assert.equal(s.player.py, 8);
  assert.equal(s.player.mode, 'fall');
  await step(page, 17);
  s = await getState(page);
  assert.equal(s.player.px, 11);
  assert.equal(s.player.py, 9);
  assert.equal(s.player.mode, 'idle');
  // First tick standing on row 9 lets the guard fire left, but the bullet
  // needs 4 cells * 16 ticks to arrive, so nothing has hit yet.
  assert.equal(s.player.energy, 200);
});

test('pickups: points, ammo, health and stat clamping on screen 3', async (page) => {
  await startAndSettle(page, 0);
  await page.evaluate(() => window.TopDog.debug.defeatEnemies());
  await page.evaluate(() => window.TopDog.debug.warp(20, 9));
  await goNextScreen(page, 1);
  await settle(page);
  await page.evaluate(() => window.TopDog.debug.defeatEnemies());
  await page.evaluate(() => window.TopDog.debug.warp(20, 7));
  let s = await getState(page);
  assert.equal(s.player.mode, 'idle');
  await goNextScreen(page, 2);

  s = await getState(page);
  assert.equal(s.player.px, 1);
  assert.equal(s.player.py, 7);
  assert.equal(s.player.mode, 'idle');
  assert.equal(s.map[(1 - 1) * 20 + (5 - 1)], 12, '+50 points pickup at (5,1)');
  assert.equal(s.map[(3 - 1) * 20 + (5 - 1)], 8, '+20 ammo 1 pickup at (5,3)');
  assert.equal(s.map[(8 - 1) * 20 + (19 - 1)], 14, '+5 health pickup at (19,8)');
  assert.equal(s.player.points, 0);
  assert.equal(await page.locator('#stat-points').innerText(), '0');

  // +50 points at (5,1).
  await page.evaluate(() => window.TopDog.debug.warp(5, 1));
  await step(page, 1); // debug.warp() skips the HUD sync that a real tick does
  s = await getState(page);
  assert.equal(s.player.points, 50);
  assert.equal(s.player.mode, 'idle');
  assert.equal(await page.locator('#stat-points').innerText(), '50');
  assert.equal(s.map[(1 - 1) * 20 + (5 - 1)], 0, 'points pickup tile cleared');

  // +20 ammo 1 at (5,3), clamped at the 200 stat cap.
  await page.evaluate(() => window.TopDog.debug.setStats({ ammo: [195, 2, 0] }));
  await page.evaluate(() => window.TopDog.debug.warp(5, 3));
  await step(page, 1);
  s = await getState(page);
  assert.deepEqual(s.player.ammo, [200, 2, 0], 'ammo clamped to 200');
  assert.equal(s.map[(3 - 1) * 20 + (5 - 1)], 0);
  assert.equal(await page.locator('#stat-ammo').innerText(), '200 / 2 / 0');

  // +5 health at (19,8).
  await page.evaluate(() => window.TopDog.debug.setStats({ energy: 100 }));
  await page.evaluate(() => window.TopDog.debug.warp(19, 8));
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.player.energy, 105);
  assert.equal(s.player.mode, 'idle');
  assert.equal(s.map[(8 - 1) * 20 + (19 - 1)], 0);
  assert.equal(await page.locator('#stat-energy').innerText(), '105 / 200');

  // Pickup tile is not collected twice.
  await page.evaluate(() => window.TopDog.debug.warp(19, 8));
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.player.energy, 105);
});

test('firing, ammo, RNG clamping, bullet timing and enemy kills', async (page) => {
  // --- A: pistol shot with rng() === 1, clamped to +4 (24 damage total) ---
  await page.evaluate(() => window.TopDog.debug.startCampaign(0));
  await step(page, 14);
  await setRng(page, 'one');
  await page.evaluate(() => window.TopDog.debug.warp(9, 9));
  await step(page, 1); // tick 1: guard fires at the player, 2 cells away
  let s = await getState(page);
  assert.equal(s.tick, 1);
  assert.equal(s.player.energy, 200);
  assert.deepEqual(s.enemies[0].bullet, { tx: 10, ty: 9, u: 1, dir: -1, type: 2 });

  await tap(page, 'fire1', 1); // tick 2: player fires pistol
  s = await getState(page);
  assert.equal(s.tick, 2);
  assert.deepEqual(s.player.ammo, [9, 2, 0]);
  assert.ok(s.playerBullet, 'player bullet spawned');
  assert.equal(s.playerBullet.type, 1);
  assert.deepEqual(
    { tx: s.playerBullet.tx, ty: s.playerBullet.ty, dir: s.playerBullet.dir, u: s.playerBullet.u },
    { tx: 10, ty: 9, dir: 1, u: 1 }
  );

  await step(page, 14); // ticks 3..16
  s = await getState(page);
  assert.equal(s.tick, 16);
  assert.equal(s.enemies[0].hp, 50, 'bullet has entered the guard cell but not resolved yet');
  assert.equal(s.player.energy, 200, 'enemy bullet has not arrived yet');
  await step(page, 1); // tick 17: guard bullet resolves on the player
  s = await getState(page);
  assert.equal(s.player.energy, 146, 'tier 2 bullet deals 50 + clamped(+4) = 54');
  assert.ok(s.enemies[0].hp === 50);
  await step(page, 1); // tick 18: player bullet resolves on the guard
  s = await getState(page);
  assert.equal(s.enemies[0].alive, true);
  assert.equal(s.enemies[0].hp, 26, 'rng() === 1 clamps to +4: 20 + 4 = 24 damage');
  assert.equal(s.playerBullet, null);

  // --- B: type 2 one-shots the 50 HP guard; its last bullet still lands ---
  await page.evaluate(() => window.TopDog.debug.startCampaign(0));
  await step(page, 14);
  await setRng(page, 'zero');
  await page.evaluate(() => window.TopDog.debug.warp(9, 9));
  await tap(page, 'fire2', 1); // tick 1
  s = await getState(page);
  assert.equal(s.tick, 1);
  assert.deepEqual(s.player.ammo, [10, 1, 0]);
  assert.equal(s.playerBullet.type, 2);
  assert.ok(s.playerBullet);
  assert.ok(s.enemies[0].bullet, 'guard fired in the same tick');
  await step(page, 15); // tick 16
  s = await getState(page);
  assert.equal(s.enemies[0].alive, true);
  assert.equal(s.enemies[0].hp, 50);
  assert.equal(s.player.energy, 200);
  await step(page, 1); // tick 17: player bullet kills the guard first
  s = await getState(page);
  assert.equal(s.enemies[0].alive, false);
  assert.equal(s.enemies[0].hp, 0);
  assert.equal(s.map[(9 - 1) * 20 + (11 - 1)], 0, 'enemy tile cleared on death');
  assert.equal(s.playerBullet, null);
  assert.equal(s.player.energy, 150, "the dead guard's bullet already in flight still hits");
  assert.equal(await page.locator('#stat-enemies').innerText(), '0');

  // --- C: firing with an empty weapon is a no-op ---
  await tap(page, 'fire3', 1);
  s = await getState(page);
  assert.deepEqual(s.player.ammo, [10, 1, 0]);
  assert.equal(s.playerBullet, null);
  // Bullets do not fire while one is already in flight.
  await tap(page, 'fire2', 1); // tick 18 -> shot fired, ammo 10/0/0
  s = await getState(page);
  assert.deepEqual(s.player.ammo, [10, 0, 0]);
  assert.ok(s.playerBullet);
  const pbBefore = s.playerBullet;
  await tap(page, 'fire1', 1); // second request while bullet is active
  s = await getState(page);
  assert.deepEqual(s.player.ammo, [10, 0, 0], 'no ammo spent while a bullet is in flight');
  assert.equal(s.playerBullet.type, 2);
  assert.ok(pbBefore);
});

test('enemies only fire when the player shares their row; walls block bullets', async (page) => {
  // Fresh campaign: warp to the wall top at (8,8), one row above the guard.
  await page.evaluate(() => window.TopDog.debug.startCampaign(0));
  await step(page, 14);
  await setRng(page, 'zero');
  await page.evaluate(() => window.TopDog.debug.warp(8, 8));
  let s = await getState(page);
  assert.equal(s.player.mode, 'idle');
  assert.equal(s.player.py, 8);
  let everFired = false;
  for (let i = 0; i < 200; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.enemies[0].bullet) everFired = true;
  }
  assert.equal(everFired, false, 'guard does not fire while the player is on row 8');
  assert.equal(s.player.energy, 200);
  assert.equal(s.player.py, 8);

  // On the guard's row but behind the wall at (8,9), bullets are absorbed.
  await startAndSettle(page, 0);
  await setRng(page, 'zero');
  let active = 0;
  let inactive = 0;
  for (let i = 0; i < 200; i++) {
    await step(page, 1);
    s = await getState(page);
    if (s.enemies[0].bullet) active += 1;
    else inactive += 1;
  }
  assert.ok(active > 150, 'guard keeps firing down its row (active ticks=' + active + ')');
  assert.ok(inactive > 0, 'its bullets are absorbed by the wall');
  assert.equal(s.player.energy, 200, 'player behind the wall takes no damage');
  assert.equal(s.player.px, 1);
  assert.equal(s.player.py, 9);
});

test('enemy bullet cadence, lose overlay, frozen result and Try again', async (page) => {
  await page.evaluate(() => window.TopDog.debug.startCampaign(0));
  await step(page, 14); // playing, tick 0
  await setRng(page, 'zero');
  await page.evaluate(() => window.TopDog.debug.warp(9, 9));
  await step(page, 1); // tick 1: guard fires left at the player 2 cells away
  let s = await getState(page);
  assert.equal(s.tick, 1);
  assert.equal(s.player.energy, 200);
  assert.deepEqual(s.enemies[0].bullet, { tx: 10, ty: 9, u: 1, dir: -1, type: 2 });

  await step(page, 15); // ticks 2..16
  s = await getState(page);
  assert.equal(s.tick, 16);
  assert.equal(s.player.energy, 200, 'not hit before tick 17');
  await step(page, 1); // tick 17: first hit
  s = await getState(page);
  assert.equal(s.tick, 17);
  assert.equal(s.player.energy, 150);
  assert.equal(await page.locator('#stat-energy').innerText(), '150 / 200');
  await step(page, 17); // tick 34
  s = await getState(page);
  assert.equal(s.player.energy, 100, 'guard reloads and hits again 17 ticks later');
  await step(page, 17); // tick 51
  s = await getState(page);
  assert.equal(s.player.energy, 50);

  // Drop energy low and let the next bullet end the run.
  await page.evaluate(() => window.TopDog.debug.setStats({ energy: 20 }));
  await step(page, 17); // tick 68
  s = await getState(page);
  assert.equal(s.phase, 'result');
  assert.equal(s.result.kind, 'lose');
  assert.equal(s.result.campaignIndex, 0);
  assert.equal(s.result.screenIndex, 0);
  assert.ok(s.result.energy < 1);
  assert.equal(s.player.energy, -30);
  assert.equal(await page.locator('#stat-energy').innerText(), '0 / 200');
  assert.equal(await page.locator('#overlay').isVisible(), true);
  const overlayText = await page.locator('#overlay').innerText();
  assert.match(overlayText, /Energy depleted/i);
  assert.match(overlayText, /PALHAÇÃO, PERDES-TE/);
  assert.match(overlayText, /Feiteira/);
  assert.match(overlayText, /Screen 1/);
  assert.equal(await page.locator('#cab-mode').innerText(), 'GAME OVER');
  assert.equal(await page.locator('#btn-pause').isDisabled(), true);
  assert.equal(await page.locator('#btn-menu').isDisabled(), false);

  // The result freezes the simulation.
  const frozenTick = s.tick;
  await step(page, 30);
  s = await getState(page);
  assert.equal(s.tick, frozenTick);

  // "Try again" restarts the same campaign from a clean state.
  const primary = page.locator('#overlay [data-act="replay"]');
  assert.equal(await primary.innerText(), 'Try again');
  await primary.click();
  s = await getState(page);
  assert.equal(s.phase, 'transition');
  assert.equal(s.campaignIndex, 0);
  assert.equal(s.screenIndex, 0);
  assert.equal(s.player.energy, 200);
  assert.deepEqual(s.player.ammo, [10, 2, 0]);
  assert.equal(s.player.points, 0);
  assert.equal(s.result, null);
  assert.equal(await page.locator('#overlay').isVisible(), false);
});

test('win flow: clear every screen, final boss, Next campaign and Play again', async (page) => {
  await startAndSettle(page, 0);

  const clearAndLeave = async (exitRow, nextScreen) => {
    await page.evaluate(() => window.TopDog.debug.defeatEnemies());
    let s = await getState(page);
    assert.equal(s.phase, 'playing', 'not the final screen yet');
    assert.equal(s.enemies.every((e) => !e.alive), true);
    assert.equal(await page.locator('#stat-enemies').innerText(), '0');
    await page.evaluate((row) => window.TopDog.debug.warp(20, row), exitRow);
    s = await getState(page);
    assert.equal(s.player.px, 20);
    assert.equal(s.player.mode, 'idle');
    await goNextScreen(page, nextScreen);
    s = await settle(page);
    assert.equal(s.phase, 'playing');
    assert.equal(s.screenIndex, nextScreen);
    return s;
  };

  await clearAndLeave(9, 1);
  await clearAndLeave(7, 2);

  // Screen 3 clears and leaves at row 9.
  await page.evaluate(() => window.TopDog.debug.defeatEnemies());
  await page.evaluate(() => window.TopDog.debug.warp(20, 9));
  let s = await goNextScreen(page, 3);
  s = await settle(page);
  assert.equal(s.screenIndex, 3);
  assert.equal(s.phase, 'playing');

  // Screen 4 is the final screen: the exit column no longer transitions.
  await page.evaluate(() => window.TopDog.debug.warp(20, 9));
  await tap(page, 'right', 1);
  s = await getState(page);
  assert.equal(s.phase, 'playing', 'no exit on the final screen');
  assert.equal(s.player.px, 20);

  // The boss is still alive; clearing the last enemy triggers the win.
  const alive = s.enemies.filter((e) => e.alive);
  assert.ok(alive.length > 0);
  assert.equal(alive.some((e) => e.boss), true, 'final screen has a boss');
  await page.evaluate(() => window.TopDog.debug.defeatEnemies());
  s = await getState(page);
  assert.equal(s.phase, 'result');
  assert.equal(s.result.kind, 'win');
  assert.equal(s.result.campaignIndex, 0);
  assert.equal(s.result.screenIndex, 3);
  assert.equal(s.result.energy, 200);
  assert.equal(await page.locator('#overlay').isVisible(), true);
  const text = await page.locator('#overlay').innerText();
  assert.match(text, /Campaign complete/i);
  assert.match(text, /Parabéns, passaste!/i);
  assert.match(text, /Feiteira/);
  assert.match(text, /Screen 4 \/ 4/);
  assert.equal(await page.locator('#cab-mode').innerText(), 'VICTORY');
  assert.equal(await page.locator('#overlay [data-act="next"]').isVisible(), true);
  assert.equal(await page.locator('#overlay [data-act="replay"]').innerText(), 'Play again');

  // "Play again" restarts the same campaign.
  await page.locator('#overlay [data-act="replay"]').click();
  s = await getState(page);
  assert.equal(s.phase, 'transition');
  assert.equal(s.campaignIndex, 0);
  assert.equal(s.screenIndex, 0);
  assert.equal(s.player.energy, 200);

  // Complete Feiteira again using the debug helpers, then use "Next campaign".
  await page.evaluate(() => {
    const d = window.TopDog.debug;
    const S = () => window.TopDog.getState();
    const stepToIdle = () => {
      for (let i = 0; i < 600; i++) {
        const s = S();
        if (s.phase === 'playing' && s.player.mode === 'idle') return;
        d.step(1);
      }
      throw new Error('no idle');
    };
    // Finish the intro fade.
    for (let i = 0; i < 20 && S().phase === 'transition'; i++) d.step(1);
    stepToIdle();
    const rows = [9, 7, 9];
    for (let scr = 0; scr < 4; scr++) {
      const s = S();
      if (s.phase !== 'playing') break;
      if (s.screenIndex !== scr) throw new Error('unexpected screen ' + s.screenIndex);
      d.defeatEnemies();
      if (scr === 3) break;
      d.warp(20, rows[scr]);
      d.tap('right', 1);
      d.step(28);
      stepToIdle();
    }
  });
  s = await getState(page);
  assert.equal(s.phase, 'result');
  assert.equal(s.result.kind, 'win');
  await page.locator('#overlay [data-act="next"]').click();
  s = await getState(page);
  assert.equal(s.phase, 'transition');
  assert.equal(s.campaignIndex, 1);
  assert.equal(s.campaignId, 'SILVIA');
  assert.equal(await page.locator('#mission-title').innerText(), 'SILVIA');
});

test('pause, resume, restart, abandon and back to menu', async (page) => {
  const { settled } = await startAndSettle(page, 0);
  const tickAtStart = settled.tick;

  // Escape pauses the running game.
  await page.keyboard.press('Escape');
  let s = await getState(page);
  assert.equal(s.phase, 'paused');
  assert.equal(s.tick, tickAtStart);
  assert.equal(await page.locator('#overlay').isVisible(), true);
  assert.match(await page.locator('#overlay').innerText(), /Paused/i);
  assert.equal(await page.locator('#cab-mode').innerText(), 'PAUSED');
  assert.equal(await page.locator('#btn-pause').innerText(), 'Resume (Esc)');
  assert.equal(await page.locator('#btn-pause').isDisabled(), false);
  assert.equal(await page.locator('#btn-menu').isDisabled(), false);
  await step(page, 30);
  s = await getState(page);
  assert.equal(s.tick, tickAtStart, 'paused clock is frozen');
  assert.equal(s.player.energy, 200);

  // Resume with Escape.
  await page.keyboard.press('Escape');
  s = await getState(page);
  assert.equal(s.phase, 'playing');
  assert.equal(await page.locator('#overlay').isVisible(), false);
  await step(page, 10);
  s = await getState(page);
  assert.equal(s.tick, tickAtStart + 10);
  assert.equal(await page.locator('#btn-pause').innerText(), 'Pause (Esc)');

  // Pause using the sidebar button, then restart the campaign.
  await page.locator('#btn-pause').click();
  s = await getState(page);
  assert.equal(s.phase, 'paused');
  assert.equal(await page.locator('#overlay [data-act="resume"]').isVisible(), true);
  await page.locator('#overlay [data-act="restart"]').click();
  s = await getState(page);
  assert.equal(s.phase, 'transition');
  assert.equal(s.campaignIndex, 0);
  assert.equal(s.screenIndex, 0);
  assert.equal(s.tick, 0);
  assert.equal(await page.locator('#overlay').isVisible(), false);

  // Fade in, then abandon from the pause overlay.
  await step(page, 14);
  await page.keyboard.press('Escape');
  s = await getState(page);
  assert.equal(s.phase, 'paused');
  await page.locator('#overlay [data-act="quit"]').click();
  s = await getState(page);
  assert.equal(s.phase, 'result');
  assert.equal(s.result.kind, 'quit');
  assert.equal(await page.locator('#cab-mode').innerText(), 'ABANDONED');
  const text = await page.locator('#overlay').innerText();
  assert.match(text, /Campaign abandoned/i);
  assert.match(text, /Cobarde, Desististe/i);
  assert.equal(await page.locator('#overlay [data-act="replay"]').innerText(), 'Try again');

  // "Choose campaign" returns to the menu with the preview on this campaign.
  // Park the pointer away from the cards and activate the button by keyboard so
  // hover cannot move the preview to whichever card opens under the pointer.
  await page.mouse.move(0, 0);
  await page.locator('#overlay [data-act="menu"]').focus();
  await page.keyboard.press('Enter');
  s = await getState(page);
  assert.equal(s.phase, 'menu');
  assert.equal(await page.locator('#overlay').isVisible(), true);
  assert.equal(await page.locator('#overlay .menu-card').count(), 1);
  assert.equal(await page.locator('#overlay [data-campaign="0"]').getAttribute('aria-current'), 'true');
  assert.equal(await page.locator('#cab-mode').innerText(), 'ATTRACT MODE');
  assert.equal(await page.locator('#btn-pause').isDisabled(), true);

  // Start another campaign, pause, and go back to the menu from the pause overlay.
  await page.locator('[data-campaign="1"]').click();
  await step(page, 14);
  await page.keyboard.press('Escape');
  await page.mouse.move(0, 0);
  await page.locator('#overlay [data-act="menu"]').focus();
  await page.keyboard.press('Enter');
  s = await getState(page);
  assert.equal(s.phase, 'menu');
  assert.equal(s.previewIndex, 1);
  assert.equal(await page.locator('#overlay [data-campaign="1"]').getAttribute('aria-current'), 'true');
});

test('palette toggle switches between VGA BIOS and Paint and re-renders', async (page) => {
  const btn = page.locator('#btn-palette');
  assert.equal(await btn.innerText(), 'Palette: VGA BIOS');
  assert.equal(await btn.getAttribute('title'), 'Authentic VGA BIOS palette (click for the alternate Paint palette)');
  const bios = await canvasStats(page);

  await btn.click();
  await step(page, 1); // force a render even while the clock is frozen
  let s = await getState(page);
  assert.equal(s.palette, 'paint');
  assert.equal(await btn.innerText(), 'Palette: Paint 6×6×6');
  const paint = await canvasStats(page);
  assert.notEqual(paint.dataUrl, bios.dataUrl, 'palette change must redraw the canvas');
  assert.ok(paint.opaque > 5000);
  assert.ok(paint.colors > 8);

  // Palette also applies to live gameplay.
  await page.locator('[data-campaign="0"]').click();
  await step(page, 14);
  s = await getState(page);
  assert.equal(s.palette, 'paint');
  await step(page, 1);
  const playPaint = await canvasStats(page);
  await btn.click();
  await step(page, 1);
  s = await getState(page);
  assert.equal(s.palette, 'bios');
  const playBios = await canvasStats(page);
  assert.notEqual(playBios.dataUrl, playPaint.dataUrl);
  assert.equal(await btn.innerText(), 'Palette: VGA BIOS');
});

test('sound toggle updates label and aria state without errors', async (page, errors) => {
  const btn = page.locator('#btn-sound');
  assert.equal(await btn.innerText(), 'Sound: On');
  assert.equal(await btn.getAttribute('aria-pressed'), 'true');
  await btn.click();
  assert.equal(await btn.innerText(), 'Sound: Off');
  assert.equal(await btn.getAttribute('aria-pressed'), 'false');
  // Play a little while muted; no audio errors should surface.
  await page.locator('[data-campaign="0"]').click();
  await step(page, 14);
  await step(page, 150);
  await tap(page, 'fire1', 1);
  await step(page, 20);
  await btn.click();
  assert.equal(await btn.innerText(), 'Sound: On');
  assert.equal(await btn.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(errors, []);
});

test('mobile 390x844: layout fits and touch controls drive the game', async (page) => {
  const menuLayout = await page.evaluate(() => {
    const doc = document.documentElement;
    const touch = document.getElementById('touch-controls');
    const overlay = document.getElementById('overlay');
    const cs = getComputedStyle(touch);
    const or = overlay.getBoundingClientRect();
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

  // Tap campaign 1 and let the intro drop settle.
  await page.locator('[data-campaign="0"]').scrollIntoViewIfNeeded();
  await page.locator('[data-campaign="0"]').tap();
  await step(page, 14);
  let s = await settle(page);
  assert.equal(s.phase, 'playing');
  assert.equal(s.player.px, 1);
  assert.equal(s.player.py, 9);
  assert.equal(s.player.mode, 'idle');
  assert.equal(s.player.energy, 200);

  // The touch bar fades in over 150ms of wall-clock CSS transition time.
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
      canvas: { top: cr.top, bottom: cr.bottom, left: cr.left, right: cr.right },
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
  assert.ok(playing.canvas.top >= 0, 'canvas visible at top');
  assert.ok(playing.buttons.every((b) => b.left >= 0 && b.right <= playing.innerWidth + 0.5), 'touch buttons fit horizontally');
  assert.ok(playing.buttons.every((b) => b.top >= 0 && b.bottom <= playing.innerHeight + 0.5), 'touch buttons fit vertically');
  assert.ok(playing.buttons.every((b) => b.w >= 36 && b.h >= 36), 'touch targets at least 36px');
  assert.equal(playing.rows, 1, 'all seven touch buttons fit on one row');

  // Tap the right button once: one queued move advances one cell.
  const rightBtn = page.locator('#touch-controls [data-action="right"]');
  await rightBtn.tap();
  await step(page, 8);
  s = await getState(page);
  assert.equal(s.player.px, 2, 'touch right walks one cell');
  assert.equal(s.player.py, 9);

  // Hold right with pointer events: repeated walking while held.
  await rightBtn.dispatchEvent('pointerdown', { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true });
  await step(page, 24);
  await rightBtn.dispatchEvent('pointerup', { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true });
  s = await getState(page);
  assert.ok(s.player.px >= 4, 'holding touch right keeps walking (px=' + s.player.px + ')');
  const heldPx = s.player.px;
  await step(page, 16);
  s = await getState(page);
  assert.ok(s.player.px >= heldPx, 'player stops or remains after release');

  // Tap JUMP 2: rises to row 7 and lands back.
  const jump2 = page.locator('#touch-controls [data-action="jump2"]');
  await jump2.tap();
  await step(page, 34);
  s = await getState(page);
  assert.equal(s.player.py, 7);
  assert.equal(s.player.mode, 'fall');
  await step(page, 34);
  s = await getState(page);
  assert.equal(s.player.py, 9);
  assert.equal(s.player.mode, 'idle');

  // Tap pistol fire: ammo drops and a bullet is in flight.
  const fire1 = page.locator('#touch-controls [data-action="fire1"]');
  await fire1.tap();
  await step(page, 1);
  s = await getState(page);
  assert.deepEqual(s.player.ammo, [9, 2, 0]);
  assert.ok(s.playerBullet, 'touch fire spawns a bullet');
}, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

async function main() {
  const chromePath = findChrome();
  browser.instance = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });

  let passed = 0;
  const failures = [];
  for (const t of tests) {
    const started = Date.now();
    try {
      await withPage(t.fn, t.options);
      passed += 1;
      console.log('PASS  ' + t.name + '  (' + (Date.now() - started) + 'ms)');
    } catch (err) {
      failures.push({ name: t.name, err });
      console.log('FAIL  ' + t.name);
      console.log('      ' + (err && err.stack ? err.stack.split('\n').slice(0, 7).join('\n      ') : String(err)));
    }
  }

  await browser.instance.close();
  console.log('\n' + passed + ' passed, ' + failures.length + ' failed, ' + tests.length + ' total');
  if (failures.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
