import sharp from 'sharp';

const MAX_BYTES = 4 * 1024 * 1024;

/** Turn any upload into an upright JPEG under 4 MB with metadata stripped. */
export async function normalizeImage(input: Buffer, maxSide = 1600): Promise<Buffer> {
  let side = maxSide;
  let quality = 86;
  for (let i = 0; i < 6; i++) {
    const out = await sharp(input, { failOn: 'error' })
      .rotate()
      .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
    if (out.length <= MAX_BYTES) return out;
    side = Math.round(side * 0.8);
    quality = Math.max(60, quality - 8);
  }
  throw new Error('IMAGE_TOO_LARGE');
}

/** Rough check used by the mock: a near-blank photo has almost no variation. */
export async function looksBlank(input: Buffer): Promise<boolean> {
  const { channels } = await sharp(input).stats();
  const avgStdev = channels.slice(0, 3).reduce((s, c) => s + c.stdev, 0) / 3;
  return avgStdev < 6;
}
