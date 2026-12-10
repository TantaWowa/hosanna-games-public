// Bakes the swing-tennis 2.5D court + stadium backdrop into a single
// 1920x1080 PNG (1.5x the 1280x720 world, so the camera can zoom to ~2x
// without going mushy). Every ground pixel is inverse-projected through the
// SAME perspective mapping as TennisCourtView.projectX so sprites projected in
// TS land exactly on the baked lines:
//
//   s(y)  = S_FAR + (y - FAR_Y) * (S_NEAR - S_FAR) / (NEAR_Y - FAR_Y)
//   projX = CENTER_X + (worldX - CENTER_X) * s(y)
//
// If you change the projection constants here, change TennisCourtView too.
//
//   node scripts/generate-swing-tennis-court.mjs
import path from 'node:path';
import sharp from 'sharp';

const OUT = path.resolve('asset-bundles/swing-tennis/images/tennis-court.png');

const WORLD_W = 1280;
const WORLD_H = 720;
const BAKE_SCALE = 1.5;
const CENTER_X = 640;

// Perspective contract shared with TennisCourtView.
const FAR_Y = 118;
const NEAR_Y = 602;
const S_FAR = 0.62;
const S_NEAR = 1.0;

// Court geometry in world units (half-widths from CENTER_X).
const DOUBLES_HALF = 450;
const SINGLES_HALF = 340;
const SERVICE_FAR_Y = 250;
const SERVICE_NEAR_Y = 470;
const SLAB_HALF = 500;
const SLAB_TOP_Y = 96;
const SLAB_BOTTOM_Y = 668;
const STANDS_BOTTOM_Y = 96;
const LINE_HALF = 2.6;

const GRASS_A = [27, 94, 64];
const GRASS_B = [24, 84, 57];
const SLAB_BLUE = [29, 95, 150];
const COURT_BLUE = [46, 127, 192];
const LINE_WHITE = [244, 248, 252];
const WALL_DARK = [17, 24, 39];
const AD_WALL = [15, 23, 42];
const AD_PANEL = [30, 58, 95];
const CROWD_COLORS = [
  [202, 168, 96], [96, 132, 188], [176, 112, 128], [168, 176, 190],
  [92, 152, 138], [188, 128, 84],
];

function scaleAt(y) {
  return S_FAR + (y - FAR_Y) * (S_NEAR - S_FAR) / (NEAR_Y - FAR_Y);
}

// Deterministic per-seat hash so re-running the bake is diff-stable.
function seatHash(row, seat) {
  let h = row * 374761393 + seat * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return (h ^ (h >> 16)) >>> 0;
}

function groundColor(wx, wy) {
  const dx = Math.abs(wx - CENTER_X);
  const insideCourtY = wy >= FAR_Y - LINE_HALF && wy <= NEAR_Y + LINE_HALF;
  // Painted lines first so they sit on top of every surface region.
  if (insideCourtY && dx <= DOUBLES_HALF + LINE_HALF) {
    if (Math.abs(wy - FAR_Y) <= LINE_HALF + 0.6 || Math.abs(wy - NEAR_Y) <= LINE_HALF + 0.6) return LINE_WHITE;
    if (Math.abs(dx - DOUBLES_HALF) <= LINE_HALF) return LINE_WHITE;
    if (Math.abs(dx - SINGLES_HALF) <= LINE_HALF) return LINE_WHITE;
    if (dx <= SINGLES_HALF && (Math.abs(wy - SERVICE_FAR_Y) <= LINE_HALF || Math.abs(wy - SERVICE_NEAR_Y) <= LINE_HALF)) return LINE_WHITE;
    if (dx <= LINE_HALF && wy >= SERVICE_FAR_Y && wy <= SERVICE_NEAR_Y) return LINE_WHITE;
    if (dx <= LINE_HALF && (wy <= FAR_Y + 13 || wy >= NEAR_Y - 13)) return LINE_WHITE;
  }
  if (dx <= DOUBLES_HALF && wy >= FAR_Y && wy <= NEAR_Y) return COURT_BLUE;
  if (dx <= SLAB_HALF && wy >= SLAB_TOP_Y && wy <= SLAB_BOTTOM_Y) return SLAB_BLUE;
  return Math.floor(wy / 48) % 2 === 0 ? GRASS_A : GRASS_B;
}

function standsColor(sx, sy) {
  if (sy < 18) return WALL_DARK;
  if (sy < 72) {
    const row = Math.floor((sy - 18) / 13);
    const seat = Math.floor(sx / 11);
    const h = seatHash(row, seat);
    if (h % 3 === 0) return WALL_DARK; // empty seat gaps
    const c = CROWD_COLORS[h % CROWD_COLORS.length];
    const dim = 0.5 + (row * 0.1); // front rows brighter
    return [c[0] * dim, c[1] * dim, c[2] * dim];
  }
  // Ad boards along the back wall.
  const panel = Math.floor(sx / 160) % 2 === 0;
  return panel ? AD_PANEL : AD_WALL;
}

const outW = WORLD_W * BAKE_SCALE;
const outH = WORLD_H * BAKE_SCALE;
const data = Buffer.alloc(outW * outH * 3);

for (let py = 0; py < outH; py++) {
  const wy = py / BAKE_SCALE;
  const s = scaleAt(wy);
  // Far rows sit deeper in the scene: darken slightly for depth.
  const depthShade = wy < STANDS_BOTTOM_Y ? 1 : 0.86 + 0.14 * (wy - STANDS_BOTTOM_Y) / (WORLD_H - STANDS_BOTTOM_Y);
  for (let px = 0; px < outW; px++) {
    const sx = px / BAKE_SCALE;
    let color;
    if (wy < STANDS_BOTTOM_Y) {
      color = standsColor(sx, wy);
    } else {
      const wx = CENTER_X + (sx - CENTER_X) / s;
      color = groundColor(wx, wy);
    }
    const i = (py * outW + px) * 3;
    data[i] = Math.min(255, color[0] * depthShade);
    data[i + 1] = Math.min(255, color[1] * depthShade);
    data[i + 2] = Math.min(255, color[2] * depthShade);
  }
}

await sharp(data, { raw: { width: outW, height: outH, channels: 3 } })
  .png()
  .toFile(OUT);
console.log(`baked tennis-court.png ${outW}x${outH}`);
