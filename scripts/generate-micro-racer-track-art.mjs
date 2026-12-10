// Bake the Micro Racer track into pre-rendered chunk images using the Kenney
// Racing Pack (CC0, art-src/extracted/kenney-racing-pack). The engine's track
// layout is deterministic (createMicroRacerTerrain in
// hosanna-ui/src/hosanna-game-examples/micro-racer/MicroRacerGame.ts) — this
// script ports that generator verbatim, then paints it with real road tiles:
// quadrant-based autotiling (each 64px cell = 4×32px quadrants chosen from
// plain/edge/outer-corner/inner-notch source tiles), checkered start line,
// ramp arrows, tunnel roofs, tribunes/tents/trees on wall rects, and seeded
// prop scatter (trees, rocks, tires, skid marks, oil).
//
// Outputs (asset-bundles/micro-racer/images/):
//   track-baked-r{0..2}c{0..3}.png  12 chunks of 1024x960 (world 4096x2880)
//   track-tiles.png                 regenerated 7-frame fallback strip
// Plus a downscaled preview in the scratch dir passed as argv[2] (optional).
//
// Run: node scripts/generate-micro-racer-track-art.mjs
import sharp from 'sharp';

const TILE = 64;
const LEVEL_W = 64;
const LEVEL_H = 45;
const WORLD_W = LEVEL_W * TILE;
const WORLD_H = LEVEL_H * TILE;
const CHUNK_COLS = 4;
const CHUNK_ROWS = 3;
const CHUNK_W = WORLD_W / CHUNK_COLS;
const CHUNK_H = WORLD_H / CHUNK_ROWS;
const KEN = 'art-src/extracted/kenney-racing-pack/PNG';
const OUT = 'asset-bundles/micro-racer/images';

// ---------------------------------------------------------------------------
// Terrain generation — exact port of MicroRacerGame.createMicroRacerTerrain.
// ---------------------------------------------------------------------------
function fillRect(tiles, x, y, width, height, tile) {
  for (let row = y; row < y + height; row++) {
    for (let column = x; column < x + width; column++) {
      if (row >= 0 && row < LEVEL_H && column >= 0 && column < LEVEL_W) {
        tiles[row * LEVEL_W + column] = tile;
      }
    }
  }
}

function drawThickLine(tiles, startX, startY, endX, endY, thickness, tile) {
  const dx = endX - startX;
  const dy = endY - startY;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(startX + dx * i / steps);
    const y = Math.round(startY + dy * i / steps);
    fillRect(tiles, x - Math.floor(thickness / 2), y - Math.floor(thickness / 2), thickness, thickness, tile);
  }
}

const isTrackKind = (tile) => tile === 'road' || tile === 'tunnel' || tile === 'ramp' || tile === 'start';

function addCurbs(tiles) {
  const copy = tiles.slice();
  for (let y = 1; y < LEVEL_H - 1; y++) {
    for (let x = 1; x < LEVEL_W - 1; x++) {
      const index = y * LEVEL_W + x;
      if (copy[index] !== 'grass') continue;
      if (
        isTrackKind(copy[index - 1]) || isTrackKind(copy[index + 1]) ||
        isTrackKind(copy[index - LEVEL_W]) || isTrackKind(copy[index + LEVEL_W])
      ) {
        tiles[index] = 'curb';
      }
    }
  }
}

const WALL_RECTS = [
  [5, 8, 4, 5],
  [15, 17, 5, 5],
  [43, 19, 6, 11],
  [42, 33, 7, 4],
  [24, 12, 5, 5],
];
const TUNNEL_RECTS = [
  [10, 26, 7, 4],
  [23, 33, 6, 3],
  [33, 13, 5, 9],
];
const RAMP_RECTS = [
  [31, 33, 7, 3],
  [31, 21, 8, 3],
];
const START_RECT = [17, 33, 4, 3];

function createTerrain() {
  const tiles = [];
  for (let i = 0; i < LEVEL_W * LEVEL_H; i++) tiles.push('grass');

  drawThickLine(tiles, 18, 35, 9, 30, 5, 'road');
  drawThickLine(tiles, 9, 30, 7, 24, 5, 'road');
  drawThickLine(tiles, 7, 24, 10, 15, 5, 'road');
  drawThickLine(tiles, 10, 15, 20, 9, 5, 'road');
  drawThickLine(tiles, 20, 9, 32, 6, 5, 'road');
  drawThickLine(tiles, 32, 6, 43, 6, 5, 'road');
  drawThickLine(tiles, 43, 6, 37, 13, 5, 'road');
  drawThickLine(tiles, 37, 13, 35, 22, 5, 'road');
  drawThickLine(tiles, 35, 22, 24, 22, 5, 'road');
  drawThickLine(tiles, 24, 22, 13, 28, 5, 'road');
  drawThickLine(tiles, 13, 28, 23, 34, 5, 'road');
  drawThickLine(tiles, 23, 34, 31, 30, 5, 'road');
  drawThickLine(tiles, 31, 30, 35, 20, 5, 'road');
  drawThickLine(tiles, 35, 20, 46, 10, 5, 'road');
  drawThickLine(tiles, 46, 10, 55, 14, 5, 'road');
  drawThickLine(tiles, 55, 14, 56, 31, 5, 'road');
  drawThickLine(tiles, 56, 31, 51, 39, 5, 'road');
  drawThickLine(tiles, 51, 39, 40, 41, 5, 'road');
  drawThickLine(tiles, 40, 41, 33, 34, 5, 'road');
  drawThickLine(tiles, 33, 34, 18, 35, 5, 'road');

  drawThickLine(tiles, 33, 33, 35, 23, 4, 'road');
  drawThickLine(tiles, 35, 23, 35, 13, 4, 'road');
  drawThickLine(tiles, 35, 13, 31, 7, 4, 'road');

  for (const [x, y, w, h] of WALL_RECTS) fillRect(tiles, x, y, w, h, 'wall');

  for (const [x, y, w, h] of TUNNEL_RECTS) fillRect(tiles, x, y, w, h, 'tunnel');
  for (const [x, y, w, h] of RAMP_RECTS) fillRect(tiles, x, y, w, h, 'ramp');
  fillRect(tiles, ...START_RECT, 'start');

  addCurbs(tiles);
  for (const [x, y, w, h] of TUNNEL_RECTS) fillRect(tiles, x, y, w, h, 'tunnel');
  for (const [x, y, w, h] of RAMP_RECTS) fillRect(tiles, x, y, w, h, 'ramp');
  fillRect(tiles, ...START_RECT, 'start');
  return tiles;
}

// ---------------------------------------------------------------------------
// Deterministic PRNG so re-runs produce identical bytes (stable git diffs).
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Source art loading.
// ---------------------------------------------------------------------------
async function tile64(rel) {
  return sharp(`${KEN}/Tiles/${rel}`).resize(TILE, TILE, { kernel: 'lanczos3' }).png().toBuffer();
}

async function quadrant(buf, qx, qy) {
  return sharp(buf).extract({ left: qx * 32, top: qy * 32, width: 32, height: 32 }).png().toBuffer();
}

async function object(rel, width, options = {}) {
  let img = sharp(`${KEN}/Objects/${rel}`);
  if (options.rotate) img = sharp(await img.rotate(options.rotate, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer());
  if (options.hue) img = sharp(await img.modulate({ hue: options.hue }).png().toBuffer());
  const meta = await img.metadata();
  const height = Math.round(meta.height * (width / meta.width));
  return { buf: await img.resize(width, height, { kernel: 'lanczos3' }).png().toBuffer(), width, height };
}

async function build() {
  const terrain = createTerrain();
  const at = (x, y) => (x < 0 || y < 0 || x >= LEVEL_W || y >= LEVEL_H) ? 'grass' : terrain[y * LEVEL_W + x];
  const road = (x, y) => isTrackKind(at(x, y));

  // Road autotile sources (identified by edge-signature classification):
  //   asphalt22 plain · 04/40/21/23 curb N/S/W/E · 03/05/39/41 outer corners
  //   NW/NE/SW/SE · 57 inner notch arcs in all four corners · 87/88/89
  //   vertical checkered finish strip (top curb / plain / bottom curb).
  const A = async (n) => tile64(`Asphalt road/road_asphalt${n}.png`);
  const [center, edgeN, edgeS, edgeW, edgeE, outNW, outNE, outSW, outSE, notch, checkT, checkM, checkB] =
    await Promise.all([A('22'), A('04'), A('40'), A('21'), A('23'), A('03'), A('05'), A('39'), A('41'), A('57'), A('87'), A('88'), A('89')]);
  const grassA = await tile64('Grass/land_grass04.png');
  const grassB = await tile64('Grass/land_grass11.png');

  // Quadrant sets indexed [qy][qx] (0=top/left, 1=bottom/right).
  const q = async (buf) => [[await quadrant(buf, 0, 0), await quadrant(buf, 1, 0)], [await quadrant(buf, 0, 1), await quadrant(buf, 1, 1)]];
  const qCenter = await q(center);
  const qNotch = await q(notch);
  const qEdge = {
    N: [await quadrant(edgeN, 0, 0), await quadrant(edgeN, 1, 0)],
    S: [await quadrant(edgeS, 0, 1), await quadrant(edgeS, 1, 1)],
    W: [await quadrant(edgeW, 0, 0), await quadrant(edgeW, 0, 1)],
    E: [await quadrant(edgeE, 1, 0), await quadrant(edgeE, 1, 1)],
  };
  const qOuter = {
    '0,0': await quadrant(outNW, 0, 0),
    '1,0': await quadrant(outNE, 1, 0),
    '0,1': await quadrant(outSW, 0, 1),
    '1,1': await quadrant(outSE, 1, 1),
  };

  // Assemble distinct road-cell bitmaps once, keyed by quadrant signature.
  const cellCache = new Map();
  async function roadCell(x, y) {
    const parts = [];
    const key = [];
    for (const [qx, qy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const dy = qy === 0 ? -1 : 1;
      const dx = qx === 0 ? -1 : 1;
      const v = road(x, y + dy);
      const h = road(x + dx, y);
      const d = road(x + dx, y + dy);
      let buf; let code;
      if (v && h && d) { buf = qCenter[qy][qx]; code = 'c'; }
      else if (v && h) { buf = qNotch[qy][qx]; code = 'n'; }
      else if (!v && h) { buf = qEdge[qy === 0 ? 'N' : 'S'][qx]; code = 'v'; }
      else if (v && !h) { buf = qEdge[qx === 0 ? 'W' : 'E'][qy]; code = 'h'; }
      else { buf = qOuter[`${qx},${qy}`]; code = 'o'; }
      key.push(code + qx + qy);
      parts.push({ input: buf, left: qx * 32, top: qy * 32 });
    }
    const cacheKey = key.join('|');
    if (!cellCache.has(cacheKey)) {
      cellCache.set(cacheKey, await sharp({ create: { width: TILE, height: TILE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite(parts).png().toBuffer());
    }
    return cellCache.get(cacheKey);
  }

  const layers = [];

  // 1. Grass base everywhere (curb ring cells and wall rects stay grassy;
  //    the road's own curb stripe marks the track boundary, Kenney-style).
  for (let y = 0; y < LEVEL_H; y++) {
    for (let x = 0; x < LEVEL_W; x++) {
      layers.push({ input: (((x * 73856093) ^ (y * 19349663)) % 7 === 0) ? grassB : grassA, left: x * TILE, top: y * TILE });
    }
  }

  // 2. Autotiled road cells.
  const outerCornerCells = [];
  for (let y = 0; y < LEVEL_H; y++) {
    for (let x = 0; x < LEVEL_W; x++) {
      if (!road(x, y)) continue;
      const cell = await roadCell(x, y);
      layers.push({ input: cell, left: x * TILE, top: y * TILE });
      // A true corner cell has at least one quadrant with neither straight
      // neighbour present (outer-corner arc) — straight edge cells don't count.
      let hasOuter = false;
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        if (!road(x, y + dy) && !road(x + dx, y)) hasOuter = true;
      }
      if (hasOuter) outerCornerCells.push([x, y]);
    }
  }

  // 3. Checkered start/finish line: one-tile-wide high-contrast strip through
  //    the full road width at the start rect's left column. (The Kenney
  //    checker tiles 87-89 are too faint at gameplay zoom.)
  // Expand only downward from the start rect's top row: at this column the
  // bottom straight merges with the diagonal above, and extending upward would
  // stretch the line across both road sections.
  const startX = START_RECT[0];
  const runTop = START_RECT[1];
  let runBottom = START_RECT[1];
  while (road(startX, runBottom + 1) && runBottom - runTop < 5) runBottom++;
  const lineH = (runBottom - runTop + 1) * TILE;
  const sq = 16;
  let checkers = '';
  for (let cy = 0; cy < lineH / sq; cy++) {
    for (let cx = 0; cx < TILE / sq; cx++) {
      checkers += `<rect x="${cx * sq}" y="${cy * sq}" width="${sq}" height="${sq}" fill="${(cx + cy) % 2 === 0 ? '#f4f5f7' : '#242a33'}"/>`;
    }
  }
  const startSvg = Buffer.from(`<svg width="${TILE}" height="${lineH}"><g opacity="0.92">${checkers}</g></svg>`);
  layers.push({ input: await sharp(startSvg).png().toBuffer(), left: startX * TILE, top: runTop * TILE });

  // 4. Ramp arrows (traffic runs clockwise: rightward over both ramp rects;
  //    the source art points up, so rotate to point right).
  const arrow = await object('arrow_white.png', 56, { rotate: 90 });
  for (const [rx, ry, rw, rh] of RAMP_RECTS) {
    const cy = (ry + rh / 2) * TILE - arrow.height / 2;
    for (const fx of [0.3, 0.7]) {
      layers.push({ input: arrow.buf, left: Math.round((rx + fx * rw) * TILE - arrow.width / 2), top: Math.round(cy) });
    }
  }

  // 5. Tunnel roofs: flat dark slabs with rounded corners (cars are hidden by
  //    the engine while isInTunnel, so a solid roof reads correctly).
  for (const [rx, ry, rw, rh] of TUNNEL_RECTS) {
    const w = rw * TILE; const h = rh * TILE;
    const svg = Buffer.from(
      `<svg width="${w}" height="${h}"><rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="14" fill="#3b4453"/>` +
      `<rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="14" fill="none" stroke="#2a303c" stroke-width="4"/>` +
      `<rect x="14" y="10" width="${w - 28}" height="8" rx="4" fill="#4a5468"/></svg>`);
    layers.push({ input: await sharp(svg).png().toBuffer(), left: rx * TILE, top: ry * TILE });
  }

  // 6. Wall-rect set dressing (rects are impassable in the engine).
  const treeL = await object('tree_large.png', 108);
  const treeS = await object('tree_small.png', 72);
  const rocks = [await object('rock1.png', 46), await object('rock2.png', 42), await object('rock3.png', 50)];
  const tentR = await object('tent_red_large.png', 150);
  const tentB = await object('tent_blue_large.png', 122);
  const tiresW = await object('tires_white.png', 34);
  const tiresR = await object('tires_red.png', 34);
  const tribuneRight = await object('tribune_full.png', 300, { rotate: -90 });
  const tribuneDown = await object('tribune_full.png', 404);

  function placeInRect(rect, item, fx, fy) {
    const [rx, ry, rw, rh] = rect;
    layers.push({
      input: item.buf,
      left: Math.round((rx + fx * rw) * TILE - item.width / 2),
      top: Math.round((ry + fy * rh) * TILE - item.height / 2),
    });
  }

  placeInRect(WALL_RECTS[0], treeL, 0.4, 0.35);
  placeInRect(WALL_RECTS[0], treeS, 0.72, 0.72);
  placeInRect(WALL_RECTS[0], rocks[0], 0.28, 0.8);
  placeInRect(WALL_RECTS[4], treeL, 0.6, 0.6);
  placeInRect(WALL_RECTS[4], treeS, 0.28, 0.3);
  placeInRect(WALL_RECTS[4], rocks[2], 0.75, 0.22);
  placeInRect(WALL_RECTS[1], tentR, 0.42, 0.42);
  placeInRect(WALL_RECTS[1], tentB, 0.72, 0.75);
  placeInRect(WALL_RECTS[1], tiresW, 0.15, 0.85);
  placeInRect(WALL_RECTS[2], tribuneRight, 0.5, 0.47);
  placeInRect(WALL_RECTS[3], tribuneDown, 0.5, 0.5);

  // 7. Seeded prop scatter on open grass (keep a clear ring around the track).
  const rng = mulberry32(0xC0FFEE);
  const clearOfTrack = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (at(x + dx, y + dy) !== 'grass') return false;
      }
    }
    for (const [rx, ry, rw, rh] of WALL_RECTS) {
      if (x >= rx - 1 && x < rx + rw + 1 && y >= ry - 1 && y < ry + rh + 1) return false;
    }
    return true;
  };
  for (let y = 1; y < LEVEL_H - 1; y++) {
    for (let x = 1; x < LEVEL_W - 1; x++) {
      if (!clearOfTrack(x, y) || rng() > 0.045) continue;
      const roll = rng();
      const item = roll < 0.4 ? treeS : roll < 0.65 ? treeL : rocks[Math.floor(rng() * rocks.length)];
      layers.push({
        input: item.buf,
        left: Math.round((x + 0.5) * TILE - item.width / 2 + (rng() - 0.5) * 20),
        top: Math.round((y + 0.5) * TILE - item.height / 2 + (rng() - 0.5) * 20),
      });
    }
  }

  // 8. Tire stacks on curb cells hugging corner exits.
  for (let y = 1; y < LEVEL_H - 1; y++) {
    for (let x = 1; x < LEVEL_W - 1; x++) {
      if (at(x, y) !== 'curb') continue;
      const trackNeighbours = [road(x - 1, y), road(x + 1, y), road(x, y - 1), road(x, y + 1)].filter(Boolean).length;
      if (trackNeighbours >= 2 && rng() < 0.4) {
        const item = rng() < 0.5 ? tiresW : tiresR;
        layers.push({ input: item.buf, left: Math.round((x + 0.5) * TILE - item.width / 2), top: Math.round((y + 0.5) * TILE - item.height / 2) });
      }
    }
  }

  // 9. Skid marks near corners + a few oil slicks.
  const skids = [
    await object('skidmark_long_1.png', 96), await object('skidmark_long_2.png', 96),
    await object('skidmark_short_1.png', 56), await object('skidmark_short_2.png', 56),
  ];
  const rotatedSkids = [];
  for (const s of skids) {
    for (const deg of [0, 45, 90, 135]) {
      const buf = await sharp(s.buf).rotate(deg, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      const meta = await sharp(buf).metadata();
      rotatedSkids.push({ buf, width: meta.width, height: meta.height });
    }
  }
  const skidCells = outerCornerCells.filter(() => rng() < 0.2).slice(0, 12);
  for (const [x, y] of skidCells) {
    const s = rotatedSkids[Math.floor(rng() * rotatedSkids.length)];
    layers.push({ input: s.buf, left: Math.round((x + 0.5) * TILE - s.width / 2), top: Math.round((y + 0.5) * TILE - s.height / 2) });
  }
  const oil = await object('oil.png', 60);
  const roadCells = [];
  for (let y = 0; y < LEVEL_H; y++) {
    for (let x = 0; x < LEVEL_W; x++) {
      if (at(x, y) === 'road') roadCells.push([x, y]);
    }
  }
  for (let i = 0; i < 3; i++) {
    const [x, y] = roadCells[Math.floor(rng() * roadCells.length)];
    layers.push({ input: oil.buf, left: Math.round((x + 0.5) * TILE - oil.width / 2), top: Math.round((y + 0.5) * TILE - oil.height / 2) });
  }

  console.log(`compositing ${layers.length} layers onto ${WORLD_W}x${WORLD_H}...`);
  const full = await sharp({ create: { width: WORLD_W, height: WORLD_H, channels: 4, background: { r: 47, g: 125, b: 57, alpha: 1 } } })
    .composite(layers).png().toBuffer();

  for (let r = 0; r < CHUNK_ROWS; r++) {
    for (let c = 0; c < CHUNK_COLS; c++) {
      await sharp(full).extract({ left: c * CHUNK_W, top: r * CHUNK_H, width: CHUNK_W, height: CHUNK_H })
        .png({ compressionLevel: 9 }).toFile(`${OUT}/track-baked-r${r}c${c}.png`);
    }
  }
  console.log(`wrote ${CHUNK_ROWS * CHUNK_COLS} chunks (${CHUNK_W}x${CHUNK_H}) to ${OUT}`);

  if (process.argv[2]) {
    await sharp(full).resize(1400).png().toFile(process.argv[2]);
    console.log(`preview: ${process.argv[2]}`);
  }

  // Fallback 7-frame strip (grass road curb wall tunnel ramp start) for the
  // sprite-pool / per-tile code paths.
  const slab = await sharp(Buffer.from(
    `<svg width="${TILE}" height="${TILE}"><rect width="${TILE}" height="${TILE}" fill="#3b4453"/><rect x="4" y="4" width="${TILE - 8}" height="6" rx="3" fill="#4a5468"/></svg>`
  )).png().toBuffer();
  const arrowSmall = await object('arrow_white.png', 44);
  const rampFrame = await sharp(center).composite([{ input: arrowSmall.buf, left: Math.round((TILE - arrowSmall.width) / 2), top: Math.round((TILE - arrowSmall.height) / 2) }]).png().toBuffer();
  const wallFrame = await sharp(grassA).composite([{ input: await sharp(treeS.buf).resize(56, 56).png().toBuffer(), left: 4, top: 4 }]).png().toBuffer();
  const strip = [grassA, center, grassB, wallFrame, slab, rampFrame, checkM];
  await sharp({ create: { width: TILE * strip.length, height: TILE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(strip.map((buf, i) => ({ input: buf, left: i * TILE, top: 0 })))
    .png().toFile(`${OUT}/track-tiles.png`);
  console.log('wrote fallback track-tiles.png (7 frames)');
}

await build();
console.log('done');
