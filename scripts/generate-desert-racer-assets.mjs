import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const bundleId = 'outrun';
const bundleDir = path.resolve('asset-bundles', bundleId);
const outDir = path.join(bundleDir, 'images');

const C = {
  clear: [0, 0, 0, 0],
  skyTop: [64, 152, 214, 255],
  skyMid: [88, 178, 226, 255],
  skyLow: [132, 205, 232, 255],
  cloudHi: [236, 238, 224, 255],
  cloudMid: [184, 196, 190, 255],
  cloudLow: [128, 154, 164, 255],
  sand0: [219, 165, 86, 255],
  sand1: [232, 184, 104, 255],
  sand2: [196, 132, 67, 255],
  sand3: [170, 104, 54, 255],
  sandDark: [118, 76, 48, 255],
  mountain0: [196, 139, 75, 255],
  mountain1: [158, 94, 60, 255],
  mountain2: [226, 174, 98, 255],
  cactus: [34, 118, 70, 255],
  cactusDark: [20, 73, 52, 255],
  cactusHi: [78, 153, 88, 255],
  red: [190, 34, 33, 255],
  redDark: [110, 22, 28, 255],
  redHi: [244, 88, 60, 255],
  black: [18, 20, 24, 255],
  glass: [24, 42, 58, 255],
  glassHi: [86, 118, 133, 255],
  white: [232, 226, 196, 255],
  grey: [88, 82, 75, 255],
  yellow: [230, 177, 45, 255],
  blueCar: [42, 92, 176, 255],
  greenCar: [42, 142, 80, 255],
  purpleCar: [111, 64, 150, 255],
};

const assetKeys = {
  'desert_sky_1920x420.png': 'desert.sky',
  'desert_mountains_1920x260.png': 'desert.mountains',
  'desert_far_sand_bands_1920x260.png': 'desert.farSandBands',
  'desert_road_strips.png': 'desert.roadStrips',
  'desert_sand_overlay_strips.png': 'desert.sandOverlayStrips',
  'desert_scenery_sprites.png': 'desert.scenerySprites',
  'player_red_sports_car.png': 'desert.playerRedSportsCar',
  'traffic_cars.png': 'desert.trafficCars',
  'desert_assets.json': 'desert.assetsMetadata',
};

const bayer4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function image(w, h, bg = C.clear) {
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = bg[0];
    data[i * 4 + 1] = bg[1];
    data[i * 4 + 2] = bg[2];
    data[i * 4 + 3] = bg[3];
  }
  return { w, h, data };
}

function put(img, x, y, c) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  const i = (Math.floor(y) * img.w + Math.floor(x)) * 4;
  img.data[i] = c[0];
  img.data[i + 1] = c[1];
  img.data[i + 2] = c[2];
  img.data[i + 3] = c[3];
}

function rect(img, x, y, w, h, c) {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(img.w, Math.floor(x + w));
  const y1 = Math.min(img.h, Math.floor(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) put(img, xx, yy, c);
  }
}

function ditherRect(img, x, y, w, h, a, b, threshold = 8, block = 4) {
  for (let yy = Math.floor(y); yy < y + h; yy += block) {
    for (let xx = Math.floor(x); xx < x + w; xx += block) {
      const t = bayer4[(yy / block) & 3][(xx / block) & 3];
      rect(img, xx, yy, block, block, t < threshold ? a : b);
    }
  }
}

function poly(img, pts, c) {
  const minY = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1]))));
  const maxY = Math.min(img.h - 1, Math.ceil(Math.max(...pts.map((p) => p[1]))));
  for (let y = minY; y <= maxY; y++) {
    const nodes = [];
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if ((yi < y && yj >= y) || (yj < y && yi >= y)) {
        nodes.push(Math.floor(xi + ((y - yi) / (yj - yi)) * (xj - xi)));
      }
    }
    nodes.sort((a, b) => a - b);
    for (let k = 0; k < nodes.length; k += 2) {
      for (let x = nodes[k]; x <= nodes[k + 1]; x++) put(img, x, y, c);
    }
  }
}

function line(img, x0, y0, x1, y1, c, thick = 1) {
  x0 = Math.floor(x0); y0 = Math.floor(y0); x1 = Math.floor(x1); y1 = Math.floor(y1);
  const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  while (true) {
    rect(img, x0 - Math.floor(thick / 2), y0 - Math.floor(thick / 2), thick, thick, c);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

async function save(img, name) {
  await sharp(img.data, { raw: { width: img.w, height: img.h, channels: 4 } })
    .png({ compressionLevel: 9, palette: true })
    .toFile(path.join(outDir, name));
}

function pixelCloud(img, x, y, s = 6) {
  const blocks = [
    [2, 2, 8, 3, C.cloudLow], [5, 1, 12, 4, C.cloudMid], [11, 0, 14, 5, C.cloudHi],
    [21, 2, 10, 3, C.cloudMid], [0, 4, 36, 4, C.cloudHi], [8, 8, 22, 3, C.cloudMid],
    [24, 7, 8, 2, C.cloudLow],
  ];
  for (const [bx, by, bw, bh, col] of blocks) rect(img, x + bx * s, y + by * s, bw * s, bh * s, col);
  for (let i = 0; i < 15; i++) {
    const bx = x + ((i * 17) % 34) * s;
    const by = y + (3 + ((i * 5) % 7)) * s;
    if (i % 2 === 0) rect(img, bx, by, s, s, C.cloudLow);
  }
}

function makeSky() {
  const img = image(1920, 420, C.skyTop);
  for (let y = 0; y < img.h; y += 6) {
    const t = y / img.h;
    const base = t < 0.55 ? mix(C.skyTop, C.skyMid, t / 0.55) : mix(C.skyMid, C.skyLow, (t - 0.55) / 0.45);
    rect(img, 0, y, img.w, 6, base);
  }
  pixelCloud(img, 110, 70, 5);
  pixelCloud(img, 620, 44, 4);
  pixelCloud(img, 1280, 96, 5);
  pixelCloud(img, 1600, 38, 3);
  ditherRect(img, 0, 360, img.w, 60, [139, 209, 230, 255], C.skyLow, 4, 8);
  return img;
}

function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
    Math.round(a[3] + (b[3] - a[3]) * t),
  ];
}

function makeMountains() {
  const img = image(1920, 260);
  const baseY = 230;
  const peaks = [
    [-180, baseY], [20, 82], [160, 184], [310, 48], [525, 204], [720, 72],
    [910, 190], [1070, 92], [1250, 202], [1450, 60], [1650, 186], [1850, 86], [2100, baseY],
  ];
  poly(img, peaks, C.mountain0);
  const shadowPolys = [
    [[20, 82], [160, 184], [62, baseY], [250, baseY]],
    [[310, 48], [525, 204], [395, baseY], [620, baseY]],
    [[720, 72], [910, 190], [805, baseY], [1030, baseY]],
    [[1070, 92], [1250, 202], [1138, baseY], [1350, baseY]],
    [[1450, 60], [1650, 186], [1535, baseY], [1760, baseY]],
    [[1850, 86], [2010, baseY], [1808, baseY]],
  ];
  for (const p of shadowPolys) poly(img, p, C.mountain1);
  const hiPolys = [
    [[20, 82], [-60, baseY], [78, baseY]],
    [[310, 48], [160, baseY], [370, baseY]],
    [[720, 72], [585, baseY], [780, baseY]],
    [[1070, 92], [965, baseY], [1126, baseY]],
    [[1450, 60], [1280, baseY], [1510, baseY]],
    [[1850, 86], [1690, baseY], [1885, baseY]],
  ];
  for (const p of hiPolys) poly(img, p, C.mountain2);
  for (let y = 120; y < baseY; y += 8) {
    for (let x = (y * 7) % 24; x < img.w; x += 32) {
      if (((x / 8 + y / 8) | 0) % 3 === 0) rect(img, x, y, 8, 4, C.mountain1);
    }
  }
  rect(img, 0, baseY, img.w, 6, C.sand3);
  ditherRect(img, 0, baseY + 6, img.w, 24, C.sand2, C.clear, 7, 8);
  return img;
}

function makeSandBands() {
  const img = image(1920, 260, C.clear);
  const bands = [
    [34, C.sand1], [18, C.sand0], [24, [238, 194, 112, 255]], [28, C.sand1],
    [16, C.sand2], [36, C.sand0], [20, [226, 174, 90, 255]], [42, C.sand1],
    [18, C.sand2], [24, C.sand0],
  ];
  let y = 0;
  for (const [h, col] of bands) {
    rect(img, 0, y, img.w, h, col);
    for (let x = (y * 11) % 40; x < img.w; x += 56) rect(img, x, y + h - 6, 24, 4, C.sand2);
    y += h;
  }
  while (y < img.h) {
    rect(img, 0, y, img.w, 8, y % 24 === 0 ? C.sand2 : C.sand0);
    y += 8;
  }
  ditherRect(img, 0, 0, img.w, img.h, [239, 195, 113, 255], C.sand1, 5, 8);
  return img;
}

function makeRoadStrips() {
  const img = image(960, 768);
  for (let f = 0; f < 48; f++) {
    const y = f * 16;
    const t = f / 47;
    const width = Math.round(72 + Math.pow(t, 1.5) * 850);
    const x = Math.round((960 - width) / 2);
    const road = f % 2 === 0 ? [181, 118, 65, 255] : [199, 136, 74, 255];
    rect(img, x, y, width, 16, road);
    rect(img, x, y, Math.max(2, Math.round(5 + t * 14)), 16, C.sandDark);
    rect(img, x + width - Math.max(2, Math.round(5 + t * 14)), y, Math.max(2, Math.round(5 + t * 14)), 16, C.sandDark);
    const rutW = Math.max(3, Math.round(6 + t * 26));
    const rutOffset = Math.round(width * (0.18 + t * 0.08));
    rect(img, 480 - rutOffset, y + 2, rutW, 12, [114, 74, 49, 255]);
    rect(img, 480 + rutOffset - rutW, y + 2, rutW, 12, [114, 74, 49, 255]);
    for (let i = 0; i < 18; i++) {
      const xx = x + ((i * 73 + f * 19) % Math.max(1, width));
      const yy = y + ((i * 5 + f) % 14);
      const ww = Math.max(4, Math.round(4 + t * 22));
      const col = i % 3 === 0 ? C.sandDark : i % 3 === 1 ? C.sand1 : C.sand2;
      if (xx + ww < x + width) rect(img, xx, yy, ww, 2 + Math.round(t * 3), col);
    }
    if (f > 24) {
      for (let i = 0; i < 8; i++) {
        const xx = x + ((i * 131 + f * 41) % Math.max(1, width));
        rect(img, xx, y + (i % 4) * 4, 18 + Math.round(t * 34), 4, i % 2 ? [227, 165, 87, 255] : [135, 83, 50, 255]);
      }
    }
  }
  return img;
}

function makeSandOverlay() {
  const img = image(1920, 288);
  for (let f = 0; f < 24; f++) {
    const y = f * 12;
    for (let x = 0; x < 1920; x += 8) {
      const n = (x * 13 + f * 97) % 31;
      if (n < 10) rect(img, x, y + (n % 3) * 3, 16 + (n % 4) * 8, 2, [232, 183, 103, 92]);
      if (n === 17) rect(img, x, y + 6, 40, 3, [149, 91, 49, 70]);
    }
  }
  return img;
}

function drawCactus(img, ox, oy, scale) {
  const s = scale;
  rect(img, ox + 58 * s, oy + 26 * s, 14 * s, 78 * s, C.cactus);
  rect(img, ox + 54 * s, oy + 28 * s, 4 * s, 74 * s, C.cactusDark);
  rect(img, ox + 70 * s, oy + 30 * s, 4 * s, 70 * s, C.cactusHi);
  rect(img, ox + 37 * s, oy + 52 * s, 13 * s, 34 * s, C.cactus);
  rect(img, ox + 48 * s, oy + 70 * s, 14 * s, 12 * s, C.cactus);
  rect(img, ox + 79 * s, oy + 43 * s, 13 * s, 38 * s, C.cactus);
  rect(img, ox + 70 * s, oy + 60 * s, 12 * s, 12 * s, C.cactus);
  rect(img, ox + 50 * s, oy + 104 * s, 28 * s, 8 * s, C.sandDark);
}

function drawRock(img, ox, oy, large = false) {
  const s = large ? 1.35 : 0.8;
  poly(img, [[ox + 18 * s, oy + 96 * s], [ox + 44 * s, oy + 66 * s], [ox + 88 * s, oy + 73 * s], [ox + 108 * s, oy + 102 * s]], C.grey);
  poly(img, [[ox + 44 * s, oy + 66 * s], [ox + 88 * s, oy + 73 * s], [ox + 66 * s, oy + 88 * s]], [128, 112, 88, 255]);
  rect(img, ox + 34 * s, oy + 93 * s, 58 * s, 8 * s, [54, 48, 44, 255]);
}

function drawCar(img, ox, oy, w, h, body, lean = 0) {
  const cx = ox + w / 2 + lean;
  poly(img, [[cx - w * 0.28, oy + h * 0.30], [cx + w * 0.28, oy + h * 0.30], [cx + w * 0.43, oy + h * 0.64], [cx + w * 0.36, oy + h * 0.86], [cx - w * 0.36, oy + h * 0.86], [cx - w * 0.43, oy + h * 0.64]], body);
  poly(img, [[cx - w * 0.18, oy + h * 0.12], [cx + w * 0.18, oy + h * 0.12], [cx + w * 0.28, oy + h * 0.35], [cx - w * 0.28, oy + h * 0.35]], mix(body, C.black, 0.25));
  rect(img, cx - w * 0.19, oy + h * 0.18, w * 0.38, h * 0.16, C.glass);
  rect(img, cx - w * 0.15, oy + h * 0.20, w * 0.12, h * 0.04, C.glassHi);
  rect(img, cx - w * 0.46, oy + h * 0.66, w * 0.16, h * 0.25, C.black);
  rect(img, cx + w * 0.30, oy + h * 0.66, w * 0.16, h * 0.25, C.black);
  rect(img, cx - w * 0.32, oy + h * 0.48, w * 0.18, h * 0.07, C.white);
  rect(img, cx + w * 0.14, oy + h * 0.48, w * 0.18, h * 0.07, C.white);
  rect(img, cx - w * 0.25, oy + h * 0.74, w * 0.50, h * 0.08, mix(body, C.black, 0.35));
  rect(img, cx - w * 0.35, oy + h * 0.38, w * 0.16, h * 0.05, mix(body, C.white, 0.35));
  rect(img, cx + w * 0.18, oy + h * 0.39, w * 0.13, h * 0.05, mix(body, C.white, 0.25));
}

function makeScenery() {
  const img = image(1024, 512);
  for (let f = 0; f < 16; f++) {
    const ox = (f % 8) * 128;
    const oy = Math.floor(f / 8) * 128;
    switch (f) {
      case 0: drawCactus(img, ox + 28, oy + 22, 0.55); break;
      case 1: drawCactus(img, ox + 18, oy + 8, 0.75); break;
      case 2: drawCactus(img, ox + 6, oy - 8, 1.0); break;
      case 3: drawRock(img, ox + 20, oy + 28, false); break;
      case 4: drawRock(img, ox - 2, oy - 4, true); break;
      case 5:
        for (let a = 0; a < 8; a++) line(img, ox + 64, oy + 82, ox + 64 + Math.cos(a * Math.PI / 4) * 34, oy + 82 + Math.sin(a * Math.PI / 4) * 28, C.sandDark, 3);
        rect(img, ox + 34, oy + 108, 60, 7, C.sandDark);
        break;
      case 6:
        for (let a = 0; a < 10; a++) line(img, ox + 64, oy + 100, ox + 22 + a * 9, oy + 56 + ((a * 13) % 20), a % 2 ? C.sandDark : C.sand3, 4);
        rect(img, ox + 34, oy + 106, 60, 8, C.sandDark);
        break;
      case 7:
        rect(img, ox + 58, oy + 46, 10, 66, C.sandDark); rect(img, ox + 28, oy + 30, 76, 34, [126, 76, 42, 255]); rect(img, ox + 34, oy + 36, 64, 8, C.sand1); rect(img, ox + 34, oy + 49, 42, 6, C.sand1); break;
      case 8:
        line(img, ox + 66, oy + 112, ox + 58, oy + 28, C.sandDark, 9); line(img, ox + 60, oy + 58, ox + 28, oy + 34, C.sandDark, 6); line(img, ox + 62, oy + 70, ox + 95, oy + 45, C.sandDark, 5); line(img, ox + 59, oy + 42, ox + 78, oy + 18, C.sandDark, 5); break;
      case 9:
        rect(img, ox + 35, oy + 78, 34, 24, C.white); rect(img, ox + 43, oy + 84, 7, 8, C.black); rect(img, ox + 58, oy + 84, 7, 8, C.black); line(img, ox + 74, oy + 104, ox + 106, oy + 86, C.white, 6); line(img, ox + 78, oy + 88, ox + 106, oy + 108, C.white, 5); break;
      case 10: rect(img, ox + 61, oy + 58, 8, 38, [44, 72, 62, 180]); rect(img, ox + 48, oy + 70, 13, 7, [44, 72, 62, 180]); rect(img, ox + 76, oy + 66, 12, 7, [44, 72, 62, 180]); break;
      case 11: poly(img, [[ox + 28, oy + 92], [ox + 55, oy + 72], [ox + 96, oy + 96]], [94, 77, 62, 165]); break;
      case 12:
        ditherRect(img, ox + 20, oy + 58, 88, 34, [226, 181, 113, 125], C.clear, 7, 6); ditherRect(img, ox + 42, oy + 42, 50, 24, [239, 204, 141, 105], C.clear, 6, 6); break;
      case 13:
        rect(img, ox + 58, oy + 42, 12, 70, C.sandDark); rect(img, ox + 45, oy + 32, 38, 26, C.white); rect(img, ox + 49, oy + 36, 30, 6, C.red); rect(img, ox + 49, oy + 48, 30, 6, C.red); break;
      case 14: drawCar(img, ox + 28, oy + 36, 72, 72, C.yellow, 0); break;
      case 15: drawCar(img, ox + 18, oy + 16, 96, 100, C.blueCar, 0); break;
    }
  }
  return img;
}

function makePlayer() {
  const img = image(576, 168);
  drawCar(img, 18, 6, 156, 156, C.red, -10);
  drawCar(img, 210, 6, 156, 156, C.red, 0);
  drawCar(img, 402, 6, 156, 156, C.red, 10);
  return img;
}

function makeTraffic() {
  const img = image(512, 128);
  drawCar(img, 24, 28, 80, 84, C.yellow, 0);
  drawCar(img, 150, 26, 84, 86, C.blueCar, -4);
  drawCar(img, 276, 30, 80, 82, C.greenCar, 4);
  drawCar(img, 398, 24, 88, 88, C.purpleCar, 0);
  return img;
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const assets = [
    ['desert_sky_1920x420.png', makeSky(), 1920, 420, 1, 1, 1, 'Opaque top-of-screen Amiga-style desert sky backdrop with chunky clouds.'],
    ['desert_mountains_1920x260.png', makeMountains(), 1920, 260, 1, 1, 1, 'Transparent tan mountain horizon layer for pseudo-3D desert stage.'],
    ['desert_far_sand_bands_1920x260.png', makeSandBands(), 1920, 260, 1, 1, 1, 'Far flat desert floor bands behind the road, no road baked in.'],
    ['desert_road_strips.png', makeRoadStrips(), 960, 16, 1, 48, 48, '48 straight transparent dusty road-strip frames, farthest at frame 0 and nearest at frame 47.'],
    ['desert_sand_overlay_strips.png', makeSandOverlay(), 1920, 12, 1, 24, 24, '24 transparent horizontal sand/dust motion overlay strips.'],
    ['desert_scenery_sprites.png', makeScenery(), 128, 128, 8, 2, 16, '16 desert scenery and traffic sprites in 8x2 layout.'],
    ['player_red_sports_car.png', makePlayer(), 192, 168, 3, 1, 3, 'Rear-view red sports car player sheet: leaning left, straight, leaning right.'],
    ['traffic_cars.png', makeTraffic(), 128, 128, 4, 1, 4, 'Four small rear-view/side-rear traffic cars, no logos.'],
  ];
  for (const [name, img] of assets) await save(img, name);
  const metadata = assets.map(([filename, , frameWidth, frameHeight, columns, rows, frameCount, purpose]) => ({
    filename,
    frameWidth,
    frameHeight,
    columns,
    rows,
    frameCount,
    purpose,
  }));
  await fs.writeFile(path.join(outDir, 'desert_assets.json'), `${JSON.stringify(metadata, null, 2)}\n`);
  await updateBundleManifest([...assets.map(([filename]) => filename), 'desert_assets.json']);
  console.log(`Wrote ${assets.length} PNGs and desert_assets.json to ${outDir}`);
}

async function updateBundleManifest(fileNames) {
  const manifestPath = path.join(bundleDir, 'asset-bundle.json');
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  const existing = Array.isArray(manifest.assets) ? manifest.assets : [];
  const generatedKeys = new Set(fileNames.map((fileName) => assetKeys[fileName]));
  const generatedFileNames = new Set(fileNames.map((fileName) => `images/${fileName}`));
  manifest.assets = existing.filter((asset) => !generatedKeys.has(asset.key) && !generatedFileNames.has(asset.fileName));
  for (const fileName of fileNames) {
    manifest.assets.push({
      key: assetKeys[fileName],
      url: `/asset-bundles/${bundleId}/images/${fileName}`,
      fileName: `images/${fileName}`,
      required: false,
    });
  }
  await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
