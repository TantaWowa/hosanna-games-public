// Generates the OutRun first-person cockpit overlay assets:
//   asset-bundles/outrun/images/outrun-cockpit-interior.png  (1920x1080)
//   asset-bundles/outrun/images/outrun-steering-wheel.png    (640x640)
//
// The interior is a cut-through car cabin (dash, A-pillars, roof strip,
// rear-view mirror) with a fully transparent windshield so the pseudo-3D road
// shows through. The steering wheel is a separate asset so the renderer can
// rotate it with DrawRotatedObject as the player steers.
//
// Both are authored at game world resolution (1920x1080 reference frame).
//
// Usage: node scripts/generate-outrun-cockpit-assets.mjs
import path from 'node:path';
import sharp from 'sharp';

const outDir = path.resolve('asset-bundles', 'outrun', 'images');

const W = 1920;
const H = 1080;

// Palette tuned to the game's flat, warm pixel-art look.
const C = {
  dash: '#23262e',
  dashTop: '#343945',
  dashLip: '#454c5c',
  dashShadow: '#181a20',
  vent: '#12141a',
  ventSlat: '#2c313c',
  pillar: '#2b2f39',
  pillarHi: '#3a4050',
  roof: '#1d2027',
  roofPad: '#2a2e38',
  mirrorShell: '#22252d',
  mirrorGlass: '#9fc4d8',
  mirrorGlassLo: '#7aa3ba',
  stitch: '#e64b4b',
  gaugeBezel: '#101218',
  gaugeFace: '#1c202a',
  gaugeTick: '#d8d0b0',
  gaugeNeedle: '#e64b4b',
  wheelRim: '#1a1c22',
  wheelRimHi: '#2e323c',
  wheelLeather: '#3a2b23',
  wheelSpoke: '#2e323c',
  wheelSpokeLo: '#20232b',
  wheelHub: '#181a20',
  wheelHubRing: '#454c5c',
  wheelBadge: '#e64b4b',
  wheelStripe: '#e64b4b',
};

function interiorSvg() {
  // Dashboard top edge sweeps up slightly at the sides; windshield area above
  // it stays transparent. Gauges sit in a binnacle behind the (separate) wheel.
  const dashTopY = 852;
  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <!-- roof strip with padded liner -->
  <path d="M0 0 H${W} V64 Q${W / 2} 108 0 64 Z" fill="${C.roof}"/>
  <path d="M0 52 Q${W / 2} 96 ${W} 52 L${W} 64 Q${W / 2} 108 0 64 Z" fill="${C.roofPad}"/>

  <!-- left A-pillar -->
  <path d="M0 40 L118 76 L28 ${H} L0 ${H} Z" fill="${C.pillar}"/>
  <path d="M84 66 L118 76 L28 ${H} L0 ${H} Z" fill="${C.pillarHi}" opacity="0.35"/>
  <!-- right A-pillar -->
  <path d="M${W} 40 L${W - 118} 76 L${W - 28} ${H} L${W} ${H} Z" fill="${C.pillar}"/>
  <path d="M${W - 84} 66 L${W - 118} 76 L${W - 28} ${H} L${W} ${H} Z" fill="${C.pillarHi}" opacity="0.35"/>

  <!-- rear-view mirror -->
  <rect x="${W / 2 - 8}" y="70" width="16" height="34" fill="${C.mirrorShell}"/>
  <rect x="${W / 2 - 150}" y="98" width="300" height="86" rx="14" fill="${C.mirrorShell}"/>
  <rect x="${W / 2 - 136}" y="110" width="272" height="62" rx="8" fill="${C.mirrorGlass}"/>
  <rect x="${W / 2 - 136}" y="141" width="272" height="31" rx="8" fill="${C.mirrorGlassLo}"/>

  <!-- dashboard -->
  <path d="M0 ${dashTopY + 60} Q${W / 2} ${dashTopY - 52} ${W} ${dashTopY + 60} L${W} ${H} L0 ${H} Z" fill="${C.dashTop}"/>
  <path d="M0 ${dashTopY + 92} Q${W / 2} ${dashTopY - 16} ${W} ${dashTopY + 92} L${W} ${H} L0 ${H} Z" fill="${C.dash}"/>
  <path d="M0 ${dashTopY + 60} Q${W / 2} ${dashTopY - 52} ${W} ${dashTopY + 60} L${W} ${dashTopY + 74} Q${W / 2} ${dashTopY - 38} 0 ${dashTopY + 74} Z" fill="${C.dashLip}"/>
  <!-- red stitch line along the dash lip -->
  <path d="M0 ${dashTopY + 78} Q${W / 2} ${dashTopY - 34} ${W} ${dashTopY + 78}" stroke="${C.stitch}" stroke-width="6" stroke-dasharray="18 26" fill="none"/>

  <!-- instrument binnacle (behind the wheel asset) -->
  <path d="M${W / 2 - 330} ${H} Q${W / 2 - 310} ${dashTopY + 10} ${W / 2} ${dashTopY + 2} Q${W / 2 + 310} ${dashTopY + 10} ${W / 2 + 330} ${H} Z" fill="${C.dashShadow}"/>
  <!-- speedo -->
  <circle cx="${W / 2 - 170}" cy="${dashTopY + 128}" r="78" fill="${C.gaugeBezel}"/>
  <circle cx="${W / 2 - 170}" cy="${dashTopY + 128}" r="64" fill="${C.gaugeFace}"/>
  <g stroke="${C.gaugeTick}" stroke-width="6">
    <line x1="${W / 2 - 218}" y1="${dashTopY + 92}" x2="${W / 2 - 206}" y2="${dashTopY + 102}"/>
    <line x1="${W / 2 - 170}" y1="${dashTopY + 70}" x2="${W / 2 - 170}" y2="${dashTopY + 86}"/>
    <line x1="${W / 2 - 122}" y1="${dashTopY + 92}" x2="${W / 2 - 134}" y2="${dashTopY + 102}"/>
  </g>
  <line x1="${W / 2 - 170}" y1="${dashTopY + 128}" x2="${W / 2 - 208}" y2="${dashTopY + 96}" stroke="${C.gaugeNeedle}" stroke-width="8"/>
  <!-- tach -->
  <circle cx="${W / 2 + 170}" cy="${dashTopY + 128}" r="78" fill="${C.gaugeBezel}"/>
  <circle cx="${W / 2 + 170}" cy="${dashTopY + 128}" r="64" fill="${C.gaugeFace}"/>
  <g stroke="${C.gaugeTick}" stroke-width="6">
    <line x1="${W / 2 + 122}" y1="${dashTopY + 92}" x2="${W / 2 + 134}" y2="${dashTopY + 102}"/>
    <line x1="${W / 2 + 170}" y1="${dashTopY + 70}" x2="${W / 2 + 170}" y2="${dashTopY + 86}"/>
    <line x1="${W / 2 + 218}" y1="${dashTopY + 92}" x2="${W / 2 + 206}" y2="${dashTopY + 102}"/>
  </g>
  <line x1="${W / 2 + 170}" y1="${dashTopY + 128}" x2="${W / 2 + 144}" y2="${dashTopY + 86}" stroke="${C.gaugeNeedle}" stroke-width="8"/>

  <!-- side vents -->
  <g>
    <rect x="150" y="${dashTopY + 120}" width="190" height="64" rx="10" fill="${C.vent}"/>
    <rect x="164" y="${dashTopY + 136}" width="162" height="8" fill="${C.ventSlat}"/>
    <rect x="164" y="${dashTopY + 158}" width="162" height="8" fill="${C.ventSlat}"/>
    <rect x="${W - 340}" y="${dashTopY + 120}" width="190" height="64" rx="10" fill="${C.vent}"/>
    <rect x="${W - 326}" y="${dashTopY + 136}" width="162" height="8" fill="${C.ventSlat}"/>
    <rect x="${W - 326}" y="${dashTopY + 158}" width="162" height="8" fill="${C.ventSlat}"/>
  </g>
</svg>`;
}

const WHEEL_SIZE = 640;

function wheelSvg() {
  const s = WHEEL_SIZE;
  const c = s / 2;
  const rimOuter = 300;
  const rimInner = 236;
  const rimMid = (rimOuter + rimInner) / 2;
  const spokeW = 52;
  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
  <!-- rim -->
  <circle cx="${c}" cy="${c}" r="${rimOuter}" fill="${C.wheelRim}"/>
  <circle cx="${c}" cy="${c}" r="${rimMid + 14}" fill="${C.wheelLeather}"/>
  <circle cx="${c}" cy="${c}" r="${rimInner}" fill="none"/>
  <circle cx="${c}" cy="${c}" r="${rimMid + 14}" fill="none" stroke="${C.wheelRimHi}" stroke-width="10" opacity="0.5"/>
  <!-- punch the rim's inner hole -->
  <circle cx="${c}" cy="${c}" r="${rimInner}" fill="#000" opacity="1" style="mix-blend-mode:normal" mask="none"/>
  <!-- top-center racing stripe (visual keel so rotation reads) -->
  <rect x="${c - 26}" y="${c - rimOuter - 2}" width="52" height="${rimOuter - rimInner + 4}" fill="${C.wheelStripe}"/>
  <!-- spokes: left, right, down -->
  <rect x="${c - rimInner - 20}" y="${c - spokeW / 2}" width="${rimInner + 20}" height="${spokeW}" fill="${C.wheelSpoke}"/>
  <rect x="${c}" y="${c - spokeW / 2}" width="${rimInner + 20}" height="${spokeW}" fill="${C.wheelSpoke}"/>
  <rect x="${c - spokeW / 2}" y="${c}" width="${spokeW}" height="${rimInner + 20}" fill="${C.wheelSpokeLo}"/>
  <!-- hub -->
  <circle cx="${c}" cy="${c}" r="96" fill="${C.wheelHub}"/>
  <circle cx="${c}" cy="${c}" r="96" fill="none" stroke="${C.wheelHubRing}" stroke-width="12"/>
  <circle cx="${c}" cy="${c}" r="40" fill="${C.wheelBadge}"/>
</svg>`;
}

// SVG has no simple "hole punch"; render the wheel in two passes instead:
// draw everything, then erase the ring interior with dest-out so the space
// between rim and hub is transparent and the road shows through.
async function renderWheel() {
  const s = WHEEL_SIZE;
  const c = s / 2;
  const rimInner = 236;
  const base = await sharp(Buffer.from(wheelSvg())).png().toBuffer();
  const holeMask = Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
  <circle cx="${c}" cy="${c}" r="${rimInner}" fill="#fff"/>
</svg>`);
  const hole = await sharp(holeMask).png().toBuffer();
  // dest-out the inner circle, then re-draw spokes/hub on top.
  const spokesHub = Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
  <rect x="${c - rimInner - 20}" y="${c - 26}" width="${rimInner + 20}" height="52" fill="${C.wheelSpoke}"/>
  <rect x="${c}" y="${c - 26}" width="${rimInner + 20}" height="52" fill="${C.wheelSpoke}"/>
  <rect x="${c - 26}" y="${c}" width="52" height="${rimInner + 20}" fill="${C.wheelSpokeLo}"/>
  <circle cx="${c}" cy="${c}" r="96" fill="${C.wheelHub}"/>
  <circle cx="${c}" cy="${c}" r="96" fill="none" stroke="${C.wheelHubRing}" stroke-width="12"/>
  <circle cx="${c}" cy="${c}" r="40" fill="${C.wheelBadge}"/>
</svg>`);
  return sharp(base)
    .composite([
      { input: hole, blend: 'dest-out' },
      { input: spokesHub, blend: 'over' },
    ])
    .png();
}

// Windshield crack overlay for head-on crashes: jagged radial fractures from
// an impact point, baked at three opacities so the renderer can fade it out.
function crackSvg(opacity) {
  const cx = 940;
  const cy = 520;
  const rays = [];
  // Deterministic pseudo-random jagged rays.
  let seed = 424242;
  const rnd = [];
  for (let i = 0; i < 200; i++) {
    seed = (seed * 48271) % 2147483647;
    rnd.push(seed / 2147483647);
  }
  let r = 0;
  for (let i = 0; i < 13; i++) {
    const angle = (i / 13) * Math.PI * 2 + rnd[r++] * 0.4;
    let x = cx;
    let y = cy;
    let d = `M${cx} ${cy}`;
    let len = 130 + rnd[r++] * 560;
    const steps = 5;
    for (let s2 = 0; s2 < steps; s2++) {
      const seg = len / steps;
      const wobble = (rnd[r++] - 0.5) * 0.55;
      x += Math.cos(angle + wobble) * seg;
      y += Math.sin(angle + wobble) * seg * 0.72;
      d += ` L${Math.round(x)} ${Math.round(y)}`;
    }
    rays.push(`<path d="${d}" stroke="#eef4ff" stroke-width="${i % 3 === 0 ? 7 : 4}" fill="none" stroke-opacity="0.9"/>`);
    rays.push(`<path d="${d}" stroke="#8fa8c8" stroke-width="${i % 3 === 0 ? 11 : 7}" fill="none" stroke-opacity="0.35"/>`);
  }
  // Concentric fracture rings near the impact point.
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const rr = 60 + i * 55;
    rings.push(`<circle cx="${cx}" cy="${cy}" r="${rr}" stroke="#eef4ff" stroke-width="3" fill="none" stroke-opacity="0.55" stroke-dasharray="${18 + i * 9} ${24 + i * 12}"/>`);
  }
  return `
<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <g opacity="${opacity}">
    <circle cx="${cx}" cy="${cy}" r="34" fill="#dfe9f7" fill-opacity="0.75"/>
    ${rings.join('\n    ')}
    ${rays.join('\n    ')}
  </g>
</svg>`;
}

async function main() {
  const interiorPath = path.join(outDir, 'outrun-cockpit-interior.png');
  const wheelPath = path.join(outDir, 'outrun-steering-wheel.png');
  await sharp(Buffer.from(interiorSvg())).png().toFile(interiorPath);
  const wheel = await renderWheel();
  await wheel.toFile(wheelPath);
  console.log(`wrote ${interiorPath}`);
  console.log(`wrote ${wheelPath}`);
  const crackOpacities = [1, 0.55, 0.25];
  for (let i = 0; i < crackOpacities.length; i++) {
    const crackPath = path.join(outDir, `outrun-crack-${i + 1}.png`);
    await sharp(Buffer.from(crackSvg(crackOpacities[i]))).png().toFile(crackPath);
    console.log(`wrote ${crackPath}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
