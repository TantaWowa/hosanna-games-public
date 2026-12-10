import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'asset-bundles/core');
const SCREENSHOT_DIR = path.join(OUT, 'menu/screenshots');
const LOGO_DIR = path.join(OUT, 'menu/logos');

const games = [
  ['native-shoot-em-up', 'NATIVE SHOOT-EM-UP', ['#06121f', '#38bdf8', '#f97316', '#facc15']],
  ['parallax-tilemap', 'PARALLAX TILEMAP', ['#1d4ed8', '#93c5fd', '#22c55e', '#14532d']],
  ['hosanario', 'HOSANARIO', ['#38bdf8', '#22c55e', '#facc15', '#ef4444']],
  ['hosanna-blaster', 'HOSANNA BLASTER', ['#0f172a', '#f97316', '#facc15', '#a855f7']],
  ['hosantris', 'HOSANTRIS', ['#020617', '#22d3ee', '#a855f7', '#facc15']],
  ['rampage-city', 'RAMPAGE CITY', ['#14532d', '#22c55e', '#38bdf8', '#ef4444']],
  ['mini-golf', 'MINI GOLF', ['#166534', '#86efac', '#38bdf8', '#facc15']],
  ['micro-racer', 'MICRO RACER', ['#1e293b', '#f97316', '#22d3ee', '#facc15']],
  ['police-chase', 'GETAWAY CITY', ['#111827', '#ef4444', '#3b82f6', '#f8fafc']],
  ['outrun', 'HOSANNA RUN', ['#0f172a', '#fb7185', '#facc15', '#38bdf8']],
  ['swing-tennis', 'SWING TENNIS', ['#166534', '#22c55e', '#f8fafc', '#facc15']],
  ['pool', 'POOL', ['#064e3b', '#22c55e', '#f8fafc', '#ef4444']],
  ['diagnostic-particles', 'PARTICLE RIG', ['#020617', '#38bdf8', '#facc15', '#f8fafc']],
  ['diagnostic-colliders', 'COLLIDER RIG', ['#111827', '#22c55e', '#fb7185', '#f8fafc']],
  ['diagnostic-text', 'TEXT RIG', ['#111827', '#f8fafc', '#38bdf8', '#cbd5e1']],
  ['diagnostic-text-effects', 'TEXT EFFECTS', ['#111827', '#facc15', '#fb7185', '#38bdf8']],
  ['diagnostic-tilemap', 'TILEMAP RIG', ['#14532d', '#22c55e', '#38bdf8', '#f8fafc']],
];

const font = {
  'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  'C': ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  'D': ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  'F': ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  'G': ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  'I': ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  'J': ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  'K': ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  'N': ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  'P': ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  'Q': ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  'V': ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  'W': ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  'X': ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  'Y': ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  'Z': ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['10010', '10010', '10010', '11111', '00010', '00010', '00010'],
  '5': ['11111', '10000', '10000', '11110', '00001', '00001', '11110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
fs.mkdirSync(LOGO_DIR, { recursive: true });

// CLI: optional game-id filter (positional) and `--logos-only` flag. Used to
// refresh a single game's wordmark (e.g. a rename) without regenerating the
// procedural screenshots, which are otherwise replaced by real gameplay
// captures via scripts/capture-menu-art.mjs.
const cliArgs = process.argv.slice(2);
const logosOnly = cliArgs.includes('--logos-only');
const selected = cliArgs.filter((arg) => !arg.startsWith('--'));
const selectionSet = selected.length ? new Set(selected) : null;

for (let i = 0; i < games.length; i++) {
  const [id, title, palette] = games[i];
  if (selectionSet && !selectionSet.has(id)) continue;
  if (!logosOnly) {
    writePng(path.join(SCREENSHOT_DIR, `${id}.png`), createScreenshot(id, title, palette, i));
  }
  writePng(path.join(LOGO_DIR, `${id}.png`), createLogo(title, palette));
}

// A targeted run (specific ids) leaves the shared app.config/asset-bundle
// manifests alone — they key off ids only, which never change on a rename.
if (!selectionSet) {
fs.writeFileSync(path.join(OUT, 'app.config.json'), JSON.stringify({
  '$schema': '../hosanna-style-schema.json',
  rows: {},
  translations: {
    en: {},
  },
  cells: {},
  theme: {
    colors: {},
    fonts: {},
  },
  controls: {},
  'game.example.core': {
    assetBundleId: 'core',
    title: 'Game Menu Core',
  },
}, null, 2) + '\n');

const assets = [];
for (const [id] of games) {
  assets.push({
    key: `menu.screenshot.${id}`,
    url: `/asset-bundles/core/menu/screenshots/${id}.png`,
    fileName: `menu/screenshots/${id}.png`,
    required: true,
  });
  assets.push({
    key: `menu.logo.${id}`,
    url: `/asset-bundles/core/menu/logos/${id}.png`,
    fileName: `menu/logos/${id}.png`,
    required: true,
  });
}
fs.writeFileSync(path.join(OUT, 'asset-bundle.json'), JSON.stringify({
  bundleId: 'core',
  appConfig: '/asset-bundles/core/app.config.json',
  assets,
}, null, 2) + '\n');
}

function createImage(width, height, color) {
  const rgba = parseColor(color);
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = rgba[0];
    data[i * 4 + 1] = rgba[1];
    data[i * 4 + 2] = rgba[2];
    data[i * 4 + 3] = rgba[3];
  }
  return { width, height, data };
}

function createScreenshot(id, title, palette, index) {
  const image = createImage(640, 360, palette[0]);
  rect(image, 0, 0, 640, 80, shade(palette[1], -45));
  rect(image, 0, 286, 640, 74, shade(palette[0], 35));
  for (let i = 0; i < 18; i++) {
    const x = (i * 71 + index * 29) % 660 - 20;
    const y = 102 + ((i * 37 + index * 11) % 154);
    rect(image, x, y, 86 + (i % 4) * 18, 26 + (i % 3) * 16, blend(palette[1], palette[0], 0.42 + (i % 3) * 0.14));
  }
  if (id.indexOf('racer') >= 0 || id === 'outrun') {
    rect(image, 170, 76, 300, 284, '#374151');
    rect(image, 306, 76, 24, 284, '#f8fafc');
    rect(image, 260, 250, 98, 52, palette[2]);
    rect(image, 278, 258, 62, 18, '#dbeafe');
  } else if (id.indexOf('text') >= 0) {
    drawText(image, title, 72, 138, 7, palette[2]);
    drawText(image, 'ABC 123', 170, 224, 5, '#f8fafc');
  } else if (id.indexOf('particle') >= 0) {
    for (let i = 0; i < 48; i++) {
      rect(image, 304 + Math.cos(i) * (20 + i * 3), 174 + Math.sin(i * 1.7) * (18 + i), 7, 7, i % 2 === 0 ? palette[2] : palette[3]);
    }
  } else {
    rect(image, 270, 170, 96, 76, palette[2]);
    rect(image, 292, 190, 14, 14, '#020617');
    rect(image, 330, 190, 14, 14, '#020617');
    rect(image, 286, 250, 18, 34, palette[3]);
    rect(image, 332, 250, 18, 34, palette[3]);
  }
  drawText(image, title, 32, 28, 4, '#ffffff');
  return image;
}

function createLogo(title, palette) {
  const image = createImage(420, 120, '#00000000');
  rect(image, 0, 0, 420, 120, shade(palette[0], 12));
  rect(image, 8, 8, 404, 104, '#020617');
  rect(image, 14, 14, 392, 6, palette[1]);
  const scale = title.length > 14 ? 3 : 4;
  drawText(image, title, 26, 42, scale, palette[2]);
  return image;
}

function drawText(image, value, x, y, scale, color) {
  const rgba = parseColor(color);
  let cursor = x;
  const text = value.toUpperCase();
  for (let i = 0; i < text.length; i++) {
    const glyph = font[text[i]] || font[' '];
    for (let gy = 0; gy < glyph.length; gy++) {
      for (let gx = 0; gx < glyph[gy].length; gx++) {
        if (glyph[gy][gx] === '1') {
          rectRgba(image, cursor + gx * scale, y + gy * scale, scale, scale, rgba);
        }
      }
    }
    cursor += 6 * scale;
  }
}

function rect(image, x, y, width, height, color) {
  rectRgba(image, x, y, width, height, parseColor(color));
}

function rectRgba(image, x, y, width, height, rgba) {
  const startX = Math.max(0, Math.floor(x));
  const startY = Math.max(0, Math.floor(y));
  const endX = Math.min(image.width, Math.ceil(x + width));
  const endY = Math.min(image.height, Math.ceil(y + height));
  for (let yy = startY; yy < endY; yy++) {
    for (let xx = startX; xx < endX; xx++) {
      const offset = (yy * image.width + xx) * 4;
      image.data[offset] = rgba[0];
      image.data[offset + 1] = rgba[1];
      image.data[offset + 2] = rgba[2];
      image.data[offset + 3] = rgba[3];
    }
  }
}

function writePng(file, image) {
  const rows = [];
  for (let y = 0; y < image.height; y++) {
    rows.push(Buffer.from([0]));
    rows.push(image.data.subarray(y * image.width * 4, (y + 1) * image.width * 4));
  }
  const raw = Buffer.concat(rows);
  const chunks = [
    chunk('IHDR', Buffer.concat([u32(image.width), u32(image.height), Buffer.from([8, 6, 0, 0, 0])])),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ];
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ...chunks]));
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type);
  return Buffer.concat([u32(data.length), typeBuffer, data, u32(crc32(Buffer.concat([typeBuffer, data])) >>> 0)]);
}

function u32(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32BE(value >>> 0, 0);
  return buffer;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function parseColor(color) {
  if (color.length === 9) {
    return [
      Number.parseInt(color.slice(1, 3), 16),
      Number.parseInt(color.slice(3, 5), 16),
      Number.parseInt(color.slice(5, 7), 16),
      Number.parseInt(color.slice(7, 9), 16),
    ];
  }
  return [
    Number.parseInt(color.slice(1, 3), 16),
    Number.parseInt(color.slice(3, 5), 16),
    Number.parseInt(color.slice(5, 7), 16),
    255,
  ];
}

function shade(color, amount) {
  const rgba = parseColor(color);
  return rgbaToHex([
    clamp(rgba[0] + amount),
    clamp(rgba[1] + amount),
    clamp(rgba[2] + amount),
    rgba[3],
  ]);
}

function blend(a, b, t) {
  const ca = parseColor(a);
  const cb = parseColor(b);
  return rgbaToHex([
    clamp(ca[0] * t + cb[0] * (1 - t)),
    clamp(ca[1] * t + cb[1] * (1 - t)),
    clamp(ca[2] * t + cb[2] * (1 - t)),
    255,
  ]);
}

function rgbaToHex(rgba) {
  return '#' + rgba.map((value) => clamp(value).toString(16).padStart(2, '0')).join('');
}

function clamp(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}
