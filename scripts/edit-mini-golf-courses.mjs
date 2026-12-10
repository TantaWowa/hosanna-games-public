import fs from 'node:fs/promises';
import path from 'node:path';

const TILE = 48;
const WIDTH = 36;
const HEIGHT = 18;
const LEVELS_DIR = path.join('asset-bundles', 'mini-golf', 'levels');

const GID = {
  fairway: 1,
  rough: 2,
  green: 3,
  sand: 4,
  water: 5,
  wall: 6,
  bridge: 7,
  tee: 8,
  plateau: 12,
  rampW: 17,
  ice: 18,
  honey: 19,
  road: 20,
  flumeN: 21,
  flumeS: 22,
  flumeE: 23,
  flumeW: 24,
};

const COURSE_INDEX = [
  { file: 'course-1.json', name: 'Mushroom Meadow' },
  { file: 'course-2.json', name: 'Rainbow Canal' },
  { file: 'course-3.json', name: 'Castle Loop' },
  { file: 'course-4.json', name: 'Serpent Run' },
  { file: 'course-5.json', name: 'Volcano Ridge' },
  { file: 'course-6.json', name: 'Twin Bridges' },
  { file: 'course-7.json', name: 'Flume Falls' },
  { file: 'course-8.json', name: 'Rushhour Ravine' },
];

function stringProp(name, value) {
  return { name, type: 'string', value };
}

function intProp(name, value) {
  return { name, type: 'int', value };
}

function pointObject(name, type, cellX, cellY, properties = []) {
  const object = {
    id: 0,
    name,
    type,
    x: cellX * TILE + TILE / 2,
    y: cellY * TILE + TILE / 2,
    width: 0,
    height: 0,
    point: true,
    visible: true,
  };
  if (properties.length > 0) {
    object.properties = properties;
  }
  return object;
}

function getLayer(map, name, type) {
  const layer = (map.layers ?? []).find((candidate) => candidate.name === name && candidate.type === type);
  if (!layer) {
    throw new Error(`${map.properties?.find((property) => property.name === 'courseName')?.value ?? 'course'}: missing ${name} ${type}`);
  }
  return layer;
}

function patchTile(map, cellX, cellY, gid) {
  if (cellX < 0 || cellX >= map.width || cellY < 0 || cellY >= map.height) {
    throw new Error(`tile patch out of bounds: ${cellX},${cellY}`);
  }
  const courseLayer = getLayer(map, 'course', 'tilelayer');
  courseLayer.data[cellY * map.width + cellX] = gid;
}

function patchTiles(map, cells, gid) {
  for (let i = 0; i < cells.length; i++) {
    patchTile(map, cells[i][0], cells[i][1], gid);
  }
}

function upsertEntity(map, name, type, cellX, cellY, properties = []) {
  const entities = getLayer(map, 'entities', 'objectgroup');
  let entity = entities.objects.find((candidate) => candidate.name === name);
  if (!entity) {
    entity = { id: 0 };
    entities.objects.push(entity);
  }
  const replacement = pointObject(name, type, cellX, cellY, properties);
  for (const key of Object.keys(entity)) {
    delete entity[key];
  }
  Object.assign(entity, replacement);
}

function normalizeIds(map) {
  for (let i = 0; i < map.layers.length; i++) {
    map.layers[i].id = i + 1;
  }
  map.nextlayerid = map.layers.length + 1;
  let nextObjectId = 1;
  for (let i = 0; i < map.layers.length; i++) {
    const layer = map.layers[i];
    if (!layer.objects) {
      continue;
    }
    for (let j = 0; j < layer.objects.length; j++) {
      layer.objects[j].id = nextObjectId;
      nextObjectId += 1;
    }
  }
  map.nextobjectid = nextObjectId;
}

async function readCourse(fileName) {
  const filePath = path.join(LEVELS_DIR, fileName);
  return JSON.parse(await fs.readFile(filePath, 'utf8'));
}

async function writeCourse(fileName, map) {
  normalizeIds(map);
  const filePath = path.join(LEVELS_DIR, fileName);
  await fs.writeFile(filePath, JSON.stringify(map));
}

async function patchExistingCourses() {
  const course1 = await readCourse('course-1.json');
  upsertEntity(course1, 'm7-mushroom-mole-west', 'mole', 13, 10);
  upsertEntity(course1, 'm7-mushroom-mole-east', 'mole', 21, 11);
  await writeCourse('course-1.json', course1);

  const course2 = await readCourse('course-2.json');
  patchTiles(course2, [[19, 8], [19, 9], [19, 10], [19, 11]], GID.flumeS);
  upsertEntity(course2, 'm7-rainbow-mole-approach', 'mole', 14, 10);
  await writeCourse('course-2.json', course2);

  const course3 = await readCourse('course-3.json');
  const roadCells = [];
  for (let x = 3; x <= 32; x++) {
    roadCells.push([x, 9]);
  }
  patchTiles(course3, roadCells, GID.road);
  upsertEntity(course3, 'm7-castle-teleporter-west', 'teleporter', 9, 6, [stringProp('pairId', 'castle')]);
  upsertEntity(course3, 'm7-castle-teleporter-east', 'teleporter', 29, 6, [stringProp('pairId', 'castle')]);
  upsertEntity(course3, 'm7-castle-road-car', 'car', 12, 9, [stringProp('patrol', 'horizontal')]);
  await writeCourse('course-3.json', course3);

  const course4 = await readCourse('course-4.json');
  patchTiles(course4, [[27, 9], [28, 9], [29, 9]], GID.honey);
  upsertEntity(course4, 'm7-serpent-mid-island-cannon', 'cannon', 15, 8);
  await writeCourse('course-4.json', course4);

  const course5 = await readCourse('course-5.json');
  patchTiles(course5, [[13, 5], [14, 5], [22, 5], [23, 5], [21, 6]], GID.ice);
  await writeCourse('course-5.json', course5);

  const course6 = await readCourse('course-6.json');
  upsertEntity(course6, 'm7-twin-bridges-central-windmill', 'windmill', 16, 9);
  await writeCourse('course-6.json', course6);
}

function createBaseData() {
  const data = new Array(WIDTH * HEIGHT).fill(GID.rough);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (x === 0 || y === 0 || x === WIDTH - 1 || y === HEIGHT - 1) {
        data[y * WIDTH + x] = GID.wall;
      }
    }
  }
  return data;
}

function setTile(data, cellX, cellY, gid) {
  data[cellY * WIDTH + cellX] = gid;
}

function fillRect(data, x1, y1, x2, y2, gid) {
  for (let y = y1; y <= y2; y++) {
    for (let x = x1; x <= x2; x++) {
      setTile(data, x, y, gid);
    }
  }
}

function setCells(data, cells, gid) {
  for (let i = 0; i < cells.length; i++) {
    setTile(data, cells[i][0], cells[i][1], gid);
  }
}

function createMap(courseName, par, data, anchors, entities) {
  const map = {
    type: 'map',
    orientation: 'orthogonal',
    renderorder: 'right-down',
    infinite: false,
    width: WIDTH,
    height: HEIGHT,
    tilewidth: TILE,
    tileheight: TILE,
    properties: [
      stringProp('courseName', courseName),
      intProp('par', par),
    ],
    tilesets: [],
    layers: [
      {
        id: 1,
        name: 'course',
        type: 'tilelayer',
        visible: true,
        width: WIDTH,
        height: HEIGHT,
        data,
      },
      {
        id: 2,
        name: 'anchors',
        type: 'objectgroup',
        visible: true,
        objects: anchors,
      },
      {
        id: 3,
        name: 'entities',
        type: 'objectgroup',
        visible: true,
        objects: entities,
      },
    ],
    nextlayerid: 4,
    nextobjectid: 1,
  };
  normalizeIds(map);
  return map;
}

function buildFlumeFalls() {
  const data = createBaseData();

  fillRect(data, 3, 13, 6, 15, GID.plateau);
  fillRect(data, 7, 13, 9, 15, GID.fairway);
  setTile(data, 4, 14, GID.tee);
  setTile(data, 7, 14, GID.rampW);

  setCells(data, [[8, 14], [9, 14], [10, 14], [11, 14], [12, 14], [13, 14], [14, 14]], GID.flumeE);
  setCells(data, [[15, 14], [15, 13], [15, 12], [15, 11]], GID.flumeN);
  setCells(data, [[16, 10], [17, 10], [18, 10], [19, 10], [20, 10], [21, 10], [22, 10], [23, 10], [24, 10], [25, 10], [26, 10]], GID.flumeE);
  setCells(data, [[27, 10], [27, 11], [27, 12], [27, 13], [27, 14]], GID.flumeS);
  setCells(data, [[26, 14], [25, 14], [24, 14], [23, 14], [22, 14], [21, 14], [20, 14]], GID.flumeW);
  fillRect(data, 16, 11, 26, 13, GID.fairway);
  fillRect(data, 28, 12, 29, 14, GID.ice);
  fillRect(data, 30, 12, 33, 15, GID.green);
  fillRect(data, 29, 10, 33, 11, GID.fairway);
  setTile(data, 31, 14, GID.green);

  const anchors = [
    pointObject('tee', 'tee', 4, 14),
    pointObject('hole', 'hole', 31, 14),
  ];
  const entities = [
    pointObject('flume-falls-key', 'key', 10, 14),
    pointObject('flume-falls-gate', 'gate', 30, 11),
    pointObject('flume-falls-gem', 'gem', 32, 11),
    pointObject('flume-falls-windmill-exit', 'windmill', 28, 13),
    pointObject('flume-falls-mole-left', 'mole', 17, 12),
    pointObject('flume-falls-mole-right', 'mole', 25, 13),
  ];

  return createMap('Flume Falls', 4, data, anchors, entities);
}

function buildRushhourRavine() {
  const data = createBaseData();

  fillRect(data, 1, 6, 34, 12, GID.fairway);
  fillRect(data, 1, 7, 34, 7, GID.road);
  fillRect(data, 1, 9, 34, 9, GID.road);
  fillRect(data, 1, 11, 34, 11, GID.road);

  fillRect(data, 2, 13, 12, 15, GID.fairway);
  fillRect(data, 13, 13, 26, 15, GID.honey);
  fillRect(data, 2, 5, 17, 5, GID.honey);
  fillRect(data, 18, 5, 26, 6, GID.fairway);
  fillRect(data, 27, 4, 31, 6, GID.water);
  fillRect(data, 27, 6, 31, 6, GID.bridge);
  fillRect(data, 32, 4, 34, 6, GID.green);
  setTile(data, 3, 14, GID.tee);

  const anchors = [
    pointObject('tee', 'tee', 3, 14),
    pointObject('hole', 'hole', 33, 5),
  ];
  const patrolRight = [stringProp('patrol', 'horizontal'), stringProp('direction', 'right')];
  const patrolLeft = [stringProp('patrol', 'horizontal'), stringProp('direction', 'left')];
  const entities = [
    pointObject('rushhour-car-lower-a', 'car', 3, 11, patrolRight),
    pointObject('rushhour-car-lower-b', 'car', 15, 11, patrolRight),
    pointObject('rushhour-car-lower-c', 'car', 27, 11, patrolRight),
    pointObject('rushhour-car-middle-a', 'car', 7, 9, patrolLeft),
    pointObject('rushhour-car-middle-b', 'car', 19, 9, patrolLeft),
    pointObject('rushhour-car-middle-c', 'car', 31, 9, patrolLeft),
    pointObject('rushhour-car-upper-a', 'car', 11, 7, patrolRight),
    pointObject('rushhour-car-upper-b', 'car', 23, 7, patrolRight),
    pointObject('rushhour-car-upper-c', 'car', 33, 7, patrolRight),
    pointObject('rushhour-teleporter-start', 'teleporter', 7, 14, [stringProp('pairId', 'rush')]),
    pointObject('rushhour-teleporter-exit', 'teleporter', 22, 5, [stringProp('pairId', 'rush')]),
    pointObject('rushhour-cannon-finale', 'cannon', 25, 5),
    pointObject('rushhour-fire-pickup', 'powerup', 14, 10, [stringProp('variant', 'fire')]),
    pointObject('rushhour-enemy-shoulder-a', 'enemy', 18, 8),
    pointObject('rushhour-enemy-shoulder-b', 'enemy', 22, 12),
    pointObject('rushhour-ravine-gem', 'gem', 33, 4),
  ];

  return createMap('Rushhour Ravine', 5, data, anchors, entities);
}

async function writeNewCourses() {
  await writeCourse('course-7.json', buildFlumeFalls());
  await writeCourse('course-8.json', buildRushhourRavine());
}

async function writeIndex() {
  await fs.writeFile(path.join(LEVELS_DIR, 'index.json'), JSON.stringify(COURSE_INDEX));
}

async function main() {
  await patchExistingCourses();
  await writeNewCourses();
  await writeIndex();
  console.log('mini-golf M7 course edits applied');
}

await main();
