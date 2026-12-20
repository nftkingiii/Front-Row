// Runs try-ons one after another within Clothsy's limit of 12 starts a minute,
// polls each until it finishes, and keeps a copy of the result (Clothsy links expire after 24 hours).
import fs from 'node:fs';
import path from 'node:path';
import { ClothsyClient, ClothsyError } from './clothsy.js';
import type { Config } from './config.js';
import type { Events } from './events.js';
import type { Look, Store, Tryon } from './store.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const FIVE_MIN = 5 * 60 * 1000;

export class FittingRoom {
  private waiting: string[] = [];
  private starts: number[] = [];
  private blockedUntil = 0;
  private wake: NodeJS.Timeout | null = null;
  private selfies = new Map<string, string>();

  constructor(
    private store: Store,
    private client: ClothsyClient,
    private cfg: Config,
    private events: Events,
  ) {
    // Anything left half-done by a restart cannot be resumed, because its selfie is gone.
    for (const t of store.data.tryons) {
      if (t.status === 'queued' || t.status === 'running') {
        t.status = 'failed';
        t.errorCode = 'INTERRUPTED';
        t.finishedAt = new Date().toISOString();
      }
    }
    store.save();
  }

  enqueue(t: Tryon, selfiePath: string) {
    this.selfies.set(t.id, selfiePath);
    this.waiting.push(t.id);
    this.pump();
  }

  position(id: string): number | null {
    const i = this.waiting.indexOf(id);
    return i === -1 ? null : i + 1;
  }

  get queueLength() {
    return this.waiting.length;
  }

  private pump() {
    const now = Date.now();
    while (this.starts.length && this.starts[0] < now - 60000) this.starts.shift();
    while (this.waiting.length && now >= this.blockedUntil && this.starts.length < this.cfg.startsPerMinute) {
      const id = this.waiting.shift()!;
      this.starts.push(now);
      void this.run(id);
    }
    if (this.waiting.length && !this.wake) {
      const until = Math.max(this.blockedUntil, this.starts.length ? this.starts[0] + 60000 : now) - now;
      this.wake = setTimeout(() => {
        this.wake = null;
        this.pump();
      }, Math.max(250, until));
    }
  }

  private finish(t: Tryon, patch: Partial<Tryon>) {
    Object.assign(t, patch, { finishedAt: new Date().toISOString() });
    this.store.save();
    this.events.emit(t.showId, 'tryon', { id: t.id, lookId: t.lookId, status: t.status });
    const selfie = this.selfies.get(t.id);
    if (selfie) {
      fs.rm(selfie, { force: true }, () => {});
      this.selfies.delete(t.id);
    }
  }

  private async garmentRef(look: Look, fresh = false): Promise<{ id: string } | { url: string }> {
    if (this.cfg.mode === 'live' && this.cfg.publicBaseUrl.startsWith('https://')) {
      return { url: `${this.cfg.publicBaseUrl}/files/looks/${look.file}` };
    }
    const exp = look.clothsyImageExpiresAt ? Date.parse(look.clothsyImageExpiresAt) : 0;
    if (!fresh && look.clothsyImageId && exp - Date.now() > FIVE_MIN) return { id: look.clothsyImageId };
    const bytes = fs.readFileSync(path.join(this.store.dir, 'looks', look.file));
    const up = await this.client.uploadImage(bytes);
    look.clothsyImageId = up.id;
    look.clothsyImageExpiresAt = up.expiresAt;
    this.store.save();
    return { id: up.id };
  }

  private async run(id: string) {
    const t = this.store.tryon(id);
    const look = t && this.store.look(t.lookId);
    if (!t || !look) return;
    t.status = 'running';
    this.store.save();
    this.events.emit(t.showId, 'tryon', { id: t.id, lookId: t.lookId, status: t.status });
    try {
      const selfie = this.selfies.get(t.id);
      if (!selfie || !fs.existsSync(selfie)) throw new ClothsyError(0, 'INTERRUPTED', 'Selfie missing');
      const person = await this.client.uploadImage(fs.readFileSync(selfie));
      // The selfie is no longer needed on this server once Clothsy has it.
      fs.rm(selfie, { force: true }, () => {});

      let started: { id: string } | null = null;
      for (let attempt = 0; !started; attempt++) {
        try {
          started = await this.client.startTryon({
            person: { id: person.id },
            garment: await this.garmentRef(look, attempt > 0),
            title: look.name,
            idempotencyKey: `fr_${t.id}`,
          });
        } catch (e) {
          if (!(e instanceof ClothsyError)) throw e;
          if (e.code === 'RATE_LIMITED' && attempt < 5) {
            const wait = e.retryAfterMs ?? 10000;
            this.blockedUntil = Date.now() + wait;
            await sleep(wait);
            continue;
          }
          if (e.code === 'INVALID_IMAGE_ID' && attempt === 0) continue; // the cached garment id expired
          throw e;
        }
      }
      const t0 = Date.now();
      t.clothsyId = started.id;
      t.startedAt = new Date(t0).toISOString();
      this.store.save();

      while (true) {
        await sleep(this.cfg.pollMs);
        if (Date.now() - t0 > this.cfg.timeoutMs) throw new ClothsyError(0, 'TIMEOUT', 'Timed out');
        let state;
        try {
          state = await this.client.getTryon(started.id);
        } catch (e) {
          if (e instanceof ClothsyError && (e.status === 0 || e.status >= 500 || e.code === 'RATE_LIMITED')) continue;
          throw e;
        }
        if (state.status === 'pending') continue;
        if (state.status === 'failed' || !state.resultUrl) throw new ClothsyError(0, 'TRYON_FAILED', state.message || 'Try-on failed');
        const bytes = await this.client.download(state.resultUrl);
        const file = `${t.id}.jpg`;
        fs.writeFileSync(path.join(this.store.dir, 'results', file), bytes);
        this.finish(t, { status: 'success', resultFile: file, latencyMs: Date.now() - t0 });
        return;
      }
    } catch (e) {
      const code = e instanceof ClothsyError ? e.code : 'INTERNAL_ERROR';
      if (!(e instanceof ClothsyError)) console.error('try-on failed', e);
      this.finish(t, { status: 'failed', errorCode: code });
    }
  }
}
