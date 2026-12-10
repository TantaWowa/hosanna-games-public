// Repack top-view cars from the Kenney Racing Pack (CC0) into Micro Racer's
// cars-15deg.png. Target grid: 1536x256 = 24 rotation frames (cols) x 4 colour
// rows, each 64x64. getCarFrame: column = round(angleDeg/15), row = CAR_VARIANT_ROW.
// Engine heading: forward=(cos,sin) with y-down, so angle 0 = pointing right.
// Source cars point up (north), so frame c (angle=c*15) = source rotated c*15+90.
// The engine has no green variant, so the purple row is Kenney's blue car
// hue-rotated toward violet (#a78bfa).
// Run: node scripts/repack-micro-racer.mjs
import sharp from 'sharp';

const CARS_DIR = 'art-src/extracted/kenney-racing-pack/PNG/Cars';
const OUT = 'asset-bundles/micro-racer/images';
const T = { r: 0, g: 0, b: 0, alpha: 0 };
const FRAMES = 24;

// engine colour rows: 0 #ef4444 red, 1 #facc15 yellow, 2 #38bdf8 blue, 3 #a78bfa purple
const CARS = [
  { file: 'car_red_1.png' },
  { file: 'car_yellow_1.png' },
  { file: 'car_blue_1.png' },
  { file: 'car_blue_1.png', hue: 50 }, // blue -> violet
];

async function loadCar({ file, hue }) {
  let img = sharp(`${CARS_DIR}/${file}`);
  if (hue) img = sharp(await img.modulate({ hue }).png().toBuffer());
  return img.resize(44, 44, { fit: 'inside', kernel: 'lanczos3', background: T }).png().toBuffer();
}

async function frameAt(carBuf, angle) {
  const rot = await sharp(carBuf).rotate(angle, { background: T }).png().toBuffer();
  const m = await sharp(rot).metadata();
  const left = Math.round((64 - m.width) / 2);
  const top = Math.round((64 - m.height) / 2);
  return sharp({ create: { width: 64, height: 64, channels: 4, background: T } })
    .composite([{ input: rot, left: Math.max(0, left), top: Math.max(0, top) }]).png().toBuffer();
}

async function build() {
  const comps = [];
  for (let row = 0; row < CARS.length; row++) {
    const car = await loadCar(CARS[row]);
    for (let c = 0; c < FRAMES; c++) {
      const frame = await frameAt(car, c * 15 + 90);
      comps.push({ input: frame, left: c * 64, top: row * 64 });
    }
  }
  await sharp({ create: { width: FRAMES * 64, height: 4 * 64, channels: 4, background: T } })
    .composite(comps).png().toFile(`${OUT}/cars-15deg.png`);
  console.log('cars-15deg.png 1536x256 (24 frames x 4 colours, Kenney Racing Pack)');
}

await build();
console.log('done');
