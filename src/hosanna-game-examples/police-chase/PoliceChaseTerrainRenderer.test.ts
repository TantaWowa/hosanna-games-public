import { describe, expect, it } from 'vitest';
import { PoliceChaseCity } from './PoliceChaseCity';
import { buildPoliceChaseTerrainKinds, regionIndexForCell } from './PoliceChaseTerrainRenderer';

describe('PoliceChaseTerrainRenderer tile selection', () => {
  it('builds one retained HS2D tile kind for every city cell', () => {
    const city = new PoliceChaseCity();
    const kinds = buildPoliceChaseTerrainKinds(city);

    expect(kinds).toHaveLength(city.width * city.height);
    expect(Math.min(...kinds)).toBe(0);
    expect(Math.max(...kinds)).toBeLessThan(11);
  });

  it('restores clean road tiles and selects markings from avenue direction', () => {
    const city = new PoliceChaseCity();

    // Middle of a three-wide north/south avenue.
    expect(city.kindAtCell(3, 8)).toBe('road');
    expect(regionIndexForCell(city, 3, 8)).toBe(1);

    // Middle of a three-wide east/west street.
    expect(city.kindAtCell(8, 3)).toBe('road');
    expect(regionIndexForCell(city, 8, 3)).toBe(2);

    // Intersections stay plain rather than drawing both sets of markings.
    expect(city.kindAtCell(3, 3)).toBe('road');
    expect(regionIndexForCell(city, 3, 3)).toBe(0);
  });

  it('keeps road cells off the city-tiles-v1 road frame', () => {
    const city = new PoliceChaseCity();
    for (let y = 0; y < city.height; y++) {
      for (let x = 0; x < city.width; x++) {
        if (city.kindAtCell(x, y) === 'road') {
          expect(regionIndexForCell(city, x, y)).toBeLessThan(3);
        }
      }
    }
  });
});
