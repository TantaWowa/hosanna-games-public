// Regenerates the micro-racer track tiles (448x64, 7 tiles) and the vertical
// shooter terrain atlas (1152x128, 9 tiles) as proper textured art via
// sharp+SVG. Deterministic (seeded) so re-runs are stable.
//   node scripts/generate-game-tile-art.mjs
import sharp from 'sharp';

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

const svgWrap = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

function speckles(rng, x0, size, count, colors, rMin = 1, rMax = 2.4) {
  let out = '';
  for (let i = 0; i < count; i++) {
    const cx = x0 + rng() * size;
    const cy = rng() * size;
    const r = rMin + rng() * (rMax - rMin);
    out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${colors[Math.floor(rng() * colors.length)]}" opacity="${(0.25 + rng() * 0.4).toFixed(2)}"/>`;
  }
  return out;
}

// ---------- micro-racer: grass, road, curb, wall, tunnel, ramp, start ----------
function microRacerSvg() {
  const T = 64;
  const rng = mulberry32(4242);
  let body = '';
  const tile = i => i * T;

  // 0 grass: layered green with mow bands and speckles
  body += `<rect x="${tile(0)}" y="0" width="${T}" height="${T}" fill="#2f9e44"/>`;
  body += `<rect x="${tile(0)}" y="0" width="${T}" height="16" fill="#37a94e"/>`;
  body += `<rect x="${tile(0)}" y="32" width="${T}" height="16" fill="#37a94e"/>`;
  body += speckles(rng, tile(0), T, 26, ['#1f7a33', '#46c25c', '#2b8f3f']);

  // 1 road: asphalt with aggregate noise and subtle tire wear lanes
  body += `<rect x="${tile(1)}" y="0" width="${T}" height="${T}" fill="#4b5563"/>`;
  body += `<rect x="${tile(1) + 10}" y="0" width="10" height="${T}" fill="#434c59" opacity="0.8"/>`;
  body += `<rect x="${tile(1) + 44}" y="0" width="10" height="${T}" fill="#434c59" opacity="0.8"/>`;
  body += speckles(rng, tile(1), T, 42, ['#5b6675', '#3f4754', '#6b7686'], 0.8, 1.8);

  // 2 curb: red/white diagonal stripes with bevel shading (clipped to the tile)
  body += `<clipPath id="curbClip"><rect x="${tile(2)}" y="0" width="${T}" height="${T}"/></clipPath>`;
  body += `<rect x="${tile(2)}" y="0" width="${T}" height="${T}" fill="#e8ecf2"/>`;
  body += `<g clip-path="url(#curbClip)">`;
  for (let i = -2; i < 6; i++) {
    body += `<polygon points="${tile(2) + i * 24},0 ${tile(2) + i * 24 + 12},0 ${tile(2) + i * 24 - 52 + 12},64 ${tile(2) + i * 24 - 52},64" fill="#dc2626"/>`;
  }
  body += `</g>`;
  body += `<rect x="${tile(2)}" y="0" width="${T}" height="6" fill="#ffffff" opacity="0.35"/>`;
  body += `<rect x="${tile(2)}" y="58" width="${T}" height="6" fill="#7f1d1d" opacity="0.3"/>`;

  // 3 wall: stone blocks with mortar and bevels
  body += `<rect x="${tile(3)}" y="0" width="${T}" height="${T}" fill="#27303f"/>`;
  for (let row = 0; row < 4; row++) {
    const offset = row % 2 === 0 ? 0 : 16;
    for (let col = -1; col < 3; col++) {
      const bx = tile(3) + offset + col * 32 + 2;
      const by = row * 16 + 2;
      body += `<rect x="${bx}" y="${by}" width="28" height="12" rx="1.5" fill="#3b4759"/>`;
      body += `<rect x="${bx}" y="${by}" width="28" height="3" fill="#4d5b71" opacity="0.9"/>`;
      body += `<rect x="${bx}" y="${by + 9}" width="28" height="3" fill="#1f2733" opacity="0.9"/>`;
    }
  }

  // 4 tunnel: dark passage with arch glow and ceiling lights
  body += `<rect x="${tile(4)}" y="0" width="${T}" height="${T}" fill="#0d1320"/>`;
  body += `<rect x="${tile(4) + 8}" y="0" width="48" height="${T}" fill="#161e2e"/>`;
  body += `<rect x="${tile(4) + 18}" y="0" width="28" height="${T}" fill="#1d2738"/>`;
  body += `<rect x="${tile(4) + 28}" y="8" width="8" height="4" fill="#fbbf24" opacity="0.85"/>`;
  body += `<rect x="${tile(4) + 28}" y="40" width="8" height="4" fill="#fbbf24" opacity="0.7"/>`;

  // 5 ramp: orange chevrons pointing up with shading
  body += `<rect x="${tile(5)}" y="0" width="${T}" height="${T}" fill="#c2570f"/>`;
  for (let i = 0; i < 3; i++) {
    const y = 10 + i * 18;
    body += `<polygon points="${tile(5) + 8},${y + 12} ${tile(5) + 32},${y} ${tile(5) + 56},${y + 12} ${tile(5) + 56},${y + 7} ${tile(5) + 32},${y - 5} ${tile(5) + 8},${y + 7}" fill="#fbbf24"/>`;
  }
  body += `<rect x="${tile(5)}" y="0" width="${T}" height="5" fill="#f97316" opacity="0.7"/>`;

  // 6 start: checkered flag with subtle shading
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const dark = (row + col) % 2 === 0;
      body += `<rect x="${tile(6) + col * 8}" y="${row * 8}" width="8" height="8" fill="${dark ? '#0f172a' : '#f8fafc'}"/>`;
    }
  }
  body += `<rect x="${tile(6)}" y="0" width="${T}" height="${T}" fill="url(#startShade)"/>`;
  const defs = `<defs><linearGradient id="startShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.12"/><stop offset="1" stop-color="#000000" stop-opacity="0.18"/></linearGradient></defs>`;
  return svgWrap(7 * T, T, defs + body);
}

// ---------- shooter: 9 asteroid-rock plates in three families ----------
function shooterSvg() {
  const T = 128;
  const rng = mulberry32(777);
  let body = '';
  const defs = `<defs>
    <radialGradient id="plateA" cx="0.4" cy="0.35" r="0.9"><stop offset="0" stop-color="#3d5078"/><stop offset="1" stop-color="#1c2742"/></radialGradient>
    <radialGradient id="plateB" cx="0.45" cy="0.4" r="0.9"><stop offset="0" stop-color="#2c3c5e"/><stop offset="1" stop-color="#141d33"/></radialGradient>
    <radialGradient id="plateC" cx="0.5" cy="0.45" r="0.9"><stop offset="0" stop-color="#222e4a"/><stop offset="1" stop-color="#0d1424"/></radialGradient>
  </defs>`;

  const families = ['plateA', 'plateA', 'plateA', 'plateB', 'plateB', 'plateB', 'plateC', 'plateC', 'plateC'];
  const accents = ['#f97316', '#f97316', '#f97316', '#94a3b8', '#94a3b8', '#94a3b8', '#67e8f9', '#67e8f9', '#67e8f9'];

  for (let i = 0; i < 9; i++) {
    const x0 = i * T;
    // No backing rect: the tile background stays transparent so the space
    // sky/starfield shows through around each boulder (asteroid-field look).
    // jagged rock plate filling most of the tile
    const points = [];
    const steps = 10;
    for (let s = 0; s < steps; s++) {
      const angle = (s / steps) * Math.PI * 2;
      const radius = 52 + rng() * 12;
      points.push(`${(x0 + 64 + Math.cos(angle) * radius).toFixed(1)},${(64 + Math.sin(angle) * radius).toFixed(1)}`);
    }
    body += `<polygon points="${points.join(' ')}" fill="url(#${families[i]})" stroke="#0a0f1d" stroke-width="3"/>`;
    // fracture lines
    for (let f = 0; f < 3; f++) {
      const fx = x0 + 24 + rng() * 80;
      const fy = 20 + rng() * 88;
      body += `<polyline points="${fx.toFixed(1)},${fy.toFixed(1)} ${(fx + 10 + rng() * 18).toFixed(1)},${(fy + 8 + rng() * 14).toFixed(1)} ${(fx + 4 + rng() * 30).toFixed(1)},${(fy + 22 + rng() * 18).toFixed(1)}" fill="none" stroke="#0c1322" stroke-width="2" opacity="0.8"/>`;
    }
    // craters with lit rims
    for (let c = 0; c < 3; c++) {
      const cx = x0 + 30 + rng() * 68;
      const cy = 28 + rng() * 72;
      const r = 6 + rng() * 9;
      body += `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${r.toFixed(1)}" ry="${(r * 0.8).toFixed(1)}" fill="#0b101e" opacity="0.75"/>`;
      body += `<ellipse cx="${cx.toFixed(1)}" cy="${(cy - r * 0.35).toFixed(1)}" rx="${(r * 0.8).toFixed(1)}" ry="${(r * 0.28).toFixed(1)}" fill="#52689a" opacity="0.45"/>`;
    }
    // family accent: mineral vein
    const vx = x0 + 30 + rng() * 60;
    const vy = 30 + rng() * 60;
    body += `<polyline points="${vx},${vy} ${vx + 14},${vy + 10} ${vx + 8},${vy + 26} ${vx + 22},${vy + 36}" fill="none" stroke="${accents[i]}" stroke-width="2.5" opacity="0.55" stroke-linecap="round"/>`;
    // top-left highlight
    body += `<polygon points="${points.slice(5, 9).join(' ')}" fill="#ffffff" opacity="0.05"/>`;
  }
  return svgWrap(9 * T, T, defs + body);
}

await sharp(Buffer.from(microRacerSvg())).png().toFile('asset-bundles/micro-racer/images/track-tiles.png');
console.log('micro-racer track-tiles.png: 7 tiles @64px');
await sharp(Buffer.from(shooterSvg())).png().toFile('asset-bundles/native-shoot-em-up/images/tile-atlas.png');
console.log('shooter tile-atlas.png: 9 tiles @128px');
