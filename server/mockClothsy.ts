// A stand-in for the Clothsy API that follows its documented contract, so the app can be built
// and demonstrated before the real key arrives. Every result it returns is clearly labelled as a demo.
import express, { Router, type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { customAlphabet } from 'nanoid';
import { looksBlank } from './images.js';

const rid = customAlphabet('abcdefghijklmnopqrstuvwxyz0123456789', 16);
const DAY = 24 * 60 * 60 * 1000;
const KEY_RE = /^[A-Za-z0-9_-]{8,128}$/;

interface StoredImage { bytes: Buffer; expiresAt: number }
interface Job {
  id: string;
  status: 'pending' | 'success' | 'failed';
  readyAt: number;
  person: Buffer;
  garment: Buffer;
  title: string;
  result: Buffer | null;
  message?: string;
}

export interface MockOptions {
  apiKey?: string;
  latencyMs?: number;
  startsPerMinute?: number;
  now?: () => number;
}

export function createMockClothsy(opts: MockOptions = {}): Router {
  const apiKey = opts.apiKey ?? 'mock-key';
  const latency = opts.latencyMs ?? 6000;
  const perMin = opts.startsPerMinute ?? 12;
  const now = opts.now ?? Date.now;
  const images = new Map<string, StoredImage>();
  const jobs = new Map<string, Job>();
  const byKey = new Map<string, string>();
  const starts: number[] = [];

  const r = Router();
  const fail = (res: Response, status: number, code: string, error: string) => res.status(status).json({ error, code });

  // Finished images are served without a key, like Clothsy's public result links.
  r.get('/results/:id.jpg', (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job?.result) return fail(res, 404, 'NOT_FOUND', 'Not found');
    res.type('jpeg').send(job.result);
  });

  r.use('/api/v1', (req: Request, res: Response, next: NextFunction) => {
    const auth = req.get('authorization') || '';
    if (auth !== `Bearer ${apiKey}`) return fail(res, 401, 'INVALID_API_KEY', 'Invalid API key');
    next();
  });

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024 } });
  r.post('/api/v1/images', (req, res) => {
    upload.single('file')(req, res, async (err: unknown) => {
      if (err) {
        const tooBig = (err as { code?: string }).code === 'LIMIT_FILE_SIZE';
        return tooBig ? fail(res, 413, 'IMAGE_TOO_LARGE', 'Image is larger than 4 MB') : fail(res, 400, 'UNSUPPORTED_IMAGE', 'Upload failed');
      }
      const f = req.file;
      if (!f) return fail(res, 400, 'UNSUPPORTED_IMAGE', 'Field "file" is required');
      try {
        const meta = await sharp(f.buffer).metadata();
        if (meta.format !== 'jpeg' && meta.format !== 'png') return fail(res, 400, 'UNSUPPORTED_IMAGE', 'Only JPEG and PNG are supported');
      } catch {
        return fail(res, 400, 'UNSUPPORTED_IMAGE', 'Not an image');
      }
      const id = 'img_' + rid();
      const expiresAt = now() + DAY;
      images.set(id, { bytes: f.buffer, expiresAt });
      res.status(201).json({ id, expiresAt: new Date(expiresAt).toISOString() });
    });
  });

  async function resolveImage(id: unknown, url: unknown): Promise<Buffer | { code: string; status: number; msg: string }> {
    if (typeof id === 'string') {
      const img = images.get(id);
      if (!img || img.expiresAt < now()) return { code: 'INVALID_IMAGE_ID', status: 400, msg: 'Unknown or expired image id' };
      return img.bytes;
    }
    if (typeof url !== 'string' || !/^https?:\/\//.test(url)) return { code: 'INVALID_IMAGE_URL', status: 400, msg: 'Image URL must be http(s)' };
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      return Buffer.from(await res.arrayBuffer());
    } catch {
      return { code: 'IMAGE_DOWNLOAD_FAILED', status: 400, msg: 'Could not download image' };
    }
  }

  r.post('/api/v1/tryons', express.json({ limit: '64kb' }), async (req, res) => {
    const key = req.get('idempotency-key');
    if (!key) return fail(res, 400, 'MISSING_IDEMPOTENCY_KEY', 'Idempotency-Key header is required');
    if (!KEY_RE.test(key)) return fail(res, 400, 'MISSING_IDEMPOTENCY_KEY', 'Idempotency-Key must be 8 to 128 letters, digits, _ or -');
    const existing = byKey.get(key);
    if (existing) {
      const j = jobs.get(existing)!;
      return res.status(202).json({ id: j.id, status: j.status, pollUrl: `/api/v1/tryons/${j.id}` });
    }
    const b = req.body || {};
    if (b.consent !== true) return fail(res, 403, 'CONSENT_REQUIRED', 'consent must be true');
    const onePerson = (b.personImageId ? 1 : 0) + (b.personImageUrl ? 1 : 0) === 1;
    const oneGarment = (b.garmentImageId ? 1 : 0) + (b.garmentImageUrl ? 1 : 0) === 1;
    if (!onePerson || !oneGarment) return fail(res, 400, 'INVALID_IMAGE_ID', 'Give exactly one person image and one garment image');

    const t = now();
    while (starts.length && starts[0] < t - 60000) starts.shift();
    if (starts.length >= perMin) {
      const wait = Math.ceil((starts[0] + 60000 - t) / 1000);
      res.set('Retry-After', String(Math.max(1, wait)));
      return fail(res, 429, 'RATE_LIMITED', 'Too many try-ons started');
    }

    const person = await resolveImage(b.personImageId, b.personImageUrl);
    if (!Buffer.isBuffer(person)) return fail(res, person.status, person.code, person.msg);
    const garment = await resolveImage(b.garmentImageId, b.garmentImageUrl);
    if (!Buffer.isBuffer(garment)) return fail(res, garment.status, garment.code, garment.msg);
    if (await looksBlank(person)) return fail(res, 422, 'PERSON_PHOTO_REJECTED', 'No person could be found in the photo');

    starts.push(t);
    const id = 'try_' + rid();
    const job: Job = { id, status: 'pending', readyAt: t + latency, person, garment, title: String(b.title || ''), result: null };
    jobs.set(id, job);
    byKey.set(key, id);
    res.status(202).json({ id, status: 'pending', pollUrl: `/api/v1/tryons/${id}` });
  });

  r.get('/api/v1/tryons/:id', async (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job) return fail(res, 404, 'NOT_FOUND', 'Try-on not found');
    if (job.status === 'pending' && now() >= job.readyAt) {
      try {
        job.result = await demoComposite(job.person, job.garment);
        job.status = 'success';
      } catch {
        job.status = 'failed';
        job.message = 'Could not make the demo image';
      }
    }
    const base = `${req.protocol}://${req.get('host')}${req.baseUrl}`;
    res.json({
      id: job.id,
      status: job.status,
      resultUrl: job.status === 'success' ? `${base}/results/${job.id}.jpg` : null,
      ...(job.message ? { message: job.message } : {}),
    });
  });

  return r;
}

/** The person photo with the garment pinned in a corner and a banner that says no try-on was made. */
export async function demoComposite(person: Buffer, garment: Buffer): Promise<Buffer> {
  const W = 768, H = 1024;
  const base = await sharp(person).rotate().resize(W, H, { fit: 'cover', position: 'attention' }).toBuffer();
  const sw = 260, sh = 346;
  const swatch = await sharp(garment).rotate().resize(sw - 12, sh - 12, { fit: 'cover' })
    .extend({ top: 6, bottom: 6, left: 6, right: 6, background: '#ffffff' }).toBuffer();
  const banner = Buffer.from(
    `<svg width="${W}" height="64" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#17130F" fill-opacity="0.82"/>` +
      `<text x="50%" y="40" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="24" fill="#ffffff">Demo mode: no try-on was made</text></svg>`,
  );
  return sharp(base)
    .composite([
      { input: swatch, left: W - sw - 24, top: H - sh - 24 },
      { input: banner, left: 0, top: 0 },
    ])
    .jpeg({ quality: 85 })
    .toBuffer();
}
