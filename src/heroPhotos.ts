// The photos in the slanted cut on the home page. This is the only file to change when they change:
// put the new files in public/hero, list them here from left to right, and set HERO_IS_AI.
// x, top and chin say where the head is in the whole photo, from 0 to 1, so every head shows in full.
// The files are already cropped at the bottom to leave out shoe stripes, a belt buckle and a coat label.
export interface HeroPhoto {
  src: string;
  /** width divided by height */
  ratio: number;
  /** middle of the head, from the left edge */
  x: number;
  /** top of the head, hair or hat, from the top edge */
  top: number;
  chin: number;
  /** how far down the picture the head starts */
  at: number;
  /** how wide its slice is next to the others */
  width: number;
  /** also shown on a phone, which has room for three */
  phone?: boolean;
}

/** Shows the "AI-generated" line under the picture. Real photos don't need it. */
export const HERO_IS_AI = false;

// Free photos from Pexels, used under its licence. Cool and warm backdrops take turns.
export const HERO_PHOTOS: HeroPhoto[] = [
  { src: '/hero/teal-coat.jpg', ratio: 0.666, x: 0.475, top: 0.095, chin: 0.425, at: 0.095, width: 1.15 }, // Olcay Ertem
  { src: '/hero/yellow-linen.jpg', ratio: 0.8, x: 0.505, top: 0.149, chin: 0.377, at: 0.149, width: 1.3, phone: true }, // DeeVisuals
  { src: '/hero/grey-hoodie.jpg', ratio: 1.035, x: 0.492, top: 0.423, chin: 0.583, at: 0.22, width: 0.8, phone: true }, // Rickson Bejar
  { src: '/hero/black-suit.jpg', ratio: 1.187, x: 0.5, top: 0.214, chin: 0.534, at: 0.2, width: 1, phone: true }, // Khánh LP
  { src: '/hero/red-beret.jpg', ratio: 0.945, x: 0.492, top: 0.156, chin: 0.511, at: 0.13, width: 1.2 }, // Olcay Ertem
];

/** How tall the photo is next to its slice, so it leaves no gap above, below or beside the head. */
export function placeHero(p: HeroPhoto) {
  const zoom = Math.max(p.at / p.top, (1 - p.at) / (1 - p.top));
  // the photo also has to reach both sides of the slice from its head
  const reach = p.ratio * Math.min(p.x, 1 - p.x);
  return { zoom, reach };
}

/** Where each slice starts and how wide it is, as shares of the whole picture. */
export function slicesOf(photos: HeroPhoto[]) {
  const all = photos.reduce((sum, p) => sum + p.width, 0);
  let start = 0;
  return photos.map((p) => {
    const slice = { photo: p, start, share: p.width / all };
    start += slice.share;
    return slice;
  });
}
