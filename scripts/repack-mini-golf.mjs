// Slices the CC0 "golf Game V2" sheet (OpenGameArt, art-src/zips/oga-golf-game-v2.png)
// into the mini-golf mascot frames and the HUD club icons. The wedge/putter/
// fire/key clubs are palette-swapped from the sheet's iron/driver clubs (CC0
// allows remixing). See asset-bundles/ASSET_SOURCES.md for provenance.
//
//   node scripts/repack-mini-golf.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const SRC = path.resolve('art-src/zips/oga-golf-game-v2.png');
const outDir = path.resolve('asset-bundles/mini-golf/images/sprites');

const COLORKEY = [253, 210, 237];

// Sheet cells (16px character grid; clubs are odd-sized).
const CELLS = {
  front1: [96, 32, 16, 16],
  front2: [112, 32, 16, 16],
  front3: [128, 32, 16, 16],
  front4: [144, 32, 16, 16],
  address: [160, 0, 16, 16],
  swing: [176, 17, 16, 24],
  ironClub: [164, 144, 9, 16],
  driverClub: [181, 145, 11, 15],
};

// Mascot frames are 56x96: ground line at y=68 so the downswing club can
// extend below the golfer's feet toward the ball.
const MASCOT_W = 56;
const MASCOT_H = 96;
const GROUND_Y = 68;

// Club icons: 14x18 source cell upscaled 3x.
const ICON_CELL_W = 14;
const ICON_CELL_H = 18;
const ICON_SCALE = 3;

const SILVER_LIGHT = [203, 219, 252];
const SILVER_MID = [155, 173, 183];
const WOOD_LIGHT = [174, 87, 43];
const WOOD_DARK = [129, 62, 44];

const RECOLORS = {
  wedge: [[SILVER_LIGHT, [236, 169, 98]], [SILVER_MID, [180, 110, 60]]],
  putter: [[SILVER_LIGHT, [148, 163, 184]], [SILVER_MID, [84, 98, 117]]],
  fire: [[WOOD_LIGHT, [239, 68, 68]], [WOOD_DARK, [159, 18, 57]], [SILVER_MID, [253, 164, 108]]],
  key: [[SILVER_LIGHT, [253, 224, 71]], [SILVER_MID, [202, 138, 4]]],
};

const { data, info } = await sharp(SRC).raw().toBuffer({ resolveWithObject: true });

function cell([sx, sy, w, h]) {
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = ((sy + y) * info.width + sx + x) * 4;
      const di = (y * w + x) * 4;
      const isKey = data[si] === COLORKEY[0] && data[si + 1] === COLORKEY[1] && data[si + 2] === COLORKEY[2];
      if (!isKey && data[si + 3] > 0) {
        out[di] = data[si];
        out[di + 1] = data[si + 1];
        out[di + 2] = data[si + 2];
        out[di + 3] = 255;
      }
    }
  }
  return { data: out, width: w, height: h };
}

function blankRect(img, x0, y0, x1, y1) {
  for (let y = y0; y <= y1 && y < img.height; y++) {
    for (let x = x0; x <= x1 && x < img.width; x++) {
      img.data.writeUInt32BE(0, (y * img.width + x) * 4);
    }
  }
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

function setPx(img, x, y, [r, g, b]) {
  const i = (y * img.width + x) * 4;
  img.data[i] = r;
  img.data[i + 1] = g;
  img.data[i + 2] = b;
  img.data[i + 3] = 255;
}

function canvas(width, height) {
  return { data: Buffer.alloc(width * height * 4), width, height };
}

function paste(dst, src, dx, dy) {
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const si = (y * src.width + x) * 4;
      if (src.data[si + 3] === 0) continue;
      const ty = dy + y;
      const tx = dx + x;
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

async function save(name, img) {
  await sharp(img.data, { raw: { width: img.width, height: img.height, channels: 4 } })
    .png()
    .toFile(path.join(outDir, name));
  console.log(`repacked ${name} ${img.width}x${img.height}`);
}

async function mascotFrame(name, src, groundOffset = 0) {
  const scaled = upscale(src, 3);
  const frame = canvas(MASCOT_W, MASCOT_H);
  paste(frame, scaled, Math.floor((MASCOT_W - scaled.width) / 2), GROUND_Y - scaled.height + groundOffset);
  await save(name, frame);
}

async function clubIcon(name, src, recolorMap, decorate) {
  const img = recolorMap ? recolor(src, recolorMap) : src;
  const iconCell = canvas(ICON_CELL_W, ICON_CELL_H);
  paste(iconCell, img, Math.floor((ICON_CELL_W - img.width) / 2), Math.floor((ICON_CELL_H - img.height) / 2));
  if (decorate) decorate(iconCell);
  await save(name, upscale(iconCell, ICON_SCALE));
}

await fs.mkdir(outDir, { recursive: true });

// --- mascot -----------------------------------------------------------------
const swing = cell(CELLS.swing);
// The sheet's swing pose includes its own little ball; the game renders the
// real ball, so blank the baked one (bottom-right of the cell).
blankRect(swing, 11, 19, 15, 23);

await mascotFrame('mascot-idle1.png', cell(CELLS.front1));
await mascotFrame('mascot-idle2.png', cell(CELLS.front2));
await mascotFrame('mascot-swing1.png', cell(CELLS.address));
// Downswing: feet sit above the ground line so the club reaches below it.
await mascotFrame('mascot-swing2.png', swing, 27);
await mascotFrame('mascot-cheer1.png', cell(CELLS.front3), -12);
await mascotFrame('mascot-cheer2.png', cell(CELLS.front4));

// --- club icons ---------------------------------------------------------------
await clubIcon('club-driver.png', cell(CELLS.driverClub));
await clubIcon('club-iron.png', cell(CELLS.ironClub));
await clubIcon('club-wedge.png', cell(CELLS.ironClub), RECOLORS.wedge);
await clubIcon('club-putter.png', cell(CELLS.ironClub), RECOLORS.putter);
await clubIcon('club-fire.png', cell(CELLS.driverClub), RECOLORS.fire, (icon) => {
  // Flame licks above the driver head.
  setPx(icon, 4, 0, [253, 224, 71]);
  setPx(icon, 6, 0, [253, 224, 71]);
  setPx(icon, 5, 1, [255, 247, 173]);
});
await clubIcon('club-key.png', cell(CELLS.ironClub), RECOLORS.key, (icon) => {
  // Key bow: a small ring hung on the shaft.
  const gold = [253, 224, 71];
  const dark = [202, 138, 4];
  setPx(icon, 8, 10, gold);
  setPx(icon, 10, 10, gold);
  setPx(icon, 9, 9, gold);
  setPx(icon, 9, 11, gold);
  setPx(icon, 9, 10, dark);
});
