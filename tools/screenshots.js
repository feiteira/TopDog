#!/usr/bin/env node
'use strict';

/*
 * Regenerates the evidence screenshots in screenshots/ from index.html.
 *
 *   npm install
 *   npm run screenshots
 *   CHROME_PATH=/path/to/chrome npm run screenshots
 *
 * Uses playwright-core with the system Chrome (no bundled browser download).
 * The deterministic debug API (freeze/step/tap/warp/defeatEnemies) drives the
 * game instead of real time, so the captures are reproducible.
 */

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots');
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
  throw new Error('No Chrome/Chromium binary found. Set CHROME_PATH.');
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
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text());
  });
  await page.goto(PAGE_URL);
  await page.waitForFunction(() => !!window.TopDog);
  await page.evaluate(() => {
    TopDog.debug.freeze(true);
    TopDog.debug.setRng(() => 0);
  });

  const step = (n) => page.evaluate((k) => TopDog.debug.step(k), n);
  const settle = () =>
    page.evaluate(() => {
      const d = TopDog.debug;
      for (let i = 0; i < 600; i++) {
        const s = TopDog.getState();
        if (s.phase === 'playing' && s.player.mode === 'idle') return;
        d.step(1);
      }
    });
  const shot = async (name) => {
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, name) });
    console.log('shot', name);
  };

  // 1. Menu with SILVIA2 preview.
  await page.locator('[data-campaign="2"]').hover();
  await step(1);
  await shot('01-menu-desktop.png');

  // 2. Alternate "paint" palette on the menu.
  await page.locator('#btn-palette').click();
  await step(1);
  await shot('09-menu-paint-palette.png');
  await page.locator('#btn-palette').click();
  await step(1);

  // 3. Feiteira action: jumping shot with the shotgun.
  await page.locator('[data-campaign="0"]').click();
  await step(14);
  await settle();
  await page.evaluate(() => {
    const d = TopDog.debug;
    for (let i = 0; i < 6; i++) d.tap('right', 8);
    d.tap('jump2', 34);
    d.tap('fire2', 1);
    d.step(7);
  });
  await shot('02-feiteira-action.png');

  // 4. Pause overlay.
  await page.keyboard.press('Escape');
  await shot('04-pause-desktop.png');
  await page.keyboard.press('Escape');

  // 5. SILVIA2 screen 3 (densest early enemy layout).
  await page.evaluate(() => {
    const d = TopDog.debug;
    const S = () => TopDog.getState();
    const settleNow = () => {
      for (let i = 0; i < 600; i++) {
        const s = S();
        if (s.phase === 'playing' && s.player.mode === 'idle') return;
        d.step(1);
      }
    };
    d.startCampaign(2);
    d.step(14);
    settleNow();
    d.defeatEnemies();
    d.warp(20, 9);
    d.tap('right', 1);
    d.step(28);
    d.defeatEnemies();
    d.warp(20, 9);
    d.tap('right', 1);
    d.step(28);
    settleNow();
  });
  await step(2);
  await shot('03-silvia2-screen3.png');

  // 6. Lose overlay.
  await page.evaluate(() => {
    const d = TopDog.debug;
    const S = () => TopDog.getState();
    d.startCampaign(0);
    d.step(14);
    d.setRng(() => 0);
    d.warp(9, 9);
    for (let i = 0; i < 200 && S().phase === 'playing'; i++) d.step(1);
  });
  await shot('06-lose-desktop.png');

  // 7. Victory overlay (Feiteira cleared with the debug helpers).
  await page.evaluate(() => {
    const d = TopDog.debug;
    const S = () => TopDog.getState();
    const settleNow = () => {
      for (let i = 0; i < 600; i++) {
        const s = S();
        if (s.phase === 'playing' && s.player.mode === 'idle') return;
        d.step(1);
      }
    };
    d.startCampaign(0);
    d.step(14);
    settleNow();
    const rows = [9, 7, 9];
    for (let scr = 0; scr < 4; scr++) {
      if (S().phase !== 'playing') break;
      d.defeatEnemies();
      if (scr === 3) break;
      d.warp(20, rows[scr]);
      d.tap('right', 1);
      d.step(28);
      settleNow();
    }
  });
  await shot('05-victory-desktop.png');

  // 8. Mobile (390x844, touch): menu and gameplay.
  const mctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const mp = await mctx.newPage();
  mp.on('pageerror', (e) => errs.push('mobile: ' + e.message));
  await mp.goto(PAGE_URL);
  await mp.waitForFunction(() => !!window.TopDog);
  await mp.evaluate(() => {
    TopDog.debug.freeze(true);
    TopDog.debug.setRng(() => 0);
  });
  await mp.waitForTimeout(250);
  await mp.screenshot({ path: path.join(OUT, '07-mobile-menu.png') });
  console.log('shot 07-mobile-menu.png');

  await mp.locator('[data-campaign="1"]').scrollIntoViewIfNeeded();
  await mp.locator('[data-campaign="1"]').tap();
  await mp.evaluate(() => {
    const d = TopDog.debug;
    const S = () => TopDog.getState();
    d.step(14);
    for (let i = 0; i < 600; i++) {
      const s = S();
      if (s.phase === 'playing' && s.player.mode === 'idle') break;
      d.step(1);
    }
    for (let i = 0; i < 6; i++) d.tap('right', 8);
    d.tap('jump2', 34);
    d.tap('fire2', 1);
    d.step(6);
  });
  await mp.waitForTimeout(350);
  await mp.screenshot({ path: path.join(OUT, '08-mobile-gameplay.png') });
  console.log('shot 08-mobile-gameplay.png');

  await browser.close();
  if (errs.length) {
    console.error('Browser errors:', errs);
    process.exitCode = 1;
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
