// Regenerates the vertical shooter's side-rock strips (300x1080, alpha) as
// layered space-canyon walls: three jagged depth layers with gradients, a lit
// rim facing the play area, craters, and embedded glow crystals. Deterministic
// via a seeded RNG so re-runs are stable.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const WIDTH = 300;
const HEIGHT = 1080;
const outDir = path.resolve('asset-bundles/native-shoot-em-up/images');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Jagged vertical boundary: x distance from the screen edge at each y.
function jaggedEdge(rng, base, amplitude, step) {
  const points = [];
  for (let y = -24; y <= HEIGHT + 24; y += step) {
    const spike = rng() < 0.22 ? amplitude * (0.6 + rng() * 0.7) : 0;
    points.push([base + (rng() - 0.5) * amplitude + spike, y]);
  }
  return points;
}

// Polygon hugging the left edge with a jagged right boundary.
function layerPath(points) {
  let d = `M 0 ${-24} `;
  for (const [x, y] of points) d += `L ${x.toFixed(1)} ${y} `;
  d += `L 0 ${HEIGHT + 24} Z`;
  return d;
}

function craters(rng, points, count) {
  let out = '';
  for (let i = 0; i < count; i++) {
    const idx = Math.floor(rng() * points.length);
    const [edgeX, y] = points[idx];
    const cx = Math.max(14, edgeX * (0.25 + rng() * 0.5));
    const cy = y + (rng() - 0.5) * 30;
    const r = 7 + rng() * 16;
    out += `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${r.toFixed(1)}" ry="${(r * 0.72).toFixed(1)}" fill="#0a0f1f" opacity="0.55"/>`;
    out += `<ellipse cx="${cx.toFixed(1)}" cy="${(cy - r * 0.28).toFixed(1)}" rx="${(r * 0.85).toFixed(1)}" ry="${(r * 0.3).toFixed(1)}" fill="#46598a" opacity="0.35"/>`;
  }
  return out;
}

function crystals(rng, points, count) {
  let out = '';
  for (let i = 0; i < count; i++) {
    const idx = Math.floor(rng() * points.length);
    const [edgeX, y] = points[idx];
    const cx = Math.max(20, edgeX - 14 - rng() * 26);
    const h = 16 + rng() * 22;
    const w = h * 0.42;
    out += `<path d="M ${cx} ${y} l ${w / 2} ${h * 0.35} l 0 ${h * 0.45} l ${-w / 2} ${h * 0.2} l ${-w / 2} ${-h * 0.2} l 0 ${-h * 0.45} Z" fill="url(#crystal)" opacity="${(0.5 + rng() * 0.4).toFixed(2)}"/>`;
  }
  return out;
}

function rockSvg(seed) {
  const rng = mulberry32(seed);
  const back = jaggedEdge(rng, 235, 60, 64);
  const mid = jaggedEdge(rng, 170, 70, 48);
  const front = jaggedEdge(rng, 105, 64, 38);
  const frontPath = layerPath(front);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <linearGradient id="backRock" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#131a30"/>
      <stop offset="1" stop-color="#0a1022" stop-opacity="0.85"/>
    </linearGradient>
    <linearGradient id="midRock" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#222f52"/>
      <stop offset="1" stop-color="#141d38"/>
    </linearGradient>
    <linearGradient id="frontRock" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#3b4d7d"/>
      <stop offset="0.55" stop-color="#2a3a63"/>
      <stop offset="1" stop-color="#1b2747"/>
    </linearGradient>
    <linearGradient id="crystal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#9be8ff"/>
      <stop offset="1" stop-color="#2f7fd1"/>
    </linearGradient>
    <filter id="rimGlow" x="-40%" y="-5%" width="180%" height="110%">
      <feGaussianBlur stdDeviation="5"/>
    </filter>
  </defs>
  <path d="${layerPath(back)}" fill="url(#backRock)"/>
  <path d="${layerPath(mid)}" fill="url(#midRock)"/>
  ${craters(rng, mid, 7)}
  <path d="${frontPath}" fill="none" stroke="#67e8f9" stroke-width="7" stroke-opacity="0.28" filter="url(#rimGlow)"/>
  <path d="${frontPath}" fill="url(#frontRock)"/>
  ${craters(rng, front, 10)}
  ${crystals(rng, front, 6)}
  <path d="${frontPath}" fill="none" stroke="#8fb0e8" stroke-width="2.4" stroke-opacity="0.8"/>
  <path d="${frontPath}" fill="none" stroke="#dbeafe" stroke-width="1" stroke-opacity="0.5"/>
</svg>`;
}

await fs.mkdir(outDir, { recursive: true });
const left = sharp(Buffer.from(rockSvg(1337))).png();
await left.toFile(path.join(outDir, 'space-side-rocks-left.png'));
// right strip: an independent seed, mirrored so the rock mass hugs the right edge
await sharp(Buffer.from(rockSvg(9001))).flop().png().toFile(path.join(outDir, 'space-side-rocks-right.png'));
console.log('generated space-side-rocks-left.png and space-side-rocks-right.png (300x1080)');
