// Repack Foozle "Void" (CC0) art into the Vertical Shooter engine assets.
// Sources: art-src/extracted/Foozle_2DS0011_Void_MainShip (player, projectiles)
// and Foozle_2DS0012_Void_FleetPack_1 (Kla'ed enemy fleet).
// Engine targets (NativeShootEmUpAssets):
//   ship.png        96x128 single frame (player)
//   projectile.png  12x42 single frame
//   enemy-atlas.png 512x128 = 4 frames of 128x128 ('enemy-variant-0..3')
// Run: node scripts/repack-shooter.mjs
import sharp from 'sharp';

const MAIN = 'art-src/extracted/Foozle_2DS0011_Void_MainShip/Foozle_2DS0011_Void_MainShip';
const FLEET1 = 'art-src/extracted/Foozle_2DS0012_Void_FleetPack_1/Foozle_2DS0012_Void_EnemyFleet_1';
const OUT = 'asset-bundles/native-shoot-em-up/images';
const T = { r: 0, g: 0, b: 0, alpha: 0 };

async function buildShip() {
  // Hull (48x48) over the base engine (48x48) with an idle flame frame
  // (144x48 strip, frame 0). Stack, x2 nearest, centre in 96x128.
  const hull = `${MAIN}/Main Ship/Main Ship - Bases/PNGs/Main Ship - Base - Full health.png`;
  const engine = `${MAIN}/Main Ship/Main Ship - Engines/PNGs/Main Ship - Engines - Base Engine.png`;
  const flameStrip = `${MAIN}/Main Ship/Main Ship - Engine Effects/PNGs/Main Ship - Engines - Base Engine - Idle.png`;
  // Foozle layers are all 48x48 aligned to the same origin — composite at 0,0.
  const flame = await sharp(flameStrip).extract({ left: 0, top: 0, width: 48, height: 48 }).png().toBuffer();
  const composed = await sharp({ create: { width: 48, height: 48, channels: 4, background: T } })
    .composite([
      { input: flame, left: 0, top: 0 },
      { input: await sharp(engine).png().toBuffer(), left: 0, top: 0 },
      { input: await sharp(hull).png().toBuffer(), left: 0, top: 0 },
    ]).png().toBuffer();
  const scaled = await sharp(composed).resize(96, 96, { kernel: 'nearest' }).png().toBuffer();
  await sharp({ create: { width: 96, height: 128, channels: 4, background: T } })
    .composite([{ input: scaled, left: 0, top: 16 }]).png().toFile(`${OUT}/ship.png`);
  console.log('ship.png 96x128');
}

async function buildProjectile() {
  // Zapper bolt: 256x32 strip of 8 frames (32x32), pointing up. Frame 0,
  // content is a slim vertical bolt — crop centre 12px wide, fit 12x42.
  const strip = `${MAIN}/Main ship weapons/PNGs/Main ship weapon - Projectile - Zapper.png`;
  const frame = await sharp(strip).extract({ left: 0, top: 0, width: 32, height: 32 }).png().toBuffer();
  const bolt = await sharp(frame).extract({ left: 10, top: 0, width: 12, height: 32 })
    .resize(12, 32, { kernel: 'nearest' }).png().toBuffer();
  await sharp({ create: { width: 12, height: 42, channels: 4, background: T } })
    .composite([{ input: bolt, left: 0, top: 5 }]).png().toFile(`${OUT}/projectile.png`);
  console.log('projectile.png 12x42');
}

/** Opaque bounding box of a PNG buffer (alpha > 16). */
async function contentBBox(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = info.width, minY = info.height, maxX = -1, maxY = -1;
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

async function buildEnemies() {
  // Four Kla'ed ships as the 4 enemy variants. The base sprites point up
  // (engine's enemies fly downward -> rotate 180) and only occupy ~40-60% of
  // their source frames, which made them render half-size in-game. So:
  // content-crop each ship to its opaque bbox and scale it (nearest,
  // aspect-preserving) to fill the 128px frame with a small margin, centred.
  const ships = ['Fighter', 'Scout', 'Bomber', 'Frigate'];
  const FILL = 120;
  const parts = [];
  for (let i = 0; i < ships.length; i++) {
    const file = `${FLEET1}/Kla'ed/Base/PNGs/Kla'ed - ${ships[i]} - Base.png`;
    const rotated = await sharp(file).rotate(180).png().toBuffer();
    const box = await contentBBox(rotated);
    const scale = Math.min(FILL / box.width, FILL / box.height);
    const w = Math.round(box.width * scale);
    const h = Math.round(box.height * scale);
    const buf = await sharp(rotated).extract(box).resize(w, h, { kernel: 'nearest' }).png().toBuffer();
    parts.push({ input: buf, left: i * 128 + Math.floor((128 - w) / 2), top: Math.floor((128 - h) / 2) });
    console.log(`  ${ships[i]}: content ${box.width}x${box.height} -> ${w}x${h}`);
  }
  await sharp({ create: { width: 512, height: 128, channels: 4, background: T } })
    .composite(parts).png().toFile(`${OUT}/enemy-atlas.png`);
  console.log('enemy-atlas.png 512x128 (Fighter/Scout/Bomber/Frigate)');
}

await buildShip();
await buildProjectile();
await buildEnemies();
console.log('done');
