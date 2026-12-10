// Repacks the CC-BY 3.0 "easyTennis characters" pack (Marco Giorgini,
// https://opengameart.org/content/easytennis-characters) into the swing-tennis
// sprite sheets. Source frames live in git-ignored art-src/zips/easyTennis/
// (unzip art-src/zips/easyTennis.zip there). See asset-bundles/ASSET_SOURCES.md.
//
// Frame semantics (per the OGA description, 1-based):
//   1-2 idle, 3-4 slow move, 5-8 fast move, 9-11 hit A, 12-14 hit B, 15-17 hit C
// "playerdown" faces away from the camera (near side); "playerup" faces the
// camera (far side). The partner sheet is a palette swap of the near sheet so
// the two teammates read apart on court.
//
//   node scripts/repack-swing-tennis.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const SRC = path.resolve('art-src/zips/easyTennis/easyTennis');
const outDir = path.resolve('asset-bundles/swing-tennis/images');

const FRAME_W = 60;
const FRAME_H = 64;
const FRAME_COUNT = 17;
const SHEET_COLS = 6;
const PLAYER_SCALE = 2; // 120x128 frames on the packed sheets
const BALL_SCALE = 3; // 27x27 ball/shadow frames

// Near-side shirt is grey-blue; the partner swaps it to coral red.
const PARTNER_RECOLOR = [
  [[153, 165, 189], [224, 118, 92]],
  [[155, 173, 183], [232, 141, 108]],
];

function canvas(width, height) {
  return { data: Buffer.alloc(width * height * 4), width, height };
}

function paste(dst, src, dx, dy) {
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const si = (y * src.width + x) * 4;
      if (src.data[si + 3] === 0) continue;
      const tx = dx + x;
      const ty = dy + y;
      if (tx < 0 || ty < 0 || tx >= dst.width || ty >= dst.height) continue;
      src.data.copy(dst.data, (ty * dst.width + tx) * 4, si, si + 4);
    }
  }
  return dst;
}

function upscale(img, factor) {
  const out = canvas(img.width * factor, img.height * factor);
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < out.width; x++) {
      const si = ((y / factor | 0) * img.width + (x / factor | 0)) * 4;
      img.data.copy(out.data, (y * out.width + x) * 4, si, si + 4);
    }
  }
  return out;
}

function recolor(img, map) {
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] === 0) continue;
    for (const [from, to] of map) {
      if (img.data[i] === from[0] && img.data[i + 1] === from[1] && img.data[i + 2] === from[2]) {
        img.data[i] = to[0];
        img.data[i + 1] = to[1];
        img.data[i + 2] = to[2];
        break;
      }
    }
  }
  return img;
}

async function loadFrame(file) {
  const { data, info } = await sharp(path.join(SRC, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

async function save(name, img) {
  await sharp(img.data, { raw: { width: img.width, height: img.height, channels: 4 } })
    .png()
    .toFile(path.join(outDir, name));
  console.log(`repacked ${name} ${img.width}x${img.height}`);
}

async function packPlayerSheet(name, prefix, recolorMap) {
  const rows = Math.ceil(FRAME_COUNT / SHEET_COLS);
  const sheet = canvas(SHEET_COLS * FRAME_W * PLAYER_SCALE, rows * FRAME_H * PLAYER_SCALE);
  for (let i = 0; i < FRAME_COUNT; i++) {
    const frame = await loadFrame(`${prefix}/${prefix}_${i + 1}.png`);
    if (frame.width !== FRAME_W || frame.height !== FRAME_H) {
      throw new Error(`${prefix}_${i + 1}.png is ${frame.width}x${frame.height}, expected ${FRAME_W}x${FRAME_H}`);
    }
    if (recolorMap) recolor(frame, recolorMap);
    const scaled = upscale(frame, PLAYER_SCALE);
    paste(sheet, scaled, (i % SHEET_COLS) * FRAME_W * PLAYER_SCALE, Math.floor(i / SHEET_COLS) * FRAME_H * PLAYER_SCALE);
  }
  await save(name, sheet);
}

async function packBallSheet() {
  const ball = upscale(await loadFrame('ball/ball.00.png'), BALL_SCALE);
  const shadow = upscale(await loadFrame('ball/ball.shadow.png'), BALL_SCALE);
  const sheet = canvas(ball.width + shadow.width, Math.max(ball.height, shadow.height));
  paste(sheet, ball, 0, 0);
  paste(sheet, shadow, ball.width, 0);
  await save('tennis-ball.png', sheet);
}

// Hit-zone ground decals (programmatic, white with baked alpha; the renderer
// squashes them into 2.5D ellipses). Five frames of rising opacity — the
// renderer picks one by swing charge, faint at rest up to ~0.5 fully charged.
const ZONE_SIZE = 160;
const ZONE_CHARGE_FRAMES = 5;

function zoneFrame(chargeIndex) {
  const img = canvas(ZONE_SIZE, ZONE_SIZE);
  const center = ZONE_SIZE / 2;
  const radius = ZONE_SIZE / 2 - 2;
  const fillAlpha = 18 + chargeIndex * 26; // 18 → 122 (~0.07 → ~0.48)
  const rimAlpha = Math.min(200, fillAlpha + 55);
  for (let y = 0; y < ZONE_SIZE; y++) {
    for (let x = 0; x < ZONE_SIZE; x++) {
      const d = Math.sqrt((x - center + 0.5) ** 2 + (y - center + 0.5) ** 2) / radius;
      if (d > 1) continue;
      const alpha = d > 0.9 ? rimAlpha : fillAlpha;
      const i = (y * ZONE_SIZE + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 255;
      img.data[i + 2] = 255;
      img.data[i + 3] = alpha;
    }
  }
  return img;
}

async function packZoneSheet() {
  const sheet = canvas(ZONE_SIZE * ZONE_CHARGE_FRAMES, ZONE_SIZE);
  for (let i = 0; i < ZONE_CHARGE_FRAMES; i++) {
    paste(sheet, zoneFrame(i), ZONE_SIZE * i, 0);
  }
  await save('tennis-zone.png', sheet);
}

await fs.access(SRC).catch(() => {
  throw new Error(`Missing ${SRC} — unzip art-src/zips/easyTennis.zip there first (see asset-bundles/ASSET_SOURCES.md)`);
});
await fs.mkdir(outDir, { recursive: true });

await packPlayerSheet('tennis-player-near.png', 'playerdown');
await packPlayerSheet('tennis-player-partner.png', 'playerdown', PARTNER_RECOLOR);
await packPlayerSheet('tennis-player-far.png', 'playerup');
await packBallSheet();
await packZoneSheet();
