// Generates water-strip.png: a seamless, tiling Mario-style sea band pinned to
// the bottom of the screen (horizontal parallax only). Replaces the old
// translucent-circle "scallop" strip. Chunky 2px pixel-art blocks so it reads
// as pixel art at the game's high zoom. Period = 1280 (matches hs2d:scrollSlack;
// the direct parallax layer draws two copies for seamless wrap).
//
// Run: node asset-bundles/hosanario/tools/gen-water-strip.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url);
// sharp lives in the repo root node_modules.
const sharp = require(path.resolve(fileURLToPath(new URL('../../../node_modules/sharp', import.meta.url))));

const W = 1280;
const H = 180;
const TAU = Math.PI * 2;

// Palette (RGB) — tuned to sit under the existing bright-cyan sky.
const FOAM = [226, 248, 255];   // crest highlight
const SURF = [88, 200, 240];    // bright water just under the crest
const DEEP = [12, 84, 156];     // deep water at the bottom

function lerp(a, b, t) { return a + (b - a) * t; }
function mix(c0, c1, t) { return [lerp(c0[0], c1[0], t), lerp(c0[1], c1[1], t), lerp(c0[2], c1[2], t)]; }
function snap2(v) { return Math.floor(v / 2) * 2; } // 2px pixel-art blocks

// Primary surface wave (4 crests) + a finer ripple (7 crests). Both use integer
// periods across W, so column 0 == column W and the strip tiles seamlessly.
function surfaceY(x) {
  return 26 + 9 * Math.sin(TAU * 4 * x / W) + 3 * Math.sin(TAU * 7 * x / W + 1.1);
}
// A second swell crest further into the sea, for layered depth.
function swellY(x) {
  return 74 + 7 * Math.sin(TAU * 3 * x / W + 2.3);
}

const buf = Buffer.alloc(W * H * 4);
function put(x, y, r, g, b, a) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 4;
  buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = a;
}

for (let x = 0; x < W; x++) {
  const xs = snap2(x);
  const surf = snap2(surfaceY(xs));
  const swell = snap2(swellY(xs));
  for (let y = 0; y < H; y++) {
    if (y < surf) continue; // sky above the water surface
    const yb = snap2(y);
    const depth = (yb - surf) / (H - surf); // 0 at surface .. 1 at bottom
    let col;
    let alpha;
    if (yb < surf + 4) {
      // Foam crest line.
      col = FOAM; alpha = 245;
    } else if (yb >= swell && yb < swell + 3) {
      // Distant swell highlight streak.
      col = mix(SURF, FOAM, 0.5); alpha = 200;
    } else {
      col = mix(SURF, DEEP, Math.min(1, depth * 1.15));
      // Translucent so the sky/mountains glow through near the top; near-opaque
      // deep water at the bottom edge.
      alpha = Math.round(lerp(170, 240, depth));
    }
    put(x, y, Math.round(col[0]), Math.round(col[1]), Math.round(col[2]), alpha);
  }
}

// Sparse specular glints riding the crest — deterministic, evenly spaced.
for (let gx = 40; gx < W; gx += 160) {
  const surf = snap2(surfaceY(gx));
  for (let dx = 0; dx < 6; dx += 2) {
    for (let dy = 0; dy < 2; dy++) {
      put(gx + dx, surf + 5 + dy, FOAM[0], FOAM[1], FOAM[2], 210);
    }
  }
}

const outPath = path.resolve(fileURLToPath(new URL('../images/water-strip.png', import.meta.url)));
await sharp(buf, { raw: { width: W, height: H, channels: 4 } }).png().toFile(outPath);
console.log('wrote', outPath, `${W}x${H}`);
