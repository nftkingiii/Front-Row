import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMockClothsy } from '../server/mockClothsy.js';
import { ClothsyClient, ClothsyError } from '../server/clothsy.js';
import { photo, wait } from './helpers.js';

let base = '';
let close: () => void;
beforeAll(async () => {
  const app = express();
  app.use('/mock-clothsy', createMockClothsy({ latencyMs: 100, startsPerMinute: 3 }));
  const s = app.listen(0);
  await new Promise((r) => s.once('listening', r));
  base = `http://127.0.0.1:${(s.address() as AddressInfo).port}/mock-clothsy/api/v1`;
  close = () => s.close();
});
afterAll(() => close());

const post = (body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/tryons`, { method: 'POST', headers: { Authorization: 'Bearer mock-key', 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

describe('mock Clothsy follows the documented contract', () => {
  it('rejects a wrong key', async () => {
    const c = new ClothsyClient(base, 'wrong');
    await expect(c.uploadImage(await photo())).rejects.toMatchObject({ status: 401, code: 'INVALID_API_KEY' });
  });

  it('needs an Idempotency-Key and consent', async () => {
    expect((await (await post({ consent: true })).json()).code).toBe('MISSING_IDEMPOTENCY_KEY');
    const r = await post({ personImageId: 'img_x', garmentImageId: 'img_y' }, { 'Idempotency-Key': 'abcdefgh1' });
    expect(r.status).toBe(403);
    expect((await r.json()).code).toBe('CONSENT_REQUIRED');
  });

  it('returns the same try-on for the same key, then a result link', async () => {
    const c = new ClothsyClient(base, 'mock-key');
    const p = await c.uploadImage(await photo('person'));
    const g = await c.uploadImage(await photo('garment'));
    expect(p.id).toMatch(/^img_/);
    const a = await c.startTryon({ person: { id: p.id }, garment: { id: g.id }, idempotencyKey: 'same-key-1' });
    const b = await c.startTryon({ person: { id: p.id }, garment: { id: g.id }, idempotencyKey: 'same-key-1' });
    expect(a.id).toBe(b.id);
    expect((await c.getTryon(a.id)).status).toBe('pending');
    await wait(150);
    const done = await c.getTryon(a.id);
    expect(done.status).toBe('success');
    expect((await c.download(done.resultUrl!)).length).toBeGreaterThan(1000);
  });

  it('limits starts per minute with Retry-After', async () => {
    const c = new ClothsyClient(base, 'mock-key');
    const p = await c.uploadImage(await photo('person'));
    const g = await c.uploadImage(await photo('garment'));
    let err: ClothsyError | null = null;
    for (let i = 0; i < 4 && !err; i++) {
      try {
        await c.startTryon({ person: { id: p.id }, garment: { id: g.id }, idempotencyKey: `rate-key-${i}` });
      } catch (e) {
        err = e as ClothsyError;
      }
    }
    expect(err).toMatchObject({ status: 429, code: 'RATE_LIMITED' });
    expect(err!.retryAfterMs).toBeGreaterThan(0);
  });
});
