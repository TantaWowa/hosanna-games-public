import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const outDir = path.resolve('asset-bundles/mini-golf/images/sprites');
const tilesDir = path.resolve('asset-bundles/mini-golf/images');

// Tiles live beside the sprites; rerun generate-mini-golf-levels.mjs after
// changing these so the tile atlas picks them up.
const tileFiles = [
  ['tunnel.png', 48, 48, tunnelTile()],
  ['plateau.png', 48, 48, plateauTile(false)],
  ['plateau-edge.png', 48, 48, plateauTile(true)],
  ['ramp-n.png', 48, 48, rampTile(0)],
  ['ramp-s.png', 48, 48, rampTile(180)],
  ['ramp-e.png', 48, 48, rampTile(90)],
  ['ramp-w.png', 48, 48, rampTile(270)],
  ['ice.png', 48, 48, iceTile()],
  ['honey.png', 48, 48, honeyTile()],
  ['road.png', 48, 48, roadTile()],
  ['flume-n.png', 48, 48, flumeTile(0)],
  ['flume-s.png', 48, 48, flumeTile(180)],
  ['flume-e.png', 48, 48, flumeTile(90)],
  ['flume-w.png', 48, 48, flumeTile(270)],
];

// Mascot frames and legacy HUD club icons come from the CC0 "golf Game V2"
// sheet — see scripts/repack-mini-golf.mjs. New chipper art is generated here.
const files = [
  ['ball.png', 28, 28, ball(false)],
  ['ball-fire.png', 28, 28, ball(true)],
  ['hole.png', 64, 80, hole()],
  ['coin.png', 24, 24, coin()],
  ['powerup-fire.png', 32, 32, powerupFire()],
  ['enemy.png', 40, 44, enemy()],
  ['car-left.png', 56, 36, car(false)],
  ['car-right.png', 56, 36, car(true)],
  ['windmill-hub.png', 48, 48, windmillHub()],
  ['windmill-blade-0.png', 140, 140, windmillBlade(0)],
  ['windmill-blade-1.png', 140, 140, windmillBlade(45)],
  ['windmill-blade-2.png', 140, 140, windmillBlade(90)],
  ['windmill-blade-3.png', 140, 140, windmillBlade(135)],
  ['windmill-blade-4.png', 140, 140, windmillBlade(180)],
  ['windmill-blade-5.png', 140, 140, windmillBlade(225)],
  ['windmill-blade-6.png', 140, 140, windmillBlade(270)],
  ['windmill-blade-7.png', 140, 140, windmillBlade(315)],
  ['mole-up.png', 40, 40, mole(true)],
  ['mole-peek.png', 40, 40, mole(false)],
  ['teleport-pad.png', 48, 48, teleportPad(false)],
  ['teleport-pad-pulse.png', 48, 48, teleportPad(true)],
  ['cannon.png', 48, 56, cannon(false)],
  ['cannon-loaded.png', 48, 56, cannon(true)],
  ['aim-dot.png', 10, 10, aimDot()],
  ['aim-dot-hot.png', 10, 10, aimDotHot()],
  ['shadow-0.png', 28, 12, shadow(11, 4.5, 0.4)],
  ['shadow-1.png', 28, 12, shadow(9.5, 4, 0.33)],
  ['shadow-2.png', 28, 12, shadow(8, 3.4, 0.26)],
  ['shadow-3.png', 28, 12, shadow(6.5, 2.8, 0.2)],
  ['gate.png', 48, 56, gate(false)],
  ['gate-open.png', 48, 56, gate(true)],
  ['key.png', 24, 24, key()],
  ['gem.png', 26, 26, gem()],
  ['club-chipper.png', 42, 54, clubChipper()],
];

await fs.mkdir(outDir, { recursive: true });
for (const [name, width, height, svg] of files) {
  await sharp(Buffer.from(svg)).png().toFile(path.join(outDir, name));
  console.log(`generated ${name} ${width}x${height}`);
}
for (const [name, width, height, svg] of tileFiles) {
  await sharp(Buffer.from(svg)).png().toFile(path.join(tilesDir, name));
  console.log(`generated ${name} ${width}x${height}`);
}

function wrap(width, height, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
}

function ball(isFire) {
  const glow = isFire ? '<circle cx="14" cy="14" r="13" fill="#f97316"/><circle cx="14" cy="14" r="10" fill="#fde047"/>' : '';
  const fill = isFire ? '#fff7ad' : '#ffffff';
  const mark = isFire ? '#ef4444' : '#bfdbfe';
  return wrap(28, 28, `${glow}<circle cx="14" cy="14" r="9" fill="${fill}"/><circle cx="11" cy="10" r="3" fill="${mark}" opacity=".95"/>`);
}

function hole() {
  return wrap(64, 80, `
    <ellipse cx="18" cy="61" rx="15" ry="9" fill="#111827"/>
    <rect x="28" y="16" width="5" height="47" fill="#f8fafc"/>
    <path d="M33 16 L60 22 L33 31 Z" fill="#ff3b5c"/>
    <rect x="39" y="21" width="9" height="4" fill="#fff7ad"/>
  `);
}

function coin() {
  return wrap(24, 24, `
    <ellipse cx="12" cy="12" rx="9" ry="10" fill="#f59e0b"/>
    <ellipse cx="12" cy="12" rx="6" ry="8" fill="#fde047"/>
    <rect x="10" y="5" width="3" height="14" rx="1.5" fill="#fff7ad"/>
  `);
}

function powerupFire() {
  return wrap(32, 32, `
    <path d="M17 2 C28 12 21 15 27 22 C21 31 9 31 5 22 C6 15 13 13 17 2 Z" fill="#ef4444"/>
    <path d="M16 9 C22 16 17 18 21 23 C17 28 11 27 10 22 C11 18 15 16 16 9 Z" fill="#fde047"/>
    <path d="M14 17 C17 20 16 23 14 25 C11 23 11 19 14 17 Z" fill="#fff7ad"/>
  `);
}

function enemy() {
  return wrap(40, 44, `
    <ellipse cx="20" cy="25" rx="16" ry="15" fill="#7c3aed"/>
    <path d="M12 11 L16 1 L20 13 Z" fill="#a78bfa"/>
    <path d="M24 13 L29 1 L32 14 Z" fill="#a78bfa"/>
    <circle cx="14" cy="25" r="4" fill="#fff"/>
    <circle cx="26" cy="25" r="4" fill="#fff"/>
    <circle cx="15" cy="26" r="2" fill="#111827"/>
    <circle cx="25" cy="26" r="2" fill="#111827"/>
    <rect x="14" y="35" width="12" height="3" rx="1.5" fill="#111827"/>
  `);
}

function car(isRight) {
  const transform = isRight ? '' : 'transform="translate(56 0) scale(-1 1)"';
  return wrap(56, 36, `
    <g ${transform}>
      <ellipse cx="28" cy="32" rx="23" ry="4" fill="#0f172a" opacity=".22"/>
      <rect x="8" y="15" width="39" height="13" rx="5" fill="#ef4444"/>
      <path d="M17 15 L24 7 L37 7 L44 15 Z" fill="#f97316"/>
      <path d="M24 9 L19 15 L31 15 L31 9 Z" fill="#bae6fd"/>
      <path d="M33 9 L33 15 L42 15 L37 9 Z" fill="#7dd3fc"/>
      <rect x="9" y="20" width="6" height="4" rx="2" fill="#fde047"/>
      <rect x="43" y="20" width="4" height="4" rx="2" fill="#fee2e2"/>
      <rect x="18" y="17" width="17" height="2" rx="1" fill="#fca5a5"/>
      <circle cx="18" cy="28" r="5" fill="#111827"/>
      <circle cx="39" cy="28" r="5" fill="#111827"/>
      <circle cx="18" cy="28" r="2" fill="#94a3b8"/>
      <circle cx="39" cy="28" r="2" fill="#94a3b8"/>
    </g>
  `);
}

function windmillHub() {
  return wrap(48, 48, `
    <ellipse cx="24" cy="42" rx="16" ry="4" fill="#0f172a" opacity=".2"/>
    <path d="M15 43 L20 16 L28 16 L33 43 Z" fill="#8a5a34"/>
    <path d="M19 18 L29 18 L27 25 L21 25 Z" fill="#a5713f"/>
    <rect x="13" y="39" width="22" height="5" rx="2" fill="#6b4423"/>
    <circle cx="24" cy="16" r="9" fill="#f8fafc"/>
    <circle cx="24" cy="16" r="5" fill="#94a3b8"/>
    <circle cx="24" cy="16" r="2.5" fill="#334155"/>
  `);
}

function windmillBlade(rotationDeg) {
  return wrap(140, 140, `
    <g transform="rotate(${rotationDeg} 70 70)">
      <g fill="#f8fafc" stroke="#cbd5e1" stroke-width="2" stroke-linejoin="round">
        <path d="M70 65 L130 57 L134 70 L70 75 Z"/>
        <path d="M75 70 L83 130 L70 134 L65 70 Z"/>
        <path d="M70 75 L10 83 L6 70 L70 65 Z"/>
        <path d="M65 70 L57 10 L70 6 L75 70 Z"/>
      </g>
      <g stroke="#94a3b8" stroke-width="2" opacity=".9">
        <path d="M78 67 L126 61"/>
        <path d="M73 78 L79 126"/>
        <path d="M62 73 L14 79"/>
        <path d="M67 62 L61 14"/>
      </g>
      <circle cx="70" cy="70" r="8" fill="#64748b"/>
      <circle cx="70" cy="70" r="4" fill="#f8fafc"/>
    </g>
  `);
}

function mole(isUp) {
  const body = isUp ? `
    <ellipse cx="20" cy="24" rx="13" ry="15" fill="#78350f"/>
    <ellipse cx="20" cy="30" rx="9" ry="7" fill="#a16207"/>
    <circle cx="15" cy="20" r="2.5" fill="#111827"/>
    <circle cx="25" cy="20" r="2.5" fill="#111827"/>
    <ellipse cx="20" cy="25" rx="3.5" ry="2.5" fill="#f9a8d4"/>
    <path d="M13 29 C17 33 23 33 27 29" fill="none" stroke="#111827" stroke-width="2" stroke-linecap="round"/>
    <path d="M9 16 L5 9 L14 13 Z" fill="#78350f"/>
    <path d="M31 16 L35 9 L26 13 Z" fill="#78350f"/>
  ` : `
    <ellipse cx="20" cy="30" rx="12" ry="8" fill="#78350f"/>
    <circle cx="15" cy="27" r="2" fill="#111827"/>
    <circle cx="25" cy="27" r="2" fill="#111827"/>
    <ellipse cx="20" cy="31" rx="3" ry="2" fill="#f9a8d4"/>
  `;
  return wrap(40, 40, `
    <ellipse cx="20" cy="34" rx="17" ry="5" fill="#5b371b"/>
    <ellipse cx="20" cy="35" rx="13" ry="3" fill="#2f1e12" opacity=".55"/>
    ${body}
  `);
}

function teleportPad(isPulse) {
  const glow = isPulse ? `
    <circle cx="24" cy="24" r="21" fill="#a855f7" opacity=".32"/>
    <circle cx="24" cy="24" r="14" fill="#d8b4fe" opacity=".28"/>
  ` : `
    <circle cx="24" cy="24" r="18" fill="#7c3aed" opacity=".18"/>
  `;
  const inner = isPulse ? '#f0abfc' : '#c084fc';
  return wrap(48, 48, `
    <ellipse cx="24" cy="39" rx="18" ry="5" fill="#0f172a" opacity=".2"/>
    ${glow}
    <circle cx="24" cy="24" r="17" fill="none" stroke="#4c1d95" stroke-width="5"/>
    <circle cx="24" cy="24" r="17" fill="none" stroke="${inner}" stroke-width="3" stroke-dasharray="10 6" stroke-linecap="round"/>
    <circle cx="24" cy="24" r="9" fill="#2e1065" opacity=".78"/>
    <circle cx="24" cy="24" r="5" fill="${inner}" opacity=".9"/>
    <path d="M24 7 L28 15 L20 15 Z" fill="#f5d0fe" opacity=".9"/>
    <path d="M41 24 L33 28 L33 20 Z" fill="#f5d0fe" opacity=".8"/>
    <path d="M24 41 L20 33 L28 33 Z" fill="#f5d0fe" opacity=".75"/>
    <path d="M7 24 L15 20 L15 28 Z" fill="#f5d0fe" opacity=".8"/>
  `);
}

function cannon(isLoaded) {
  const fuse = isLoaded ? `
    <circle cx="38" cy="12" r="4" fill="#fde047"/>
    <circle cx="38" cy="12" r="2" fill="#f97316"/>
  ` : '';
  const mouth = isLoaded ? '#fde68a' : '#111827';
  return wrap(48, 56, `
    <ellipse cx="24" cy="51" rx="19" ry="4" fill="#0f172a" opacity=".24"/>
    <rect x="12" y="39" width="24" height="7" rx="2" fill="#8a5a34"/>
    <circle cx="15" cy="48" r="5" fill="#111827"/>
    <circle cx="33" cy="48" r="5" fill="#111827"/>
    <circle cx="15" cy="48" r="2" fill="#94a3b8"/>
    <circle cx="33" cy="48" r="2" fill="#94a3b8"/>
    <g transform="rotate(-22 24 28)">
      <rect x="11" y="17" width="28" height="18" rx="7" fill="#334155"/>
      <rect x="8" y="19" width="9" height="14" rx="4" fill="#475569"/>
      <rect x="33" y="19" width="8" height="14" rx="4" fill="#1e293b"/>
      <ellipse cx="39" cy="26" rx="4" ry="7" fill="${mouth}"/>
      <path d="M14 20 L32 20" stroke="#94a3b8" stroke-width="2" stroke-linecap="round" opacity=".75"/>
      <path d="M13 32 L31 32" stroke="#0f172a" stroke-width="2" stroke-linecap="round" opacity=".55"/>
    </g>
    <rect x="20" y="32" width="8" height="10" rx="2" fill="#64748b"/>
    ${fuse}
  `);
}

function aimDot() {
  return wrap(10, 10, '<circle cx="5" cy="5" r="4" fill="#fff7ad" opacity=".92"/>');
}

function aimDotHot() {
  return wrap(10, 10, `
    <circle cx="5" cy="5" r="5" fill="#f97316" opacity=".42"/>
    <circle cx="5" cy="5" r="4" fill="#facc15"/>
    <circle cx="5" cy="5" r="2" fill="#fff7ad"/>
  `);
}

function clubChipper() {
  return wrap(42, 54, `
    <ellipse cx="22" cy="49" rx="14" ry="4" fill="#0f172a" opacity=".22"/>
    <g transform="rotate(-17 22 27)">
      <rect x="18.5" y="7" width="5" height="34" rx="2.5" fill="#d7dee8"/>
      <rect x="19.5" y="7" width="1.5" height="33" rx=".75" fill="#ffffff" opacity=".72"/>
      <rect x="16" y="3" width="10" height="8" rx="3" fill="#2563eb"/>
      <rect x="17.5" y="4.5" width="7" height="2" rx="1" fill="#93c5fd"/>
      <path d="M11 35 C18 32 28 33 33 38 L31 46 C23 49 13 46 8 42 Z" fill="#cbd5e1"/>
      <path d="M12 36 C19 34 27 35 32 38 L31 41 C22 40 14 41 9 43 Z" fill="#f8fafc"/>
      <path d="M9 42 C15 45 24 47 31 44 L30 48 C22 51 12 48 7 44 Z" fill="#64748b"/>
      <rect x="14" y="39" width="14" height="2" rx="1" fill="#94a3b8" opacity=".9"/>
    </g>
  `);
}

// Ball drop shadow, one frame per elevation band (the sprite layer has no
// per-sprite scale, so the sizes are pre-baked).
function shadow(rx, ry, opacity) {
  return wrap(28, 12, `<ellipse cx="14" cy="6" rx="${rx}" ry="${ry}" fill="#0f172a" opacity="${opacity}"/>`);
}

// Raised tier: sunnier grass with a bright top-lit edge; the edge variant
// carries the south cliff face so drops read at a glance.
function plateauTile(isEdge) {
  const face = isEdge ? `
    <rect x="0" y="36" width="48" height="12" fill="#8a5a34"/>
    <rect x="0" y="36" width="48" height="3" fill="#a5713f"/>
    <rect x="6" y="39" width="4" height="8" fill="#6b4423"/>
    <rect x="21" y="40" width="5" height="7" fill="#6b4423"/>
    <rect x="37" y="39" width="4" height="8" fill="#6b4423"/>
    <rect x="0" y="45" width="48" height="3" fill="#523318"/>
  ` : '';
  const grassHeight = isEdge ? 36 : 48;
  return wrap(48, 48, `
    <rect width="48" height="${grassHeight}" fill="#66d874"/>
    <rect width="48" height="${grassHeight}" fill="#79e585" opacity=".35"/>
    <rect width="48" height="2" fill="#a5f3b0"/>
    <rect width="2" height="${grassHeight}" fill="#a5f3b0" opacity=".7"/>
    <rect x="8" y="10" width="3" height="3" fill="#8ff09b"/>
    <rect x="30" y="6" width="3" height="3" fill="#8ff09b"/>
    <rect x="20" y="22" width="3" height="3" fill="#57cc66"/>
    <rect x="38" y="${isEdge ? 26 : 34}" width="3" height="3" fill="#57cc66"/>
    ${face}
  `);
}

// Slope between tiers; chevrons point up-slope. rotation 0 = up is north.
function rampTile(rotationDeg) {
  return wrap(48, 48, `
    <g transform="rotate(${rotationDeg} 24 24)">
      <rect width="48" height="48" fill="#4cbc5e"/>
      <rect width="48" height="16" fill="#66d874"/>
      <rect y="16" width="48" height="16" fill="#58c866"/>
      <rect width="3" height="48" fill="#37995a"/>
      <rect x="45" width="3" height="48" fill="#37995a"/>
      <path d="M24 8 L31 16 L28 16 L24 12 L20 16 L17 16 Z" fill="#e7f9e9" opacity=".85"/>
      <path d="M24 22 L31 30 L28 30 L24 26 L20 30 L17 30 Z" fill="#e7f9e9" opacity=".6"/>
      <path d="M24 36 L31 44 L28 44 L24 40 L20 44 L17 44 Z" fill="#e7f9e9" opacity=".4"/>
    </g>
  `);
}

function iceTile() {
  return wrap(48, 48, `
    <rect width="48" height="48" fill="#bdefff"/>
    <rect width="48" height="48" fill="#dff9ff" opacity=".45"/>
    <path d="M4 9 C14 4 28 6 44 2" fill="none" stroke="#ffffff" stroke-width="3" opacity=".72"/>
    <path d="M6 30 C18 22 31 25 43 18" fill="none" stroke="#ffffff" stroke-width="2" opacity=".65"/>
    <path d="M12 44 C20 37 31 39 39 32" fill="none" stroke="#e0faff" stroke-width="2" opacity=".75"/>
    <rect x="0" y="0" width="48" height="2" fill="#f8fdff" opacity=".9"/>
    <rect x="0" y="46" width="48" height="2" fill="#79d7f2" opacity=".35"/>
    <circle cx="12" cy="16" r="2" fill="#ffffff" opacity=".75"/>
    <circle cx="33" cy="9" r="1.5" fill="#ffffff" opacity=".75"/>
  `);
}

function honeyTile() {
  return wrap(48, 48, `
    <rect width="48" height="48" fill="#f59e0b"/>
    <rect width="48" height="48" fill="#fbbf24" opacity=".45"/>
    <path d="M0 13 C7 6 14 20 22 12 C30 4 36 16 48 8 L48 0 L0 0 Z" fill="#fde68a" opacity=".7"/>
    <path d="M0 35 C8 26 17 41 26 32 C34 25 40 37 48 30 L48 48 L0 48 Z" fill="#b45309" opacity=".35"/>
    <path d="M10 5 C14 14 8 18 12 27 C16 21 20 14 15 5 Z" fill="#92400e" opacity=".35"/>
    <path d="M31 18 C36 26 30 31 34 41 C39 34 42 26 37 18 Z" fill="#92400e" opacity=".28"/>
    <circle cx="18" cy="31" r="4" fill="#fde047" opacity=".65"/>
    <circle cx="36" cy="10" r="3" fill="#fef3c7" opacity=".75"/>
  `);
}

function roadTile() {
  return wrap(48, 48, `
    <rect width="48" height="48" fill="#4b5563"/>
    <rect width="48" height="48" fill="#6b7280" opacity=".28"/>
    <rect x="0" y="0" width="4" height="48" fill="#374151"/>
    <rect x="44" y="0" width="4" height="48" fill="#374151"/>
    <rect x="22" y="2" width="4" height="9" rx="1" fill="#fde68a"/>
    <rect x="22" y="18" width="4" height="12" rx="1" fill="#fde68a"/>
    <rect x="22" y="37" width="4" height="9" rx="1" fill="#fde68a"/>
    <rect x="8" y="9" width="3" height="2" fill="#9ca3af" opacity=".7"/>
    <rect x="33" y="29" width="4" height="2" fill="#9ca3af" opacity=".55"/>
  `);
}

function flumeTile(rotationDeg) {
  return wrap(48, 48, `
    <g transform="rotate(${rotationDeg} 24 24)">
      <rect width="48" height="48" fill="#60a5fa"/>
      <rect x="7" y="0" width="34" height="48" fill="#38bdf8"/>
      <path d="M7 6 C15 11 25 4 41 10 L41 18 C28 12 17 20 7 14 Z" fill="#7dd3fc" opacity=".75"/>
      <path d="M7 27 C18 34 29 22 41 29 L41 38 C28 31 17 43 7 35 Z" fill="#0284c7" opacity=".34"/>
      <rect x="0" y="0" width="7" height="48" fill="#8a5a34"/>
      <rect x="41" y="0" width="7" height="48" fill="#8a5a34"/>
      <rect x="1" y="5" width="5" height="38" rx="2.5" fill="#a5713f"/>
      <rect x="42" y="5" width="5" height="38" rx="2.5" fill="#a5713f"/>
      <path d="M24 9 L34 20 L29 20 L24 15 L19 20 L14 20 Z" fill="#ffffff" opacity=".9"/>
      <path d="M24 27 L34 38 L29 38 L24 33 L19 38 L14 38 Z" fill="#ffffff" opacity=".65"/>
    </g>
  `);
}

// Full-height locked door (only the Key Club opens it); the open frame keeps
// just the posts so the passage reads clear.
function gate(isOpen) {
  const door = isOpen ? `
    <rect x="10" y="14" width="28" height="38" fill="#1c1917" opacity=".55"/>
  ` : `
    <rect x="10" y="14" width="28" height="38" rx="3" fill="#8a5a34"/>
    <rect x="12" y="16" width="5" height="34" fill="#a5713f"/>
    <rect x="19" y="16" width="5" height="34" fill="#96622f"/>
    <rect x="26" y="16" width="5" height="34" fill="#a5713f"/>
    <rect x="33" y="16" width="3" height="34" fill="#96622f"/>
    <rect x="10" y="22" width="28" height="4" fill="#57534e"/>
    <rect x="10" y="40" width="28" height="4" fill="#57534e"/>
    <circle cx="24" cy="33" r="5" fill="#fde047"/>
    <rect x="22.5" y="33" width="3" height="7" fill="#fde047"/>
    <circle cx="24" cy="33" r="2" fill="#713f12"/>
  `;
  return wrap(48, 56, `
    <rect x="2" y="10" width="8" height="44" fill="#78716c"/>
    <rect x="38" y="10" width="8" height="44" fill="#78716c"/>
    <rect x="2" y="10" width="8" height="4" fill="#a8a29e"/>
    <rect x="38" y="10" width="8" height="4" fill="#a8a29e"/>
    <rect x="2" y="50" width="8" height="4" fill="#57534e"/>
    <rect x="38" y="50" width="8" height="4" fill="#57534e"/>
    ${door}
  `);
}

function key() {
  return wrap(24, 24, `
    <g transform="rotate(-45 12 12)">
      <circle cx="7" cy="12" r="4.5" fill="none" stroke="#fde047" stroke-width="3"/>
      <rect x="10" y="10.5" width="11" height="3" fill="#fde047"/>
      <rect x="17" y="13" width="2.5" height="4" fill="#fde047"/>
      <rect x="13.5" y="13" width="2.5" height="3" fill="#fde047"/>
    </g>
  `);
}

function gem() {
  return wrap(26, 26, `
    <path d="M13 2 L23 10 L13 24 L3 10 Z" fill="#22d3ee"/>
    <path d="M13 2 L23 10 L13 13 Z" fill="#67e8f9"/>
    <path d="M13 2 L3 10 L13 13 Z" fill="#a5f3fc"/>
    <path d="M3 10 L13 24 L13 13 Z" fill="#0891b2"/>
    <rect x="10" y="5" width="3" height="3" fill="#ffffff" opacity=".9"/>
  `);
}

// Covered stone passage: rolling balls pass through the dark arch; airborne
// balls always bounce off the structure.
function tunnelTile() {
  return wrap(48, 48, `
    <rect width="48" height="48" fill="#57534e"/>
    <rect x="2" y="2" width="21" height="10" fill="#78716c"/>
    <rect x="25" y="2" width="21" height="10" fill="#6b6560"/>
    <rect x="2" y="38" width="21" height="8" fill="#6b6560"/>
    <rect x="25" y="38" width="21" height="8" fill="#78716c"/>
    <path d="M8 40 L8 24 C8 13 40 13 40 24 L40 40 Z" fill="#1c1917"/>
    <path d="M12 40 L12 25 C12 17 36 17 36 25 L36 40 Z" fill="#0c0a09"/>
    <rect x="6" y="40" width="36" height="4" fill="#44403c"/>
  `);
}
