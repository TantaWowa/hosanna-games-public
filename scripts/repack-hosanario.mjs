// Repack Pixel Adventure (CC0) source frames into the Hosanario engine atlases.
// Source: art-src/extracted/pixel-adventure-{1,2}. Target grids are defined by
// src/hosanna-game-examples/hosanario/HosanarioLevelScene.ts (app-owned).
// Run: node scripts/repack-hosanario.mjs
import sharp from 'sharp';

const PA1 = 'art-src/extracted/pixel-adventure-1/Free';
const PA2 = 'art-src/extracted/pixel-adventure-2/Enemies';
const OUT = 'asset-bundles/hosanario/images';
const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };

// upscale a 32x32 (or NxN) source frame by nearest-neighbour for crisp pixels
async function frame(src, left, top, size, scale) {
  return sharp(src)
    .extract({ left, top, width: size, height: size })
    .resize(size * scale, size * scale, { kernel: 'nearest' })
    .png()
    .toBuffer();
}

// place a sprite buffer into a WxH transparent cell, bottom-aligned & centred
async function cell(buf, cellW, cellH) {
  const meta = await sharp(buf).metadata();
  const left = Math.round((cellW - meta.width) / 2);
  const top = cellH - meta.height; // feet to the floor
  return sharp({ create: { width: cellW, height: cellH, channels: 4, background: TRANSPARENT } })
    .composite([{ input: buf, left: Math.max(0, left), top: Math.max(0, top) }])
    .png()
    .toBuffer();
}

async function buildPlayerAtlas() {
  const dir = `${PA1}/Main Characters/Ninja Frog`;
  // pose -> [strip file, frame index] ; each frame 32x32
  const poses = [
    ['Idle (32x32).png', 0], // idle
    ['Run (32x32).png', 0], // run1
    ['Run (32x32).png', 3], // run2
    ['Run (32x32).png', 6], // run3
    ['Run (32x32).png', 9], // run4
    ['Jump (32x32).png', 0], // jump
    ['Fall (32x32).png', 0], // fall
    ['Hit (32x32).png', 6], // dead
  ];
  const rightCells = [];
  for (const [file, idx] of poses) {
    const f = await frame(`${dir}/${file}`, idx * 32, 0, 32, 2); // 64x64
    rightCells.push(await cell(f, 64, 80));
  }
  const leftCells = [];
  for (const [file, idx] of poses) {
    const f = await sharp(await frame(`${dir}/${file}`, idx * 32, 0, 32, 2)).flop().png().toBuffer();
    leftCells.push(await cell(f, 64, 80));
  }
  const composites = [];
  rightCells.forEach((b, i) => composites.push({ input: b, left: i * 64, top: 0 }));
  leftCells.forEach((b, i) => composites.push({ input: b, left: (8 + i) * 64, top: 0 }));
  await sharp({ create: { width: 1024, height: 80, channels: 4, background: TRANSPARENT } })
    .composite(composites)
    .png()
    .toFile(`${OUT}/player-atlas.png`);
  console.log('player-atlas.png 1024x80');
}

async function buildTiles() {
  const terrain = `${PA1}/Terrain/Terrain (16x16).png`;
  // Terrain sheet is 22x11 tiles of 16px. floor = grass-top ground; block = brick.
  const floor = await frame(terrain, 128, 0, 16, 4); // 64x64 grass-top
  const block = await frame(terrain, 272, 64, 16, 4); // 64x64 brick
  await sharp({ create: { width: 128, height: 64, channels: 4, background: TRANSPARENT } })
    .composite([{ input: floor, left: 0, top: 0 }, { input: block, left: 64, top: 0 }])
    .png()
    .toFile(`${OUT}/tile-atlas.png`);
  console.log('tile-atlas.png 128x64');
}

async function buildCoin() {

  const apple = await frame(`${PA1}/Items/Fruits/Apple.png`, 0, 0, 32, 1); // 32x32
  const scaled = await sharp(apple).resize(44, 44, { kernel: 'nearest' }).png().toBuffer();
  await sharp({ create: { width: 48, height: 48, channels: 4, background: TRANSPARENT } })
    .composite([{ input: scaled, left: 2, top: 2 }])
    .png()
    .toFile(`${OUT}/coin.png`);
  console.log('coin.png 48x48');
}

async function fitInto(src, sw, sh, cellW, cellH) {
  const s = await sharp(src).extract({ left: 0, top: 0, width: sw, height: sh })
    .resize(cellW, cellH, { fit: 'inside', kernel: 'nearest', background: TRANSPARENT }).png().toBuffer();
  return cell(s, cellW, cellH);
}

async function buildEnemies() {
  const walker = await fitInto(`${PA2}/AngryPig/Idle (36x30).png`, 36, 30, 64, 64); // walker
  const flyer = await fitInto(`${PA2}/Bat/Idle (46x30).png`, 46, 30, 64, 64); // flyer
  await sharp({ create: { width: 128, height: 64, channels: 4, background: TRANSPARENT } })
    .composite([{ input: walker, left: 0, top: 0 }, { input: flyer, left: 64, top: 0 }])
    .png()
    .toFile(`${OUT}/enemy-atlas.png`);
  console.log('enemy-atlas.png 128x64');
}

await buildPlayerAtlas();
await buildTiles();
await buildCoin();
await buildEnemies();
console.log('done');
