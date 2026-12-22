import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HERO_PHOTOS, placeHero, slicesOf } from '../src/heroPhotos';

describe('home page photos', () => {
  it('has a file for each photo, and three for phones', () => {
    for (const p of HERO_PHOTOS) expect(existsSync(`public${p.src}`), p.src).toBe(true);
    expect(HERO_PHOTOS.filter((p) => p.phone)).toHaveLength(3);
  });

  it('keeps every head in the picture and fills the slice', () => {
    for (const p of HERO_PHOTOS) {
      const { zoom } = placeHero(p);
      expect(p.at, p.src).toBeGreaterThan(0.05);
      expect(p.at + zoom * (p.chin - p.top), p.src).toBeLessThan(0.7);
      expect(p.at - zoom * p.top, p.src).toBeLessThanOrEqual(1e-9); // no gap above
      expect(p.at + zoom * (1 - p.top), p.src).toBeGreaterThanOrEqual(1 - 1e-9); // or below
    }
  });

  it('lays the slices edge to edge', () => {
    const slices = slicesOf(HERO_PHOTOS);
    slices.forEach((s, i) => expect(s.start).toBeCloseTo(i ? slices[i - 1]!.start + slices[i - 1]!.share : 0));
    const last = slices.at(-1)!;
    expect(last.start + last.share).toBeCloseTo(1);
  });
});
