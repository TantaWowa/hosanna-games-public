// Repack Getaway City's car rotation sheet (cars-15deg.png). Target grid:
// 1536x384 = 24 rotation frames (cols) x 6 rows, each 64x64.
// Rows: 0 player (Kenney red), 1 police siren-red, 2 police siren-blue,
// 3-5 traffic (Kenney yellow/green/black). Police art is overcrafted's OGA
// "top down pixel police car" (OGA-BY 3.0 — credit in shipped builds); the
// red/blue variants become the light-bar flash by alternating rows.
// Engine heading: forward=(cos,sin) with y-down, so angle 0 = pointing right.
// Source cars point up (north), so frame c (angle=c*15) = source rotated c*15+90.
// Run: node scripts/repack-police-chase.mjs
import sharp from 'sharp';

const KENNEY_CARS = 'art-src/extracted/kenney-racing-pack/PNG/Cars';
const POLICE_DIR = 'art-src/extracted/oga-police-car';
const OUT = 'asset-bundles/police-chase/images';
const T = { r: 0, g: 0, b: 0, alpha: 0 };
const FRAMES = 24;

const CARS = [
  { file: `${KENNEY_CARS}/car_red_1.png` },
  { file: `${POLICE_DIR}/police-car-siren-red.png`, trim: true },
  { file: `${POLICE_DIR}/police-car-siren-blue.png`, trim: true },
  { file: `${KENNEY_CARS}/car_yellow_1.png` },
  { file: `${KENNEY_CARS}/car_green_1.png` },
  { file: `${KENNEY_CARS}/car_black_1.png` },
];

async function loadCar({ file, trim }) {
  let img = sharp(file);
  if (trim) {
    // The OGA police sprites sit inside a padded 96x96 canvas.
    img = sharp(await img.trim().png().toBuffer());
  }
  return img.resize(44, 44, { fit: 'inside', kernel: 'nearest', background: T }).png().toBuffer();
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
  await sharp({ create: { width: FRAMES * 64, height: CARS.length * 64, channels: 4, background: T } })
    .composite(comps).png().toFile(`${OUT}/cars-15deg.png`);
  console.log(`cars-15deg.png ${FRAMES * 64}x${CARS.length * 64} (24 frames x ${CARS.length} rows)`);
}

await build();
console.log('done');
