// Capture real gameplay key art for the menu/title/loading backdrops.
// Replaces the procedurally generated 640x360 screenshots under
// asset-bundles/core/menu/screenshots/ with actual gameplay captures taken in
// headless Chromium against a running dev server.
//
// Usage: node scripts/capture-menu-art.mjs [gameId ...]
//   BASE_URL=http://localhost:5180 node scripts/capture-menu-art.mjs
// Requires the web dev server to be running (default port 5180; falls back to
// 5181). Logos are left untouched (generated wordmarks).
import { createRequire } from 'node:module';
import sharp from 'sharp';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const OUT_DIR = 'asset-bundles/core/menu/screenshots';

/**
 * Per-game choreography: how to reach a good-looking gameplay moment.
 * artId = output filename (matches registry artId). keys are pressed in order;
 * holdMs uses keyboard down/up around a wait. settleMs waits before capture.
 */
const CAPTURES = [
  { game: 'vertical-shooter', artId: 'native-shoot-em-up', steps: [{ press: 'Enter' }, { wait: 2500 }, { hold: 'Enter', ms: 700 }, { wait: 900 }] },
  { game: 'hosanario-2', artId: 'hosanario', steps: [{ press: 'Enter' }, { wait: 2500 }, { hold: 'ArrowRight', ms: 1400 }, { press: 'ArrowUp' }, { wait: 350 }] },
  { game: 'micro-racer', artId: 'micro-racer', steps: [{ press: 'Enter' }, { wait: 900 }, { hold: 'ArrowUp', ms: 2600 }] },
  { game: 'police-chase', artId: 'police-chase', steps: [{ press: 'Enter' }, { wait: 1200 }, { press: 'ArrowUp' }, { hold: 'ArrowLeft', ms: 470 }, { wait: 4200 }, { hold: 'Enter', ms: 600 }, { wait: 150 }] },
  { game: 'pool', artId: 'pool', steps: [{ press: 'Enter' }, { wait: 1500 }] },
  { game: 'hosanna-blaster', artId: 'hosanna-blaster', steps: [{ press: 'Enter' }, { wait: 1200 }, { hold: 'ArrowRight', ms: 700 }, { wait: 400 }] },
  { game: 'hosantris-2', artId: 'hosantris', steps: [{ press: 'Enter' }, { wait: 2500 }] },
  { game: 'mini-golf-2', artId: 'mini-golf', steps: [{ press: 'Enter' }, { wait: 1600 }] },
  { game: 'rampage-city', artId: 'rampage-city', steps: [{ press: 'Enter' }, { wait: 1400 }, { hold: 'ArrowRight', ms: 900 }] },
  { game: 'hosanna-run', artId: 'outrun', steps: [{ press: 'Enter' }, { wait: 800 }, { hold: 'ArrowUp', ms: 1600 }, { hold: 'ArrowLeft', ms: 260 }, { hold: 'ArrowUp', ms: 900 }] },
  { game: 'swing-tennis', artId: 'swing-tennis', steps: [{ press: 'Enter' }, { wait: 900 }, { press: 'Enter' }, { wait: 1500 }] },
];

async function detectBaseUrl() {
  if (process.env.BASE_URL) return process.env.BASE_URL;
  for (const url of ['http://localhost:5180', 'http://localhost:5181']) {
    try {
      const response = await fetch(url + '/asset-bundles/core/asset-bundle.json');
      if (response.ok) return url;
    } catch { /* try next */ }
  }
  throw new Error('No dev server found on 5180/5181; start one or set BASE_URL');
}

async function runSteps(page, steps) {
  for (const step of steps) {
    if (step.press) {
      await page.keyboard.press(step.press);
    } else if (step.hold) {
      await page.keyboard.down(step.hold);
      await page.waitForTimeout(step.ms ?? 500);
      await page.keyboard.up(step.hold);
    } else if (step.wait) {
      await page.waitForTimeout(step.wait);
    }
  }
}

const only = process.argv.slice(2);
const targets = only.length ? CAPTURES.filter((c) => only.includes(c.game) || only.includes(c.artId)) : CAPTURES;
if (!targets.length) {
  console.error('No matching games. Known ids:', CAPTURES.map((c) => c.game).join(', '));
  process.exit(1);
}

const baseUrl = await detectBaseUrl();
console.log('capturing from', baseUrl);
const browser = await chromium.launch();
try {
  for (const capture of targets) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    await page.goto(`${baseUrl}/?game=${capture.game}`, { waitUntil: 'domcontentloaded' });
    // Wait for the game canvas, then for bundle load to settle.
    await page.waitForSelector('canvas', { timeout: 30000 });
    await page.waitForTimeout(4000);
    await runSteps(page, capture.steps);
    const canvas = page.locator('canvas').first();
    const png = await canvas.screenshot({ type: 'png' });
    await sharp(png).resize(640, 360, { fit: 'cover' }).png().toFile(`${OUT_DIR}/${capture.artId}.png`);
    console.log(`${capture.artId}.png captured`);
    await context.close();
  }
} finally {
  await browser.close();
}
console.log('done');
