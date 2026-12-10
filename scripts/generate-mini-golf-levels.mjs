// Normalizes the mini-golf Tiled maps and regenerates their Roku-friendly
// runtime data cache:
//  - asset-bundles/mini-golf/images/tile-atlas.png
//  - asset-bundles/mini-golf/levels/course-N.json
//  - asset-bundles/mini-golf/levels/index.json
//  - src/hosanna-game-examples/mini-golf/MiniGolfCourseData.generated.ts
//
// The Tiled JSON maps are the source of truth. Do not author mini-golf courses
// in TypeScript rows; edit the maps, then rerun this script.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const TILE = 48;
const BUNDLE = 'asset-bundles/mini-golf';
const LEVELS_DIR = path.join(BUNDLE, 'levels');
const ASSET_MANIFEST = path.join(BUNDLE, 'asset-bundle.json');
const GENERATED_DATA = 'src/hosanna-game-examples/mini-golf/MiniGolfCourseData.generated.ts';

const TILE_DEFINITIONS = [
  terrain('fairway', 'fairway', 1, { rollFriction: 1.08, landingRestitution: 0.48 }),
  terrain('rough', 'rough', 2, { rollFriction: 1.7, landingRestitution: 0.3 }),
  terrain('green', 'green', 3, { rollFriction: 0.82, landingRestitution: 0.55 }),
  terrain('sand', 'sand', 4, { rollFriction: 2.8, landingRestitution: 0.1 }),
  terrain('water', 'water', 5, { rollFriction: 1.08, landingRestitution: 0.48 }),
  terrain('wall', 'wall', 6, { groundBlocking: true, airBlocking: 'clearance', clearance: 42, solid: true }),
  terrain('bridge', 'bridge', 7, { rollFriction: 1.08, landingRestitution: 0.48 }),
  terrain('tee', 'tee', 8, { rollFriction: 1.08, landingRestitution: 0.48 }),
  terrain('flower', 'flower', 9, { rollFriction: 1.7, landingRestitution: 0.3 }),
  terrain('bumper', 'bumper', 10, { groundBlocking: true, airBlocking: 'clearance', clearance: 18 }),
  terrain('tunnel', 'tunnel', 11, { rollFriction: 0.95, airBlocking: 'always' }),
  terrain('plateau', 'plateau', 12, { groundHeight: 36 }),
  terrain('plateauEdge', 'plateau-edge', 13, { groundHeight: 36 }),
  terrain('rampN', 'ramp-n', 14, { rampUpX: 0, rampUpY: -1, targetHeight: 36 }),
  terrain('rampS', 'ramp-s', 15, { rampUpX: 0, rampUpY: 1, targetHeight: 36 }),
  terrain('rampE', 'ramp-e', 16, { rampUpX: 1, rampUpY: 0, targetHeight: 36 }),
  terrain('rampW', 'ramp-w', 17, { rampUpX: -1, rampUpY: 0, targetHeight: 36 }),
  terrain('ice', 'ice', 18, { rollFriction: 0.12, landingRestitution: 0.6 }),
  terrain('honey', 'honey', 19, { rollFriction: 6.0, landingRestitution: 0.02 }),
  terrain('road', 'road', 20, { rollFriction: 0.9, landingRestitution: 0.5 }),
  terrain('flumeN', 'flume-n', 21, { rollFriction: 0.4, landingRestitution: 0.2, flowX: 0, flowY: -1 }),
  terrain('flumeS', 'flume-s', 22, { rollFriction: 0.4, landingRestitution: 0.2, flowX: 0, flowY: 1 }),
  terrain('flumeE', 'flume-e', 23, { rollFriction: 0.4, landingRestitution: 0.2, flowX: 1, flowY: 0 }),
  terrain('flumeW', 'flume-w', 24, { rollFriction: 0.4, landingRestitution: 0.2, flowX: -1, flowY: 0 }),
];

const TILE_BY_GID = new Map(TILE_DEFINITIONS.map((definition) => [definition.gid, definition]));

function terrain(kind, fileName, gid, overrides = {}) {
  return {
    kind,
    fileName,
    gid,
    uri: `pkg:/asset-bundles/mini-golf/images/${fileName}.png`,
    rollFriction: 1.08,
    landingRestitution: 0.48,
    groundHeight: 0,
    targetHeight: 0,
    rampUpX: 0,
    rampUpY: 0,
    flowX: 0,
    flowY: 0,
    groundBlocking: false,
    airBlocking: 'none',
    clearance: 0,
    solid: false,
    ...overrides,
  };
}

function toTiledProperties(definition) {
  return [
    stringProp('kind', definition.kind),
    floatProp('rollFriction', definition.rollFriction),
    floatProp('landingRestitution', definition.landingRestitution),
    intProp('groundHeight', definition.groundHeight),
    intProp('targetHeight', definition.targetHeight),
    intProp('rampUpX', definition.rampUpX),
    intProp('rampUpY', definition.rampUpY),
    floatProp('flowX', definition.flowX),
    floatProp('flowY', definition.flowY),
    boolProp('groundBlocking', definition.groundBlocking),
    stringProp('airBlocking', definition.airBlocking),
    intProp('clearance', definition.clearance),
    boolProp('solid', definition.solid),
  ];
}

function stringProp(name, value) {
  return { name, type: 'string', value };
}

function intProp(name, value) {
  return { name, type: 'int', value };
}

function floatProp(name, value) {
  return { name, type: 'float', value };
}

function boolProp(name, value) {
  return { name, type: 'bool', value };
}

function normalizeMap(map, fileName) {
  map.type = 'map';
  map.orientation = 'orthogonal';
  map.renderorder = 'right-down';
  map.infinite = false;
  map.tilewidth = TILE;
  map.tileheight = TILE;
  map.tilesets = [normalizeTileset()];
  map.properties = normalizeMapProperties(map.properties ?? [], map, fileName);
  const courseLayer = getLayer(map, 'course', 'tilelayer');
  if (!courseLayer) {
    throw new Error(`${fileName}: missing course tile layer`);
  }
  courseLayer.width = map.width;
  courseLayer.height = map.height;
  courseLayer.properties = [
    stringProp('hs2d:mode', 'static'),
    stringProp('hs2d:clearColor', '#ff4cbc5e'),
    stringProp('hs2d:viewportClearColor', '#ff6fc4ef'),
  ];
  ensureObjectGroup(map, 'anchors', 'anchors');
  ensureObjectGroup(map, 'entities', 'entities');
  normalizeLayerIds(map);
  return map;
}

function normalizeTileset() {
  return {
    firstgid: 1,
    name: 'mini-golf-tiles',
    image: '../images/tile-atlas.png',
    columns: TILE_DEFINITIONS.length,
    tilecount: TILE_DEFINITIONS.length,
    tilewidth: TILE,
    tileheight: TILE,
    imagewidth: TILE * TILE_DEFINITIONS.length,
    imageheight: TILE,
    tiles: TILE_DEFINITIONS.map((definition) => ({
      id: definition.gid - 1,
      properties: toTiledProperties(definition),
    })),
  };
}

function normalizeMapProperties(properties, map, fileName) {
  const propertyMap = new Map(properties.map((property) => [property.name, property]));
  const courseName = propertyMap.get('courseName')?.value;
  if (typeof courseName !== 'string' || courseName.length === 0) {
    throw new Error(`${fileName}: missing courseName map property`);
  }
  const par = propertyMap.get('par')?.value;
  if (typeof par !== 'number' || !Number.isInteger(par)) {
    throw new Error(`${fileName}: missing par map property`);
  }
  return [
    stringProp('hs2d:clearColor', '#ff6fc4ef'),
    stringProp('courseName', courseName),
    intProp('par', par),
  ];
}

function getLayer(map, name, type) {
  return (map.layers ?? []).find((layer) => layer.name === name && layer.type === type);
}

function ensureObjectGroup(map, name, role) {
  const layer = getLayer(map, name, 'objectgroup');
  if (!layer) {
    throw new Error(`${map.properties?.find((property) => property.name === 'courseName')?.value ?? 'course'}: missing ${name} object group`);
  }
  layer.visible = true;
  layer.properties = [stringProp('hs2d:role', role)];
  layer.objects = layer.objects ?? [];
  return layer;
}

function normalizeLayerIds(map) {
  for (let i = 0; i < map.layers.length; i++) {
    map.layers[i].id = i + 1;
  }
  map.nextlayerid = map.layers.length + 1;
  let nextObjectId = 1;
  for (const layer of map.layers) {
    if (layer.objects) {
      for (const object of layer.objects) {
        object.id = nextObjectId++;
      }
    }
  }
  map.nextobjectid = nextObjectId;
}

function propMap(properties = []) {
  const result = {};
  for (const property of properties) {
    result[property.name] = property.value;
  }
  return result;
}

function toCourseDefinition(map, fileName) {
  const courseLayer = getLayer(map, 'course', 'tilelayer');
  const anchors = getLayer(map, 'anchors', 'objectgroup');
  const entities = getLayer(map, 'entities', 'objectgroup');
  const properties = propMap(map.properties);
  const courseName = properties.courseName;
  const tee = findPoint(anchors, 'tee', fileName);
  const hole = findPoint(anchors, 'hole', fileName);
  const tileGids = courseLayer.data;
  return {
    file: fileName,
    name: courseName,
    par: properties.par,
    width: map.width,
    height: map.height,
    tileWidth: map.tilewidth,
    tileHeight: map.tileheight,
    tee,
    hole,
    tileGids,
    tileKinds: tileGids.map((gid) => {
      const definition = TILE_BY_GID.get(gid);
      if (!definition) throw new Error(`${fileName}: unknown gid ${gid}`);
      return definition.kind;
    }),
    entities: entities.objects.map((object) => toEntityDefinition(object, fileName)),
  };
}

function findPoint(group, name, fileName) {
  const object = group.objects.find((candidate) => candidate.name === name || candidate.type === name);
  if (!object) throw new Error(`${fileName}: missing ${name} anchor`);
  return { x: object.x, y: object.y };
}

function toEntityDefinition(object, fileName) {
  const properties = propMap(object.properties ?? []);
  const type = object.type;
  if (!['coin', 'powerup', 'enemy', 'gate', 'key', 'gem', 'car', 'windmill', 'mole', 'teleporter', 'cannon'].includes(type)) {
    throw new Error(`${fileName}: unsupported mini-golf entity type '${type}'`);
  }
  const cellX = Math.floor(object.x / TILE);
  const cellY = Math.floor(object.y / TILE);
  let patrolDx = 0;
  let patrolDy = 0;
  if (type === 'car') {
    const carName = object.name || `car-${cellX}-${cellY}`;
    if (properties.patrol === 'vertical') {
      throw new Error(`${fileName}: car entity '${carName}' supports only horizontal patrol`);
    }
    if (properties.patrol !== 'horizontal') {
      throw new Error(`${fileName}: car entity '${carName}' requires horizontal patrol`);
    }
    const direction = typeof properties.direction === 'string' ? properties.direction : 'right';
    if (direction === 'left') {
      patrolDx = -1;
    } else if (direction === 'right') {
      patrolDx = 1;
    } else {
      throw new Error(`${fileName}: car entity '${carName}' direction must be left or right`);
    }
  } else if (properties.patrol === 'horizontal') {
    patrolDx = 1;
  } else if (properties.patrol === 'vertical') {
    patrolDy = 1;
  }
  return {
    id: object.name || `${type}-${cellX}-${cellY}`,
    type,
    variant: typeof properties.variant === 'string' ? properties.variant : '',
    pairId: typeof properties.pairId === 'string' ? properties.pairId : '',
    cellX,
    cellY,
    x: object.x,
    y: object.y,
    width: object.width ?? 0,
    height: object.height ?? 0,
    patrolDx,
    patrolDy,
  };
}

function toRuntimeTerrainDefinition(definition) {
  const { fileName, ...runtimeDefinition } = definition;
  return runtimeDefinition;
}

async function writeGeneratedCourseData(courses) {
  const content = `// Generated by scripts/generate-mini-golf-levels.mjs from asset-bundles/mini-golf/levels/*.json.\n` +
    `// The Tiled JSON maps are the authoring source; do not edit this file by hand.\n` +
    `import type { MiniGolfCourseDefinition, MiniGolfTerrainTileDefinition } from './MiniGolfCourseData';\n\n` +
    `export const MINI_GOLF_TERRAIN_TILES: MiniGolfTerrainTileDefinition[] = ${JSON.stringify(TILE_DEFINITIONS.map(toRuntimeTerrainDefinition), null, 2)};\n\n` +
    `export const MINI_GOLF_COURSES: MiniGolfCourseDefinition[] = ${JSON.stringify(courses, null, 2)};\n`;
  await fs.writeFile(GENERATED_DATA, content);
}

async function syncBundleLevelAssets(index) {
  const manifest = JSON.parse(await fs.readFile(ASSET_MANIFEST, 'utf8'));
  const bundledFiles = new Set(manifest.assets.map((asset) => asset.fileName));

  for (const entry of index) {
    const fileName = `levels/${entry.file}`;
    if (bundledFiles.has(fileName)) continue;
    manifest.assets.push({
      key: `mini-golf.levels.${entry.file.replace(/\.json$/, '')}`,
      url: `/asset-bundles/mini-golf/${fileName}`,
      fileName,
      required: false,
    });
  }

  await fs.writeFile(ASSET_MANIFEST, JSON.stringify(manifest));
}

async function main() {
  const indexPath = path.join(LEVELS_DIR, 'index.json');
  const existingIndex = JSON.parse(await fs.readFile(indexPath, 'utf8'));
  const courses = [];

  const composites = TILE_DEFINITIONS.map((definition, i) => ({
    input: path.join(BUNDLE, 'images', `${definition.fileName}.png`),
    left: i * TILE,
    top: 0,
  }));
  await sharp({
    create: {
      width: TILE * TILE_DEFINITIONS.length,
      height: TILE,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(composites)
    .png()
    .toFile(path.join(BUNDLE, 'images', 'tile-atlas.png'));

  for (const entry of existingIndex) {
    const fileName = entry.file;
    const filePath = path.join(LEVELS_DIR, fileName);
    const normalizedMap = normalizeMap(JSON.parse(await fs.readFile(filePath, 'utf8')), fileName);
    const course = toCourseDefinition(normalizedMap, fileName);
    courses.push(course);
    await fs.writeFile(filePath, JSON.stringify(normalizedMap));
    console.log(`${fileName}: '${course.name}' ${course.width}x${course.height}, ${course.entities.length} entities`);
  }

  const index = courses.map((course) => ({ file: course.file, name: course.name }));
  await fs.writeFile(indexPath, JSON.stringify(index));
  await syncBundleLevelAssets(index);
  await writeGeneratedCourseData(courses);
  console.log(`index.json: ${index.length} courses`);
  console.log(`tile-atlas.png: ${TILE_DEFINITIONS.length} tiles in gid order`);
  console.log(`${GENERATED_DATA}: ${courses.length} courses`);
}

await main();
