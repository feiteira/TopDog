#!/usr/bin/env node
'use strict';

/*
 * Regenerates the TopDog 2 evidence screenshots in screenshots/topdog2/ from
 * topdog2.html. The classic index.html captures in screenshots/ are untouched.
 *
 *   npm run screenshots2
 *   CHROME_PATH=/path/to/chrome npm run screenshots2
 *
 * Uses playwright-core with the system Chrome and the deterministic debug API
 * (freeze/step/tap/warpPx/startPage/defeatEnemies) so captures are repeatable.
 */

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots', 'topdog2');
const PAGE_URL = 'file://' + path.join(ROOT, 'topdog2.html');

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
  throw new Error('No Chrome/Chromium binary found. Set CHROME_PATH.');
}

async function prepare(page, errors, prefix) {
  page.on('pageerror', (e) => errors.push(prefix + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(prefix + m.text());
  });
  await page.goto(PAGE_URL);
  await page.waitForFunction(
    () => !!(window.TopDog && window.TopDog.getState().backgroundReady)
  );
  await page.evaluate(() => {
    TopDog.debug.freeze(true);
    TopDog.debug.setRng(() => 0);
  });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });

  const errs = [];
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  await prepare(page, errs, 'desktop: ');

  const step = (n) => page.evaluate((k) => TopDog.debug.step(k), n);
  const shot = async (name) => {
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, name) });
    console.log('shot topdog2/' + name);
  };

  // 1. Menu with the SILVIA2 campaign preview.
  await page.locator('[data-campaign="2"]').hover();
  await step(1);
  await shot('01-menu-desktop.png');

  // 2. Alternate Paint palette on the menu.
  await page.locator('#btn-palette').click();
  await step(1);
  await shot('09-menu-paint-palette.png');
  await page.locator('#btn-palette').click();
  await step(1);

  // 3. Feiteira gameplay: jump 2 over the first crate while firing shotgun.
  await page.evaluate(() => {
    const d = TopDog.debug;
    d.startPage(0, 0);
    d.setStats({ energy: 200, ammo: [10, 2, 0], points: 0 });
    d.warpPx(190, 288, { mode: 'ground', facing: 'right', vx: 4 });
    d.press('right');
    d.tap('jump2', 0);
    for (let i = 0; i < 14; i++) d.step(1);
    d.tap('fire2', 1);
    d.step(3);
    d.release('right');
  });
  await shot('02-feiteira-action.png');

  // 4. Instant page warp: first frame of page 2 with the cyan edge flash.
  await page.evaluate(() => {
    const d = TopDog.debug;
    d.startPage(0, 0);
    d.defeatEnemies();
    d.setStats({ energy: 200, ammo: [10, 2, 0] });
    d.warpPx(629, 288, { mode: 'ground', vx: 4, facing: 'right' });
    d.step(1);
  });
  await shot('03-page-warp.png');

  // 5. Pause overlay.
  await page.keyboard.press('Escape');
  await shot('04-pause-desktop.png');
  await page.keyboard.press('Escape');

  // 6. Victory overlay on Feiteira page 4.
  await page.evaluate(() => {
    const d = TopDog.debug;
    d.startPage(0, 3);
    d.setStats({ points: 350 });
    d.defeatEnemies();
  });
  await shot('05-victory-desktop.png');

  // 7. Lose overlay.
  await page.evaluate(() => {
    const d = TopDog.debug;
    d.startPage(0, 0);
    d.setStats({ energy: 0, points: 120 });
    d.step(1);
  });
  await shot('06-lose-desktop.png');

  // 8. SILVIA4 page 1 (hard mode) under the BIOS palette.
  await page.evaluate(() => {
    const d = TopDog.debug;
    d.startPage(4, 0);
    d.setStats({ energy: 180, points: 40, ammo: [23, 3, 1] });
    d.step(1);
    d.tap('jump2', 0);
    d.press('right');
    for (let i = 0; i < 10; i++) d.step(1);
    d.tap('fire2', 1);
    d.step(3);
    d.release('right');
  });
  await shot('10-silvia4-action.png');

  // 9. Mobile 390x844 (touch): menu and live gameplay with touch controls.
  const mctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const mp = await mctx.newPage();
  await prepare(mp, errs, 'mobile: ');
  await mp.waitForTimeout(250);
  await mp.screenshot({ path: path.join(OUT, '07-mobile-menu.png') });
  console.log('shot topdog2/07-mobile-menu.png');

  await mp.locator('[data-campaign="1"]').scrollIntoViewIfNeeded();
  await mp.locator('[data-campaign="1"]').tap();
  await mp.evaluate(() => {
    const d = TopDog.debug;
    d.startPage(1, 0);
    d.setStats({ energy: 200, ammo: [10, 2, 0] });
    d.warpPx(500, 288, { mode: 'ground', facing: 'left' });
    d.tap('jump2', 0);
    d.press('left');
    for (let i = 0; i < 10; i++) d.step(1);
    d.tap('fire2', 1);
    d.step(3);
    d.release('left');
  });
  await mp.waitForTimeout(350);
  await mp.screenshot({ path: path.join(OUT, '08-mobile-gameplay.png') });
  console.log('shot topdog2/08-mobile-gameplay.png');

  await browser.close();
  if (errs.length) {
    console.error('Browser errors:', errs);
    process.exitCode = 1;
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
