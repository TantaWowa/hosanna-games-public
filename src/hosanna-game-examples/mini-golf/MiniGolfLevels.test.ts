import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Hs2dLevel } from '@hs-src/hosanna-game/hosanna2d/level/Hs2dLevel';
import { parseTiledJsonLevel } from '@hs-src/hosanna-game/hosanna2d/level/Hs2dTiledLevel';
import { MINI_GOLF_COURSES } from './MiniGolfCourseData.generated';
import { miniGolfGidToTile } from './MiniGolfTerrain';

/**
 * Mini-golf map contract: Tiled JSON is the course source of truth. The maps
 * must parse through the canonical engine parser with static course tiles,
 * terrain behavior properties, tee/hole anchors, and entity object layers.
 */

const COURSE_COUNT = 8;
const SUPPORTED_ENTITY_TYPES = new Set(['coin', 'powerup', 'enemy', 'gate', 'key', 'gem', 'car', 'windmill', 'mole', 'teleporter', 'cannon']);
const NEW_TILE_KINDS_BY_GID = new Map([
  [18, 'ice'],
  [19, 'honey'],
  [20, 'road'],
  [21, 'flumeN'],
  [22, 'flumeS'],
  [23, 'flumeE'],
  [24, 'flumeW'],
]);

interface RawTiledObject {
  name?: string;
  type?: string;
}

interface RawTiledLayer {
  name: string;
  type: string;
  data?: number[];
  objects?: RawTiledObject[];
}

interface RawTiledMap {
  layers: RawTiledLayer[];
}

interface AssetBundleManifest {
  assets: Array<{ fileName: string }>;
}

interface CourseIndexEntry {
  file: string;
}

function loadCourse(index: number): Hs2dLevel {
  const json = readFileSync(join(process.cwd(), `asset-bundles/mini-golf/levels/course-${index}.json`), 'utf8');
  return new Hs2dLevel(parseTiledJsonLevel(json));
}

function loadRawCourse(index: number): RawTiledMap {
  return JSON.parse(readFileSync(join(process.cwd(), `asset-bundles/mini-golf/levels/course-${index}.json`), 'utf8')) as RawTiledMap;
}

function loadCourseIndex(): CourseIndexEntry[] {
  return JSON.parse(readFileSync(join(process.cwd(), 'asset-bundles/mini-golf/levels/index.json'), 'utf8')) as CourseIndexEntry[];
}

function loadBundleManifest(): AssetBundleManifest {
  return JSON.parse(readFileSync(join(process.cwd(), 'asset-bundles/mini-golf/asset-bundle.json'), 'utf8')) as AssetBundleManifest;
}

function getRawLayer(map: RawTiledMap, name: string, type: string): RawTiledLayer {
  const layer = map.layers.find(candidate => candidate.name === name && candidate.type === type);
  if (!layer) {
    throw new Error(`missing ${name} ${type}`);
  }
  return layer;
}

describe('mini-golf generated Tiled courses', () => {
  it('parses all courses with a static course layer and 48px tiles', () => {
    expect(MINI_GOLF_COURSES).toHaveLength(COURSE_COUNT);
    for (let course = 1; course <= COURSE_COUNT; course++) {
      const level = loadCourse(course);
      expect(level.tileWidth).toBe(48);
      expect(level.tileHeight).toBe(48);
      expect(level.width).toBe(36);
      const courseLayer = level.getTileLayer('course');
      expect(courseLayer).toBeDefined();
      expect(level.getStringProperty(courseLayer!, 'hs2d:mode', 'auto')).toBe('static');
      expect(courseLayer!.tileKinds.length).toBe(level.width * level.height);
    }
  });

  it('packages every indexed course into the Roku asset bundle', () => {
    const bundledFiles = new Set(loadBundleManifest().assets.map((asset) => asset.fileName));

    for (const course of loadCourseIndex()) {
      expect(bundledFiles.has(`levels/${course.file}`)).toBe(true);
    }
  });

  it('has one tee and hole anchor plus supported entity types on every course', () => {
    for (let course = 1; course <= COURSE_COUNT; course++) {
      const level = loadCourse(course);
      const anchors = level.getObjectGroup('anchors');
      const entities = level.getObjectGroup('entities');

      expect(anchors).toBeDefined();
      expect(entities).toBeDefined();
      expect(anchors!.objects.filter(object => object.name === 'tee' || object.type === 'tee')).toHaveLength(1);
      expect(anchors!.objects.filter(object => object.name === 'hole' || object.type === 'hole')).toHaveLength(1);
      for (const object of entities!.objects) {
        expect(SUPPORTED_ENTITY_TYPES.has(object.type)).toBe(true);
      }
    }
  });

  it('uses the new terrain gids on the M7 courses and resolves them to tile kinds', () => {
    const course7Gids = new Set(getRawLayer(loadRawCourse(7), 'course', 'tilelayer').data ?? []);
    const course8Gids = new Set(getRawLayer(loadRawCourse(8), 'course', 'tilelayer').data ?? []);
    const parsedLevel = loadCourse(7);

    for (const [gid, kind] of NEW_TILE_KINDS_BY_GID) {
      expect(course7Gids.has(gid) || course8Gids.has(gid)).toBe(true);
      expect(miniGolfGidToTile(gid)).toBe(kind);
      expect(parsedLevel.getTileProperties(gid - 1)).toMatchObject({ kind });
    }
  });

  it('marks only wall tiles solid (per-tile solid property)', () => {
    const level = loadCourse(1);
    // course 1 row 0 is all '#' walls; the fairway around the tee is not solid
    expect(level.isSolidTile(0, 0, 'course')).toBe(true);
    expect(level.isSolidTile(4 * 48 + 24, 15 * 48 + 24, 'course')).toBe(false);
  });

  it('stores mini-golf terrain behavior on tileset tile properties', () => {
    const level = loadCourse(1);
    const plateau = level.getTileProperties(11);
    const rampN = level.getTileProperties(13);

    expect(plateau).toMatchObject({ kind: 'plateau', groundHeight: 36 });
    expect(rampN).toMatchObject({ kind: 'rampN', targetHeight: 36, rampUpY: -1 });
  });

  it('carries tee and hole anchors matching the sim (course 1: tee 4,15 hole 30,5)', () => {
    const level = loadCourse(1);
    const anchors = level.getObjectGroup('anchors');
    expect(anchors).toBeDefined();
    const tee = anchors!.objects.find(object => object.name === 'tee');
    const hole = anchors!.objects.find(object => object.name === 'hole');
    expect(tee?.x).toBe(4 * 48 + 24);
    expect(tee?.y).toBe(15 * 48 + 24);
    expect(hole?.x).toBe(30 * 48 + 24);
    expect(hole?.y).toBe(5 * 48 + 24);
  });

  it('carries gameplay entities in the Tiled entities object layer', () => {
    const level = loadCourse(3);
    const entities = level.getObjectGroup('entities');

    expect(entities).toBeDefined();
    expect(entities!.objects.some((object) => object.type === 'gate')).toBe(true);
    expect(entities!.objects.some((object) => object.type === 'key')).toBe(true);
    expect(entities!.objects.some((object) => object.type === 'gem')).toBe(true);
  });

  it('names the course in map properties', () => {
    expect(loadCourse(1).getMapStringProperty('courseName', '')).toBe('Mushroom Meadow');
    expect(loadCourse(2).getMapStringProperty('courseName', '')).toBe('Rainbow Canal');
    expect(loadCourse(3).getMapStringProperty('courseName', '')).toBe('Castle Loop');
  });
});
