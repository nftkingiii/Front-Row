import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HERO_PHOTOS, placeHero } from '../src/heroPhotos';

describe('home page photos', () => {
  it('has a file for each photo, and three for phones', () => {
    for (const p of HERO_PHOTOS) expect(existsSync(`public${p.src}`), p.src).toBe(true);
    expect(HERO_PHOTOS.filter((p) => p.phone)).toHaveLength(3);
  });

  it('keeps every head in the picture and fills the slice', () => {
    HERO_PHOTOS.forEach((p, i) => {
      const { y, zoom } = placeHero(p, i);
      expect(y).toBeGreaterThan(0.05);
      expect(y + zoom * (p.chin - p.top)).toBeLessThan(0.7);
      expect(y - zoom * p.top).toBeLessThanOrEqual(1e-9); // no gap above
      expect(y + zoom * (1 - p.top)).toBeGreaterThanOrEqual(1 - 1e-9); // or below
    });
  });
});
