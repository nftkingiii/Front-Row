import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import QRCode from 'qrcode';
import { customAlphabet, nanoid } from 'nanoid';
import type { Config } from './config.js';
import { ClothsyClient, guestMessage } from './clothsy.js';
import { createMockClothsy } from './mockClothsy.js';
import { normalizeImage } from './images.js';
import { Store, type Look, type Show, type Tryon } from './store.js';
import { Events } from './events.js';
import { FittingRoom } from './fittingRoom.js';
import type { BoardView, PublicLook, PublicShow, TryonView } from '../shared/types.js';
import { SAMPLE_LOOKS, isPreset } from '../shared/presets.js';

const shortId = customAlphabet('abcdefghjkmnpqrstuvwxyz23456789', 10);
const MAX_UPLOAD = 15 * 1024 * 1024;
const clean = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function createApp(cfg: Config, deps: { fetchImpl?: typeof fetch } = {}) {
  const store = new Store(cfg.dataDir);
  const events = new Events();
  const client = new ClothsyClient(cfg.clothsyBaseUrl, cfg.clothsyApiKey, deps.fetchImpl);
  const room = new FittingRoom(store, client, cfg, events);
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');

  if (cfg.mode === 'mock') app.use('/mock-clothsy', createMockClothsy({ latencyMs: cfg.mockLatencyMs, startsPerMinute: cfg.startsPerMinute }));

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD, files: 1 } });
  const oneFile = (field: string) => (req: Request, res: Response, next: NextFunction) =>
    upload.single(field)(req, res, (err: unknown) => {
      if (!err) return next();
      const tooBig = (err as { code?: string }).code === 'LIMIT_FILE_SIZE';
      res.status(tooBig ? 413 : 400).json({ code: tooBig ? 'IMAGE_TOO_LARGE' : 'BAD_UPLOAD', message: tooBig ? 'That photo is over 15 MB.' : 'The upload did not work.' });
    });

  const publicLook = (l: Look): PublicLook => ({ id: l.id, n: l.n, name: l.name, price: l.price, sizes: l.sizes, imageUrl: `/files/looks/${l.file}`, preset: l.preset ?? null });
  const publicShow = (s: Show): PublicShow => ({ slug: s.slug, title: s.title, designerName: s.designerName, looks: store.looksFor(s.id).map(publicLook) });
  const tryonView = (t: Tryon): TryonView => ({
    id: t.id,
    lookId: t.lookId,
    status: t.status,
    queuePosition: t.status === 'queued' ? room.position(t.id) : null,
    resultUrl: t.resultFile ? `/files/results/${t.resultFile}` : null,
    error: t.errorCode ? { code: t.errorCode, message: guestMessage(t.errorCode) } : null,
    demo: t.demo,
    latencyMs: t.latencyMs,
  });

  function getShow(req: Request, res: Response): Show | null {
    const s = store.showBySlug(String(req.params.slug));
    if (!s) res.status(404).json({ code: 'NOT_FOUND', message: 'That show does not exist.' });
    return s;
  }
  function getAdminShow(req: Request, res: Response): Show | null {
    const s = getShow(req, res);
    if (!s) return null;
    const token = req.get('x-admin-token') || String(req.query.token || '');
    if (token !== s.adminToken) {
      res.status(403).json({ code: 'FORBIDDEN', message: 'This link is for the designer only.' });
      return null;
    }
    return s;
  }

  function openShow(title: string, designerName: string): Show {
    const base = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'show';
    const show: Show = { id: nanoid(), slug: `${base}-${shortId().slice(0, 4)}`, title, designerName, adminToken: nanoid(32), createdAt: new Date().toISOString() };
    store.data.shows.push(show);
    store.save();
    return show;
  }

  app.get('/api/health', (_req, res) => res.json({ ok: true, mode: cfg.mode, queue: room.queueLength }));

  // Designer: create a show.
  app.post('/api/shows', express.json(), (req, res) => {
    const title = clean(req.body?.title, 80);
    const designerName = clean(req.body?.designerName, 80);
    if (!title || !designerName) return res.status(400).json({ code: 'MISSING_FIELDS', message: 'Add your name and the show title.' });
    const show = openShow(title, designerName);
    res.status(201).json({ show: publicShow(show), adminToken: show.adminToken });
  });

  // Anyone: a show of their own with the sample looks already in it, so the app can be tried in one tap.
  app.post('/api/sample-show', async (_req, res) => {
    const from = ['dist/samples', 'public/samples'].map((d) => path.resolve(d)).find((d) => fs.existsSync(d));
    const looks: Look[] = [];
    try {
      if (!from) throw new Error('The sample pictures are missing');
      for (const l of SAMPLE_LOOKS) {
        const id = shortId();
        await fs.promises.copyFile(path.join(from, `garment-${l.id}.jpg`), path.join(store.dir, 'looks', `${id}.jpg`));
        looks.push({
          id, showId: '', n: looks.length + 1, name: l.name, price: l.price, sizes: ['S', 'M', 'L'],
          file: `${id}.jpg`, preset: l.id, clothsyImageId: null, clothsyImageExpiresAt: null, createdAt: new Date().toISOString(),
        });
      }
    } catch (e) {
      console.error('sample show failed', e);
      for (const l of looks) fs.rm(path.join(store.dir, 'looks', l.file), { force: true }, () => {});
      return res.status(500).json({ code: 'SAMPLE_FAILED', message: 'The sample show could not open. Try again.' });
    }
    const show = openShow('The sample show', 'Front Row');
    store.data.looks.push(...looks.map((l) => ({ ...l, showId: show.id })));
    store.save();
    res.status(201).json({ show: publicShow(show), adminToken: show.adminToken });
  });

  app.get('/api/shows/:slug', (req, res) => {
    const s = getShow(req, res);
    if (s) res.json(publicShow(s));
  });

  // Designer: add a look.
  app.post('/api/shows/:slug/looks', oneFile('image'), async (req, res) => {
    const s = getAdminShow(req, res);
    if (!s) return;
    const name = clean(req.body?.name, 80);
    if (!req.file || !name) return res.status(400).json({ code: 'MISSING_FIELDS', message: 'Add a photo and a name for the look.' });
    let bytes: Buffer;
    try {
      bytes = await normalizeImage(req.file.buffer);
    } catch {
      return res.status(400).json({ code: 'UNSUPPORTED_IMAGE', message: 'That photo could not be read. Try a JPEG or PNG.' });
    }
    const id = shortId();
    fs.writeFileSync(path.join(store.dir, 'looks', `${id}.jpg`), bytes);
    const sizes = clean(req.body?.sizes || 'S, M, L', 120).split(/[,/]/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
    const n = Math.max(0, ...store.looksFor(s.id).map((l) => l.n)) + 1;
    const look: Look = {
      id, showId: s.id, n, name, price: clean(req.body?.price, 24) || null, sizes: sizes.length ? sizes : ['One size'],
      file: `${id}.jpg`, preset: isPreset(req.body?.preset) ? req.body.preset : null, clothsyImageId: null, clothsyImageExpiresAt: null, createdAt: new Date().toISOString(),
    };
    store.data.looks.push(look);
    store.save();
    events.emit(s.id, 'look', { id });
    res.status(201).json(publicLook(look));
  });

  app.delete('/api/shows/:slug/looks/:lookId', (req, res) => {
    const s = getAdminShow(req, res);
    if (!s) return;
    const i = store.data.looks.findIndex((l) => l.id === req.params.lookId && l.showId === s.id);
    if (i === -1) return res.status(404).json({ code: 'NOT_FOUND', message: 'Look not found.' });
    const [gone] = store.data.looks.splice(i, 1);
    fs.rm(path.join(store.dir, 'looks', gone.file), { force: true }, () => {});
    store.save();
    res.status(204).end();
  });

  app.get('/api/shows/:slug/looks/:lookId/qr.svg', async (req, res) => {
    const s = getShow(req, res);
    if (!s) return;
    const look = store.look(String(req.params.lookId));
    if (!look || look.showId !== s.id) return res.status(404).end();
    const svg = await QRCode.toString(`${cfg.publicBaseUrl}/s/${s.slug}/look/${look.id}`, { type: 'svg', margin: 1, color: { dark: '#17130F', light: '#0000' } });
    res.type('image/svg+xml').send(svg);
  });

  // Guest: start a try-on with a consented selfie.
  app.post('/api/tryons', oneFile('selfie'), async (req, res) => {
    const s = store.showBySlug(clean(req.body?.show, 80));
    const look = s && store.look(clean(req.body?.lookId, 40));
    if (!s || !look || look.showId !== s.id) return res.status(404).json({ code: 'NOT_FOUND', message: 'That look is not in this show.' });
    if (req.body?.consent !== 'true') return res.status(403).json({ code: 'CONSENT_REQUIRED', message: 'Tick the box to agree before we use your photo.' });
    if (!req.file) return res.status(400).json({ code: 'MISSING_FIELDS', message: 'Add a photo of yourself.' });
    let bytes: Buffer;
    try {
      bytes = await normalizeImage(req.file.buffer, 1280);
    } catch {
      return res.status(400).json({ code: 'UNSUPPORTED_IMAGE', message: guestMessage('UNSUPPORTED_IMAGE') });
    }
    const t: Tryon = {
      id: shortId(), showId: s.id, lookId: look.id, status: 'queued', clothsyId: null, resultFile: null, errorCode: null,
      demo: cfg.mode === 'mock', createdAt: new Date().toISOString(), startedAt: null, finishedAt: null, latencyMs: null,
    };
    const selfie = path.join(store.dir, 'selfies', `${t.id}.jpg`);
    fs.writeFileSync(selfie, bytes);
    store.data.tryons.push(t);
    store.save();
    room.enqueue(t, selfie);
    events.emit(s.id, 'tryon', { id: t.id, lookId: look.id, status: t.status });
    res.status(202).json(tryonView(t));
  });

  // Guest: one of our AI models wore a sample look. The picture is ready-made, so this only counts it for the designer.
  app.post('/api/shows/:slug/house-tryons', express.json(), (req, res) => {
    const s = getShow(req, res);
    if (!s) return;
    const look = store.look(clean(req.body?.lookId, 40));
    if (!look || look.showId !== s.id) return res.status(404).json({ code: 'NOT_FOUND', message: 'That look is not in this show.' });
    if (!look.preset) return res.status(400).json({ code: 'NOT_A_SAMPLE', message: 'Our models only have photos in the sample looks.' });
    const at = new Date().toISOString();
    const t: Tryon = {
      id: shortId(), showId: s.id, lookId: look.id, status: 'success', clothsyId: null, resultFile: null, errorCode: null,
      demo: false, house: true, createdAt: at, startedAt: null, finishedAt: at, latencyMs: null,
    };
    store.data.tryons.push(t);
    store.save();
    events.emit(s.id, 'tryon', { id: t.id, lookId: look.id, status: t.status });
    res.status(201).json({ id: t.id });
  });

  app.get('/api/tryons/:id', (req, res) => {
    const t = store.tryon(String(req.params.id));
    if (!t) return res.status(404).json({ code: 'NOT_FOUND', message: 'Try-on not found.' });
    res.json(tryonView(t));
  });

  // Guest: reserve a look.
  app.post('/api/shows/:slug/reservations', express.json(), (req, res) => {
    const s = getShow(req, res);
    if (!s) return;
    const look = store.look(clean(req.body?.lookId, 40));
    if (!look || look.showId !== s.id) return res.status(404).json({ code: 'NOT_FOUND', message: 'That look is not in this show.' });
    const name = clean(req.body?.name, 80), contact = clean(req.body?.contact, 120), size = clean(req.body?.size, 20);
    if (!name || !contact || !size) return res.status(400).json({ code: 'MISSING_FIELDS', message: 'Add your name, a phone or email, and a size.' });
    if (!look.sizes.includes(size)) return res.status(400).json({ code: 'BAD_SIZE', message: 'Pick one of the sizes listed.' });
    const tryonId = clean(req.body?.tryonId, 40) || null;
    const r = { id: shortId(), showId: s.id, lookId: look.id, size, name, contact, tryonId, createdAt: new Date().toISOString() };
    store.data.reservations.push(r);
    store.save();
    events.emit(s.id, 'reservation', { lookId: look.id });
    res.status(201).json({ id: r.id, lookId: look.id, size });
  });

  // Designer: the demand board.
  function board(s: Show): BoardView & { reservations: { id: string; lookName: string; size: string; name: string; contact: string; at: string }[] } {
    const looks = store.looksFor(s.id);
    const tried = store.data.tryons.filter((t) => t.showId === s.id && t.status === 'success');
    const res = store.data.reservations.filter((r) => r.showId === s.id);
    // Demo waits are made up, so once the show is live they stay out of the average.
    const done = tried.filter((t) => t.latencyMs != null && t.demo === (cfg.mode === 'mock'));
    const name = (id: string) => looks.find((l) => l.id === id)?.name || 'Removed look';
    const recent = [
      ...tried.map((t) => ({ at: t.finishedAt || t.createdAt, kind: 'tryon' as const, lookName: name(t.lookId), detail: t.house ? 'tried on our AI model' : 'tried on' })),
      ...res.map((r) => ({ at: r.createdAt, kind: 'reservation' as const, lookName: name(r.lookId), detail: `reserved in ${r.size}` })),
    ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12);
    return {
      show: publicShow(s),
      mode: cfg.mode,
      totals: {
        tryons: tried.length,
        house: tried.filter((t) => t.house).length,
        reservations: res.length,
        avgLatencyMs: done.length ? Math.round(done.reduce((a, t) => a + (t.latencyMs || 0), 0) / done.length) : null,
      },
      looks: looks.map((l) => {
        const lr = res.filter((r) => r.lookId === l.id);
        const sizes: Record<string, number> = {};
        for (const r of lr) sizes[r.size] = (sizes[r.size] || 0) + 1;
        return { lookId: l.id, n: l.n, name: l.name, tryons: tried.filter((t) => t.lookId === l.id).length, reservations: lr.length, sizes };
      }),
      recent,
      reservations: res.slice().reverse().map((r) => ({ id: r.id, lookName: name(r.lookId), size: r.size, name: r.name, contact: r.contact, at: r.createdAt })),
    };
  }

  app.get('/api/shows/:slug/board', (req, res) => {
    const s = getAdminShow(req, res);
    if (s) res.json(board(s));
  });

  app.get('/api/shows/:slug/board/stream', (req, res) => {
    const s = getAdminShow(req, res);
    if (s) events.subscribe(s.id, res);
  });

  app.use('/api', (_req, res) => res.status(404).json({ code: 'NOT_FOUND', message: 'Not found.' }));

  // Look photos and finished try-ons. Selfies are never served.
  app.use('/files/looks', express.static(path.join(store.dir, 'looks'), { maxAge: '1h', fallthrough: false }));
  app.use('/files/results', express.static(path.join(store.dir, 'results'), { maxAge: '1h', fallthrough: false }));

  // The built web app, with every other path handed to it.
  const web = path.resolve('dist');
  if (fs.existsSync(web)) {
    app.use(express.static(web, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/(api|files|mock-clothsy)\/).*/, (_req, res) => res.sendFile(path.join(web, 'index.html')));
  }

  return { app, store, room, events };
}
