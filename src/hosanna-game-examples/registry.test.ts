import { describe, expect, it } from 'vitest';
import { GAME_EXAMPLES, findGameExample } from './registry';

describe('findGameExample', () => {
  it('resolves game ids, labels, and aliases', () => {
    expect(findGameExample('parallax-tilemap')).toBeUndefined();
    expect(findGameExample('Parallax Tilemap')).toBeUndefined();
    expect(findGameExample('native parity')).toBeUndefined();
    expect(findGameExample('native rig')?.id).toBe('vertical-shooter');
    expect(findGameExample('shoot em up')?.id).toBe('vertical-shooter');
    expect(findGameExample('native-shoot-em-up')?.id).toBe('vertical-shooter');
    expect(findGameExample('vertical shooter')?.id).toBe('vertical-shooter');
    expect(findGameExample('tettis 2')?.id).toBe('hosantris-2');
    expect(findGameExample('golf 2')?.id).toBe('mini-golf-2');
    expect(findGameExample('raptor')?.id).toBe('hosanaptor');
    expect(findGameExample('raptor shooter')?.id).toBe('hosanaptor');
    expect(findGameExample('controller rig')?.id).toBe('controller-rig');
  });

  it('resolves hyphenated game ids from direct launch query values', () => {
    expect(findGameExample('static tilemap')?.id).toBe('h2d-tilemap-static');
    expect(findGameExample('dynamic tilemap')?.id).toBe('h2d-tilemap-dynamic');
    expect(findGameExample('mini-golf')?.id).toBe('mini-golf-2');
    expect(findGameExample('hosantris')?.id).toBe('hosantris-2');
  });

  it('describes the static tilemap rig as the Roku-safe cached-chunk proof', () => {
    const staticRig = findGameExample('h2d-tilemap-static');

    expect(staticRig?.description).toContain('bounded cached chunks');
    expect(staticRig?.description).toContain('Visible/resident/paint/redraw telemetry');
  });

  it('registers the full Roku-safe sample catalog with menu artwork', () => {
    const ids = GAME_EXAMPLES.map((definition) => definition.id);

    expect(ids).toContain('vertical-shooter');
    expect(ids).not.toContain('parallax-tilemap');
    expect(ids).toContain('hosanario-2');
    expect(ids).toContain('hosanaptor');
    expect(ids).toContain('hosantris-2');
    expect(ids).toContain('mini-golf-2');
    expect(ids).not.toContain('hosantris');
    expect(ids).not.toContain('mini-golf');
    expect(ids).toContain('hosanna-blaster');
    expect(ids).toContain('diagnostic-colliders');
    expect(ids).toContain('controller-rig');
    expect(ids).toContain('diagnostic-text');
    expect(ids).not.toContain('diagnostic-text-effects');
    expect(ids).not.toContain('color-blend');
    expect(findGameExample('hosanaptor')?.assetBundleId).toBe('hosanaptor');
    for (const definition of GAME_EXAMPLES) {
      expect(definition.screenshotUri).toMatch(/^\/asset-bundles\/core\/menu\/screenshots\/.+\.png$/);
      expect(definition.logoUri).toMatch(/^\/asset-bundles\/core\/menu\/logos\/.+\.png$/);
      expect(definition.overview).toBeTruthy();
    }
  });

  it('aliases the old text effects rig id to the unified text rig', () => {
    expect(findGameExample('diagnostic-text')?.id).toBe('diagnostic-text');
    expect(findGameExample('diagnostic-text-effects')?.id).toBe('diagnostic-text');
  });

  it('exposes whole Hs2d games while legacy controllers are still supported', () => {
    for (const definition of GAME_EXAMPLES) {
      expect(definition.createController).toEqual(expect.any(Function));
      expect(definition.createGame).toEqual(expect.any(Function));
    }
  });
});
