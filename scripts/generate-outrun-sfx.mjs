#!/usr/bin/env node
// Synthesizes the OutRun Racer sound effects into asset-bundles/outrun/audio/.
// All-original procedural audio (no sampled sources, license-free), written as
// 22050 Hz 16-bit mono PCM WAVs to match the other game bundles. Deterministic:
// noise comes from a seeded LCG, so re-running reproduces identical bytes.
//
// Usage: node scripts/generate-outrun-sfx.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SR = 22050;
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'asset-bundles', 'outrun', 'audio');

let lcgSeed = 123456789;
function noise() {
  lcgSeed = (lcgSeed * 48271) % 2147483647;
  return (lcgSeed / 2147483647) * 2 - 1;
}

function writeWav(name, samples) {
  // Normalize to a consistent 0.82 peak so the in-game volume map is meaningful.
  let peak = 1e-6;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const gain = 0.82 / peak;
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i] * gain)) * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(SR, 24);
  header.writeUInt32LE(SR * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  writeFileSync(join(OUT_DIR, name), Buffer.concat([header, data]));
  console.log(`wrote ${name} (${(data.length / SR / 2).toFixed(2)}s)`);
}

/**
 * Seamless engine loop: a harmonic stack on a base frequency snapped to whole
 * cycles of the loop, with combustion "chug" (amplitude modulation at half the
 * base) and a soft tanh clip for warmth. whine adds a turbo turbine partial.
 */
function engineLoop(f0, { whine = 0 } = {}) {
  const dur = 0.48;
  const n = Math.round(SR * dur);
  const out = new Float64Array(n);
  // Snap every partial to an integer number of cycles so the loop is click-free.
  const snap = (f) => Math.max(1, Math.round(f * dur)) / dur;
  const partials = [
    { f: snap(f0), a: 1.0 },
    { f: snap(f0 * 2), a: 0.55 },
    { f: snap(f0 * 3), a: 0.32 },
    { f: snap(f0 * 4.02), a: 0.2 },
    { f: snap(f0 * 6.1), a: 0.1 },
  ];
  if (whine > 0) {
    partials.push({ f: snap(f0 * 11), a: 0.16 * whine });
    partials.push({ f: snap(900), a: 0.12 * whine });
  }
  const chugF = snap(f0 / 2);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let s = 0;
    for (const p of partials) s += p.a * Math.sin(2 * Math.PI * p.f * t);
    const chug = 0.72 + 0.28 * Math.sin(2 * Math.PI * chugF * t);
    out[i] = Math.tanh(s * chug * 1.4);
  }
  return out;
}

/** Rear-end bump: a pitch-dropping thud plus a short noise burst. */
function bump() {
  const dur = 0.22;
  const n = Math.round(SR * dur);
  const out = new Float64Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = 42 + 100 * Math.exp(-t * 22);
    phase += (2 * Math.PI * f) / SR;
    out[i] = Math.sin(phase) * Math.exp(-t * 13) + noise() * 0.5 * Math.exp(-t * 38);
  }
  return out;
}

/** Tyre skid: band-ish noise (two-pole resonator) with a shuddering wobble. */
function skid() {
  const dur = 0.42;
  const n = Math.round(SR * dur);
  const out = new Float64Array(n);
  let y1 = 0;
  let y2 = 0;
  const f = 1650;
  const r = 0.97;
  const a1 = 2 * r * Math.cos((2 * Math.PI * f) / SR);
  const a2 = -r * r;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const y = noise() * 0.4 + a1 * y1 + a2 * y2;
    y2 = y1;
    y1 = y;
    const wobble = 0.7 + 0.3 * Math.sin(2 * Math.PI * 27 * t);
    const env = Math.min(1, t / 0.02) * Math.exp(-t * 7);
    out[i] = y * wobble * env;
  }
  return out;
}

/** Head-on crash: big noise burst decaying through a closing lowpass, with
 * detuned metallic ring modes and a deep thump underneath. */
function crash() {
  const dur = 0.95;
  const n = Math.round(SR * dur);
  const out = new Float64Array(n);
  const modes = [
    { f: 317, d: 3.2, a: 0.2 },
    { f: 449, d: 4.1, a: 0.16 },
    { f: 608, d: 5.4, a: 0.12 },
    { f: 731, d: 6.2, a: 0.1 },
  ];
  let lp = 0;
  let thumpPhase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    // One-pole lowpass whose cutoff falls with time: bright smash -> rumble.
    const k = Math.min(1, 0.05 + 0.75 * Math.exp(-t * 3.4));
    lp += k * (noise() - lp);
    let s = lp * 1.5 * Math.exp(-t * 4.2);
    for (const m of modes) s += m.a * Math.sin(2 * Math.PI * m.f * t) * Math.exp(-t * m.d);
    const thumpF = 38 + 70 * Math.exp(-t * 16);
    thumpPhase += (2 * Math.PI * thumpF) / SR;
    s += 0.8 * Math.sin(thumpPhase) * Math.exp(-t * 9);
    out[i] = s;
  }
  return out;
}

/** Turbo pickup: an exponential upward sweep with a noise whoosh riding it. */
function turbo() {
  const dur = 0.55;
  const n = Math.round(SR * dur);
  const out = new Float64Array(n);
  let phase = 0;
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const u = t / dur;
    const f = 210 * Math.pow(4.6, u);
    phase += (2 * Math.PI * f) / SR;
    lp += 0.25 * (noise() - lp);
    const env = Math.min(1, t / 0.03) * (1 - u * u * 0.85);
    out[i] = (Math.sin(phase) + 0.4 * Math.sin(phase * 2) + lp * 1.1 * u) * env;
  }
  return out;
}

/** Checkpoint chime: a bright rising three-note arpeggio. */
function checkpoint() {
  const notes = [659.3, 880, 1318.5];
  const noteDur = 0.16;
  const n = Math.round(SR * noteDur * notes.length);
  const out = new Float64Array(n);
  for (let k = 0; k < notes.length; k++) {
    const start = Math.round(k * noteDur * SR);
    for (let i = 0; i < Math.round(noteDur * SR * 1.6) && start + i < n; i++) {
      const t = i / SR;
      const s = (Math.sin(2 * Math.PI * notes[k] * t) + 0.35 * Math.sin(2 * Math.PI * notes[k] * 2 * t)) * Math.exp(-t * 9);
      out[start + i] += s;
    }
  }
  return out;
}

/** Game over: a slow descending minor line with a sagging pitch bend. */
function gameover() {
  const notes = [392, 311.1, 233.1];
  const noteDur = 0.34;
  const n = Math.round(SR * noteDur * notes.length);
  const out = new Float64Array(n);
  for (let k = 0; k < notes.length; k++) {
    const start = Math.round(k * noteDur * SR);
    let phase = 0;
    for (let i = 0; i < Math.round(noteDur * SR * 1.5) && start + i < n; i++) {
      const t = i / SR;
      const f = notes[k] * (1 - 0.03 * t) * (1 + 0.006 * Math.sin(2 * Math.PI * 5.5 * t));
      phase += (2 * Math.PI * f) / SR;
      out[start + i] += (Math.sin(phase) + 0.3 * Math.sin(phase * 3)) * Math.exp(-t * 4.5);
    }
  }
  return out;
}

mkdirSync(OUT_DIR, { recursive: true });
writeWav('engine-low.wav', engineLoop(55));
writeWav('engine-mid.wav', engineLoop(85));
writeWav('engine-high.wav', engineLoop(120));
writeWav('engine-turbo.wav', engineLoop(150, { whine: 1 }));
writeWav('bump.wav', bump());
writeWav('skid.wav', skid());
writeWav('crash.wav', crash());
writeWav('turbo.wav', turbo());
writeWav('checkpoint.wav', checkpoint());
writeWav('gameover.wav', gameover());
