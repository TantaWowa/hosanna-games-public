// Rework native-shoot-em-up level-1.json terrain for a clearer gameplay read:
//   1. Wall the playfield flush — the canyon rock now borders the navigable
//      interior directly (its inner edge sits against the play band) instead of
//      hugging the screen edge with a gap of dead space between rock and lane.
//      Nothing is placed beyond the wall band, so the rock reads as the literal
//      extremity of where the ship can move.
//   2. Thin the scattered interior debris drastically (from ~0.87 rocks/row of
//      lone specks to occasional small asteroid clusters) so open space reads as
//      open space, not noise.
// Uses only the existing tile atlas (no new art). Deterministic (seeded).
// Run: node scripts/rework-shooter-level.mjs
import fs from 'node:fs';

const PATH = 'asset-bundles/native-shoot-em-up/levels/level-1.json';
const m = JSON.parse(fs.readFileSync(PATH, 'utf8'));
const terrain = m.layers.find((l) => l.name === 'terrain');
const W = terrain.width;
const H = terrain.height;
const src = terrain.data;

// Tile ids: 4=wall left-edge, 5=wall fill, 6=wall right-edge (see tile-atlas).

// Deterministic LCG so the debris layout is stable across regenerations.
let seed = 0x1234abcd >>> 0;
function rnd() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 0x100000000;
}

const out = new Array(W * H).fill(0);
// Navigable interior. The play band is enforced in code via
// PLAY_AREA_INSET_X = 6 tiles, so keep intLeft/intRight aligned to that.
const intLeft = 6;
const intRight = W - 1 - 6; // 16

// Re-anchor each edge's rock band flush against the interior. Collect whatever
// rock tiles currently live outside the play band (order preserved, so the
// authored edge/cap variety and its jaggedness survive) and re-lay them tight
// against the lane: left band right-aligned to col intLeft-1, right band
// left-aligned to col intRight+1. Everything farther out stays empty — no rock
// sits beyond the movement extremity. Idempotent: re-running collects the same
// tiles from their new home and lands them in the same place.
for (let y = 0; y < H; y++) {
  const row = y * W;
  const leftTiles = [];
  for (let x = 0; x < intLeft; x++) if (src[row + x] !== 0) leftTiles.push(src[row + x]);
  for (let i = 0; i < leftTiles.length; i++) out[row + (intLeft - leftTiles.length + i)] = leftTiles[i];
  const rightTiles = [];
  for (let x = intRight + 1; x < W; x++) if (src[row + x] !== 0) rightTiles.push(src[row + x]);
  for (let i = 0; i < rightTiles.length; i++) out[row + (intRight + 1 + i)] = rightTiles[i];
}

// Thin interior debris into occasional clusters. Walk interior rows; with low
// probability, drop a small 1-3 tile asteroid cluster reusing an original
// interior tile id (keeps the atlas variety) so it reads as a deliberate rock.
// Chunky asteroid clusters: 2-3 tiles wide by 2 rows tall so each reads as a
// deliberate rock, never a lone speck. Rare (roughly one every ~30 rows), never
// spanning the whole lane, so there is always a clear path through.
const INTERIOR_TILE_POOL = [4, 5, 6];
for (let y = 2; y < H - 2; y++) {
  const row = y * W;
  if (rnd() >= 0.033) continue;
  const wTiles = 2 + Math.floor(rnd() * 2);           // 2..3 wide
  const hTiles = 2;                                    // 2 rows tall
  const maxStart = intRight - wTiles + 1;
  const cx = intLeft + Math.floor(rnd() * Math.max(1, maxStart - intLeft + 1));
  const tile = INTERIOR_TILE_POOL[Math.floor(rnd() * INTERIOR_TILE_POOL.length)];
  for (let dy = 0; dy < hTiles; dy++) {
    for (let dx = 0; dx < wTiles; dx++) {
      const x = cx + dx;
      if (x >= intLeft && x <= intRight) out[(y + dy) * W + x] = tile;
    }
  }
  y += hTiles + 3; // gap before the next cluster
}

// Keep stationary enemies inside the play band so none sit inside the walls.
// Only enemies that fall OUTSIDE the interior get rescaled in from the old
// authored band; ones already within [newMin,newMax] are left untouched so
// re-running is idempotent (the interior itself is unchanged by this rework).
const OLD_INT_MIN = 512;   // old interior left edge (px)
const OLD_INT_MAX = 2432;  // old interior right edge (px)
const MARGIN = 96;
const newMin = intLeft * 128 + MARGIN;            // 6*128 + 96
const newMax = (intRight + 1) * 128 - MARGIN;     // (16+1)*128 - 96
const enemies = m.layers.find((l) => l.name === 'enemies');
if (enemies && enemies.objects) {
  for (const o of enemies.objects) {
    if (o.x >= newMin && o.x <= newMax) continue;
    const f = (o.x - OLD_INT_MIN) / (OLD_INT_MAX - OLD_INT_MIN);
    o.x = Math.round(newMin + Math.max(0, Math.min(1, f)) * (newMax - newMin));
  }
}

// Report.
let wall = 0, interior = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (out[y * W + x] === 0) continue;
  if (x < intLeft || x > intRight) wall++; else interior++;
}
terrain.data = out;
fs.writeFileSync(PATH, JSON.stringify(m));
console.log(`interior cols ${intLeft}..${intRight} (${(intRight - intLeft + 1) * 128}px wide)`);
console.log(`wall tiles ${wall}, interior debris ${interior} (was ~443)`);
