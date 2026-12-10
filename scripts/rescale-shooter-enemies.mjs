// Rescale the existing enemy-atlas.png in place: each 128px cell's ship art was
// scaled to fill ~120px, which rendered enemies roughly 2x the player ship's
// 60px visual footprint. This content-crops each cell, downscales it to a
// smaller footprint (FILL), and recenters it in the same 128px cell — same
// atlas dimensions (512x128) and same frame slicing, so no code/frame changes.
// Uses the art already in the repo (no new art). Run: node scripts/rescale-shooter-enemies.mjs
import sharp from 'sharp';

const SRC = 'asset-bundles/native-shoot-em-up/images/enemy-atlas.png';
const CELL = 128;
const CELLS = 4;
// Target opaque footprint (px) per cell. Player ship art is ~60x52; enemies at
// ~76 read as a bit bigger than the player (appropriate) without dominating.
const FILL = 76;
const T = { r: 0, g: 0, b: 0, alpha: 0 };

async function contentBBox(buf, width, height) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] > 16) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

const parts = [];
for (let i = 0; i < CELLS; i++) {
  const cell = await sharp(SRC).extract({ left: i * CELL, top: 0, width: CELL, height: CELL }).png().toBuffer();
  const box = await contentBBox(cell, CELL, CELL);
  const scale = Math.min(FILL / box.width, FILL / box.height);
  const w = Math.max(1, Math.round(box.width * scale));
  const h = Math.max(1, Math.round(box.height * scale));
  const buf = await sharp(cell).extract(box).resize(w, h, { kernel: 'nearest' }).png().toBuffer();
  parts.push({ input: buf, left: i * CELL + Math.floor((CELL - w) / 2), top: Math.floor((CELL - h) / 2) });
  console.log(`  cell ${i}: content ${box.width}x${box.height} -> ${w}x${h}`);
}
await sharp({ create: { width: CELL * CELLS, height: CELL, channels: 4, background: T } })
  .composite(parts).png().toFile(SRC);
console.log(`enemy-atlas.png ${CELL * CELLS}x${CELL} rescaled to ~${FILL}px footprint`);
