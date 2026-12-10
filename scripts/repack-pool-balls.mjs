// Upscale the pool ball sheet 1.5x so balls read better against the table.
// Source: 16 frames of 32x32 (512x32), solid ball circle 25px centered at 16,16.
// Output: 16 frames of 48x48 (768x48), ball circle 37.5px — PoolGameController's
// BALL_FRAME_SIZE/BALL_RADIUS must match (48 / 18.75).
// Run: node scripts/repack-pool-balls.mjs
import sharp from 'sharp';

const SHEET = 'asset-bundles/pool/images/balls.png';

const src = sharp(SHEET);
const { width, height } = await src.metadata();
if (width !== 512 || height !== 32) {
  throw new Error(`Expected 512x32 sheet, got ${width}x${height} — already repacked?`);
}
const out = await src.resize(768, 48, { kernel: 'lanczos3' }).png().toBuffer();
await sharp(out).toFile(SHEET);
console.log('balls.png repacked to 768x48 (16 frames of 48x48)');
