// The photos in the slanted cut on the home page. This is the only file to change when they change:
// put the new files in public/hero, list them here from left to right, and set HERO_IS_AI.
// x, top and chin say where the head is in the whole photo, from 0 to 1, so every head shows in full.
export interface HeroPhoto {
  src: string;
  /** width divided by height */
  ratio: number;
  /** middle of the head, from the left edge */
  x: number;
  /** top of the head, hair or hat, from the top edge */
  top: number;
  chin: number;
  /** also shown on a phone, which has room for three */
  phone?: boolean;
}

/** Shows the "AI-generated" line under the picture. Set it to false once these are real photos. */
export const HERO_IS_AI = true;

const standIn = (name: string, phone = false): HeroPhoto =>
  ({ src: `/hero/stand-in-${name}.jpg`, ratio: 0.6, x: 0.5, top: 0.205, chin: 0.305, phone });

export const HERO_PHOTOS: HeroPhoto[] = [
  standIn('fringe'), standIn('adire'), standIn('print', true), standIn('kaftan', true), standIn('wrap', true), standIn('tailor'),
];

// Heads sit at slightly different heights, as people do.
const HEAD_AT = [0.17, 0.11, 0.16, 0.1, 0.18, 0.13];
const SMALLEST_HEAD = 0.15; // of the picture's height

/** Where a photo sits in its slice: the head's height, and how tall the photo is next to the slice. */
export function placeHero(p: HeroPhoto, i: number) {
  const y = HEAD_AT[i % HEAD_AT.length]!;
  const zoom = Math.max(y / p.top, (1 - y) / (1 - p.top), SMALLEST_HEAD / (p.chin - p.top));
  // the photo also has to reach both sides of the slice from its head
  const reach = p.ratio * Math.min(p.x, 1 - p.x);
  return { y, zoom, reach };
}
