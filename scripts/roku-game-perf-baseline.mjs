// Device perf baseline rig for the Hs2d engine (design doc §12).
//
// Drives the vertical shooter on a real Roku through scripted scenarios and
// samples the runtime's debug state (fps, frame/update/render/present ms, and
// the hosanna2d snapshot: visible tiles, active sprites, particles) once per
// second. Prints a markdown table for the budget table in
// docs/hs2d-game-engine.md and writes the raw samples to
// docs/hs2d-perf-baseline.json.
//
// Prerequisites:
//   - `npx hst debugger:start` running (device ws :59152, extension ws :59153)
//   - the game deployed with remoteDebug enabled (npm run roku:game:run)
//   - ROKU_IP set for ECP input
import fs from 'node:fs/promises';
import { WebSocket } from 'ws';

const ROKU_IP = process.env.ROKU_IP;
const EXTENSION_WS = process.env.HS_DEBUG_EXTENSION_WS ?? 'ws://localhost:59153';
const APP_ID = process.env.HS_DEBUG_APP_ID ?? 'default-device';
const GAME_ID = 'vertical-shooter';

if (!ROKU_IP) {
  throw new Error('ROKU_IP is required');
}

let nextId = 1;
const pending = new Map();
const ws = new WebSocket(EXTENSION_WS);

ws.on('message', raw => {
  let data;
  try {
    data = JSON.parse(raw.toString());
  } catch {
    return;
  }
  const resolver = data?.id ? pending.get(data.id) : undefined;
  if (resolver) {
    pending.delete(data.id);
    let message = data.message;
    if (typeof message === 'string') {
      try {
        message = JSON.parse(message);
      } catch {
        // leave as string
      }
    }
    resolver(message);
  }
});

function wsReady() {
  return new Promise((resolve, reject) => {
    if (ws.readyState === WebSocket.OPEN) return resolve();
    ws.once('open', resolve);
    ws.once('error', reject);
  });
}

function getState(timeoutMs = 5000) {
  const id = `perf_${nextId++}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('GetGameDebugState timed out'));
    }, timeoutMs);
    pending.set(id, message => {
      clearTimeout(timer);
      resolve(message);
    });
    ws.send(JSON.stringify({ command: 'GetGameDebugState', id, appId: APP_ID, message: '' }));
  });
}

async function ecp(key) {
  await fetch(`http://${ROKU_IP}:8060/keypress/${key}`, { method: 'POST' });
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function h2dTotals(state) {
  const snapshot = state?.hosanna2d?.scene ?? state?.hosanna2d;
  if (!snapshot) return undefined;
  const tiles = (snapshot.tileLayers ?? []).reduce((sum, layer) => sum + (layer.visibleTiles ?? 0), 0);
  const sprites = (snapshot.spritePools ?? []).reduce((sum, pool) => sum + (pool.activeSprites ?? 0), 0);
  const particles = (snapshot.particleLayers ?? []).reduce((sum, layer) => sum + (layer.activeParticles ?? 0), 0);
  return { tiles, sprites, particles };
}

async function sample(name, seconds, everyTickHook) {
  const samples = [];
  for (let i = 0; i < seconds; i++) {
    if (everyTickHook) await everyTickHook(i);
    try {
      const state = await getState();
      const perf = state?.performance;
      if (perf) {
        samples.push({ ...perf, h2d: h2dTotals(state) });
      }
    } catch {
      // missed sample; keep going
    }
    await sleep(1000);
  }
  return summarize(name, samples);
}

function summarize(name, samples) {
  const fpsValues = samples.map(sample => sample.fps).filter(v => v > 0);
  const stat = key => {
    const values = samples.map(sample => sample[key]).filter(v => typeof v === 'number');
    if (values.length === 0) return { avg: 0, max: 0 };
    return {
      avg: Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10,
      max: Math.max(...values),
    };
  };
  const h2dSamples = samples.map(sample => sample.h2d).filter(Boolean);
  const maxH2d = key => (h2dSamples.length ? Math.max(...h2dSamples.map(s => s[key])) : 0);
  return {
    name,
    samples: samples.length,
    fpsMin: fpsValues.length ? Math.min(...fpsValues) : 0,
    fpsAvg: fpsValues.length ? Math.round(fpsValues.reduce((a, b) => a + b, 0) / fpsValues.length) : 0,
    frameMs: stat('lastFrameMs'),
    updateMs: stat('lastUpdateMs'),
    renderMs: stat('lastRenderMs'),
    presentMs: stat('lastPresentMs'),
    maxTiles: maxH2d('tiles'),
    maxSprites: maxH2d('sprites'),
    maxParticles: maxH2d('particles'),
    raw: samples,
  };
}

async function waitFor(predicate, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const state = await getState();
      if (predicate(state)) return state;
    } catch {
      // retry
    }
    await sleep(1000);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function main() {
  await wsReady();
  console.log('connected to debugger proxy; relaunching channel...');
  await fetch(`http://${ROKU_IP}:8060/launch/dev`, { method: 'POST' }).catch(() => undefined);
  const boot = await waitFor(state => state?.currentGameId === GAME_ID, 60000, 'shooter to boot');
  console.log(`device screen ${boot.screen?.width}x${boot.screen?.height}`);

  const results = [];
  await sleep(2000);
  results.push(await sample('title-menu', 8));

  console.log('starting level...');
  await ecp('Select');
  await waitFor(state => state?.hosanna2d, 30000, 'level world to build');
  await sleep(3000);
  results.push(await sample('gameplay-scroll+autofire', 20));

  console.log('active movement...');
  results.push(await sample('gameplay-active-movement', 14, async i => {
    await ecp(i % 4 < 2 ? 'Left' : 'Right');
  }));

  console.log('hyperspace...');
  await ecp('Fwd');
  results.push(await sample('hyperspace-boost', 4));
  await sleep(6000); // decay back to base speed

  console.log('paused overlay...');
  await ecp('Play');
  await sleep(500);
  results.push(await sample('paused-menu', 6));
  await ecp('Play');

  const device = `${boot.screen?.width}x${boot.screen?.height}`;
  const lines = [
    `| Scenario | fps min/avg | frame ms avg/max | update ms avg/max | render ms avg/max | present ms avg/max | tiles | sprites | particles |`,
    `|---|---|---|---|---|---|---|---|---|`,
  ];
  for (const result of results) {
    lines.push(`| ${result.name} | ${result.fpsMin}/${result.fpsAvg} | ${result.frameMs.avg}/${result.frameMs.max} | ${result.updateMs.avg}/${result.updateMs.max} | ${result.renderMs.avg}/${result.renderMs.max} | ${result.presentMs.avg}/${result.presentMs.max} | ${result.maxTiles} | ${result.maxSprites} | ${result.maxParticles} |`);
  }
  const table = lines.join('\n');
  console.log('\n== Hs2d perf baseline (' + device + ') ==\n');
  console.log(table);
  await fs.writeFile('docs/hs2d-perf-baseline.json', JSON.stringify({ capturedAt: new Date().toISOString(), device, gameId: GAME_ID, results }, null, 2));
  console.log('\nwrote docs/hs2d-perf-baseline.json');
  ws.close();
}

main().catch(error => {
  console.error(error.message ?? error);
  ws.close();
  process.exit(1);
});
