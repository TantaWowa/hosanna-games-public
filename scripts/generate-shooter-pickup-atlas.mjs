// Generates the vertical shooter pickup atlas: coins, ammo/charge crates,
// power-up capsules, and the missile projectile, laid out on a 48px grid.
// Frame ids and order must match PICKUP_ATLAS_FRAMES in the level scene.
//
//   node scripts/generate-shooter-pickup-atlas.mjs
//
// After regenerating, invalidate the IndexedDB cachefs (or bump the bundle
// version) so the web sim reloads the new atlas — see the asset-swap cachefs
// note in project memory.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const CELL = 48;
const outDir = path.resolve('asset-bundles/native-shoot-em-up/images');
const outFile = path.join(outDir, 'pickup-atlas.png');

// [id, drawBody(cx, cy)] — order defines the atlas column (x = i * CELL).
const frames = [
  ['coin', coin('#fde047', '#ca8a04', 12)],
  ['coin-big', coin('#fef08a', '#b45309', 16)],
  ['pickup-missile', crate('#f97316', missileGlyph())],
  ['pickup-laser', crate('#22d3ee', laserGlyph())],
  ['pickup-rapid', capsule('#a3e635', 'RF')],
  ['pickup-wide', capsule('#c084fc', 'W')],
  ['missile', missileBody()],
  ['pickup-speed', capsule('#38bdf8', 'SP')],
  ['pickup-triple', capsule('#c084fc', 'x3')],
];

const width = frames.length * CELL;
const height = CELL;
let cells = '';
frames.forEach(([, body], i) => {
  cells += `<g transform="translate(${i * CELL},0)">${body}</g>`;
});
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${cells}</svg>`;

await fs.mkdir(outDir, { recursive: true });
await sharp(Buffer.from(svg)).png().toFile(outFile);
console.log(`generated ${outFile} ${width}x${height} (${frames.length} frames: ${frames.map(([id]) => id).join(', ')})`);

function coin(fill, edge, radius) {
  const cx = CELL / 2;
  return `
    <circle cx="${cx}" cy="${cx}" r="${radius}" fill="${edge}"/>
    <circle cx="${cx}" cy="${cx}" r="${radius - 3}" fill="${fill}"/>
    <text x="${cx}" y="${cx + 6}" font-family="Arial" font-size="18" font-weight="bold" fill="${edge}" text-anchor="middle">$</text>`;
}

function crate(fill, glyph) {
  return `
    <rect x="9" y="9" width="30" height="30" rx="6" fill="${fill}"/>
    <rect x="9" y="9" width="30" height="30" rx="6" fill="none" stroke="#0f172a" stroke-width="2" opacity="0.5"/>
    ${glyph}`;
}

function missileGlyph() {
  return `<path d="M24 15 l5 10 h-10 z" fill="#0f172a"/><rect x="22" y="24" width="4" height="10" fill="#0f172a"/>`;
}

function laserGlyph() {
  return `<rect x="22" y="14" width="4" height="20" fill="#0f172a"/><circle cx="24" cy="14" r="4" fill="#0f172a"/>`;
}

function capsule(fill, label) {
  const cx = CELL / 2;
  return `
    <rect x="10" y="16" width="28" height="16" rx="8" fill="${fill}"/>
    <rect x="10" y="16" width="28" height="16" rx="8" fill="none" stroke="#0f172a" stroke-width="2" opacity="0.4"/>
    <text x="${cx}" y="${cx + 4}" font-family="Arial" font-size="11" font-weight="bold" fill="#0f172a" text-anchor="middle">${label}</text>`;
}

function missileBody() {
  const cx = CELL / 2;
  return `
    <path d="M${cx} 8 l7 14 v14 h-14 v-14 z" fill="#e2e8f0"/>
    <path d="M${cx} 8 l7 14 h-14 z" fill="#f87171"/>
    <rect x="${cx - 7}" y="34" width="5" height="8" fill="#fb923c"/>
    <rect x="${cx + 2}" y="34" width="5" height="8" fill="#fb923c"/>`;
}
