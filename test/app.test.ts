import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { photo, startServer, wait } from './helpers.js';

type Srv = Awaited<ReturnType<typeof startServer>>;
let srv: Srv;
let slug = '';
let token = '';
let lookId = '';

async function addLook(name = 'Woven wrap dress', sizes = 'S, M, L') {
  const fd = new FormData();
  fd.append('image', new Blob([new Uint8Array(await photo('garment'))], { type: 'image/jpeg' }), 'look.jpg');
  fd.append('name', name);
  fd.append('sizes', sizes);
  fd.append('price', '₦85,000');
  return fetch(`${srv.base}/api/shows/${slug}/looks`, { method: 'POST', body: fd, headers: { 'x-admin-token': token } });
}

async function tryOn(kind: 'person' | 'blank' = 'person', consent = 'true') {
  const fd = new FormData();
  fd.append('selfie', new Blob([new Uint8Array(await photo(kind))], { type: 'image/jpeg' }), 'me.jpg');
  fd.append('show', slug);
  fd.append('lookId', lookId);
  fd.append('consent', consent);
  return fetch(`${srv.base}/api/tryons`, { method: 'POST', body: fd });
}

async function until(id: string, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await (await fetch(`${srv.base}/api/tryons/${id}`)).json();
    if (v.status === 'success' || v.status === 'failed') return v;
    await wait(100);
  }
  throw new Error('try-on did not finish');
}

beforeAll(async () => {
  srv = await startServer();
  const r = await fetch(`${srv.base}/api/shows`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Lagos SS27', designerName: 'Ada Studio' }),
  });
  const j = await r.json();
  slug = j.show.slug;
  token = j.adminToken;
});
afterAll(async () => srv.close());

describe('Front Row in demo mode', () => {
  it('runs in mock mode without a key', async () => {
    expect(await (await fetch(`${srv.base}/api/health`)).json()).toMatchObject({ mode: 'mock' });
  });

  it('only lets the designer add looks', async () => {
    const fd = new FormData();
    fd.append('name', 'x');
    const r = await fetch(`${srv.base}/api/shows/${slug}/looks`, { method: 'POST', body: fd, headers: { 'x-admin-token': 'nope' } });
    expect(r.status).toBe(403);
    const ok = await addLook();
    expect(ok.status).toBe(201);
    lookId = (await ok.json()).id;
    const show = await (await fetch(`${srv.base}/api/shows/${slug}`)).json();
    expect(show.looks).toHaveLength(1);
    expect(show.looks[0]).toMatchObject({ n: 1, sizes: ['S', 'M', 'L'] });
    expect(JSON.stringify(show)).not.toContain(token);
  });

  it('serves a QR code that points at the look', async () => {
    const r = await fetch(`${srv.base}/api/shows/${slug}/looks/${lookId}/qr.svg`);
    expect(r.headers.get('content-type')).toContain('svg');
    expect(await r.text()).toContain('<svg');
  });

  it('refuses a selfie without consent', async () => {
    expect((await tryOn('person', 'false')).status).toBe(403);
  });

  it('makes a labelled demo try-on, keeps the result and deletes the selfie', async () => {
    const r = await tryOn();
    expect(r.status).toBe(202);
    const v = await until((await r.json()).id);
    expect(v).toMatchObject({ status: 'success', demo: true, error: null });
    const img = await fetch(srv.base + v.resultUrl);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toContain('jpeg');
    expect(fs.readdirSync(path.join(srv.dir, 'selfies'))).toHaveLength(0);
  });

  it('turns a photo with no person into a clear message', async () => {
    const v = await until((await (await tryOn('blank')).json()).id);
    expect(v.status).toBe('failed');
    expect(v.error.code).toBe('PERSON_PHOTO_REJECTED');
    expect(v.error.message).toMatch(/one adult/);
    expect(fs.readdirSync(path.join(srv.dir, 'selfies'))).toHaveLength(0);
  });

  it('takes reservations in listed sizes only and shows them on the board', async () => {
    const bad = await fetch(`${srv.base}/api/shows/${slug}/reservations`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lookId, size: 'XXL', name: 'Tobi', contact: 'tobi@example.com' }),
    });
    expect(bad.status).toBe(400);
    const ok = await fetch(`${srv.base}/api/shows/${slug}/reservations`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lookId, size: 'M', name: 'Tobi', contact: 'tobi@example.com' }),
    });
    expect(ok.status).toBe(201);
    expect((await fetch(`${srv.base}/api/shows/${slug}/board`)).status).toBe(403);
    const b = await (await fetch(`${srv.base}/api/shows/${slug}/board?token=${token}`)).json();
    expect(b.totals).toMatchObject({ tryons: 1, reservations: 1 });
    expect(b.looks[0]).toMatchObject({ tryons: 1, reservations: 1, sizes: { M: 1 } });
    expect(b.totals.avgLatencyMs).toBeGreaterThan(0);
  });
});

describe('the sample show', () => {
  it('opens in one call with the seven looks, and each visitor gets their own', async () => {
    const make = async () => {
      const r = await fetch(`${srv.base}/api/sample-show`, { method: 'POST' });
      expect(r.status).toBe(201);
      return r.json();
    };
    const a = await make(), b = await make();
    expect(a.show.slug).not.toBe(b.show.slug);
    expect(a.adminToken).not.toBe(b.adminToken);
    expect(a.show.looks.map((l: { n: number }) => l.n)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const l of a.show.looks) {
      expect(l.preset).toBeTruthy();
      expect((await fetch(srv.base + l.imageUrl)).status).toBe(200);
    }
    // taking a look out of one leaves the other alone
    const gone = await fetch(`${srv.base}/api/shows/${a.show.slug}/looks/${a.show.looks[0].id}`, { method: 'DELETE', headers: { 'x-admin-token': a.adminToken } });
    expect(gone.status).toBe(204);
    expect((await (await fetch(`${srv.base}/api/shows/${b.show.slug}`)).json()).looks).toHaveLength(7);
    expect((await fetch(srv.base + b.show.looks[0].imageUrl)).status).toBe(200);
  });

  it('counts AI model try-ons for the designer without a time', async () => {
    const { show, adminToken } = await (await fetch(`${srv.base}/api/sample-show`, { method: 'POST' })).json();
    const wear = (s: string, id: string) => fetch(`${srv.base}/api/shows/${s}/house-tryons`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lookId: id }) });
    expect((await wear(show.slug, show.looks[0].id)).status).toBe(201);
    expect((await wear(show.slug, show.looks[0].id)).status).toBe(201);
    expect((await wear(show.slug, lookId)).status).toBe(404); // another show's look
    expect((await wear(slug, lookId)).status).toBe(400); // not one of the sample looks
    const b = await (await fetch(`${srv.base}/api/shows/${show.slug}/board?token=${adminToken}`)).json();
    expect(b.totals).toEqual({ tryons: 2, house: 2, reservations: 0, avgLatencyMs: null });
    expect(b.looks[0].tryons).toBe(2);
    expect(b.recent[0].detail).toBe('tried on our AI model');
  });
});

describe('with a key', () => {
  it('gives the guest a real time, and keeps old demo waits out of the average', async () => {
    // a second Front Row in demo mode stands in for Clothsy, so no credit is spent
    const fake = await startServer();
    const live = await startServer({ CLOTHSY_API_KEY: 'mock-key', CLOTHSY_BASE_URL: `${fake.base}/mock-clothsy/api/v1` });
    const { show, adminToken } = await (await fetch(`${live.base}/api/sample-show`, { method: 'POST' })).json();
    const f = new FormData();
    f.append('selfie', new Blob([new Uint8Array(await photo('person'))], { type: 'image/jpeg' }), 'me.jpg');
    f.append('show', show.slug);
    f.append('lookId', show.looks[0].id);
    f.append('consent', 'true');
    let v = await (await fetch(`${live.base}/api/tryons`, { method: 'POST', body: f })).json();
    for (let i = 0; i < 80 && v.status !== 'success' && v.status !== 'failed'; i++) {
      await wait(100);
      v = await (await fetch(`${live.base}/api/tryons/${v.id}`)).json();
    }
    expect(v).toMatchObject({ status: 'success', demo: false });
    expect(v.latencyMs).toBeGreaterThan(0);
    const real = live.store.tryon(v.id)!;
    live.store.data.tryons.push({ ...real, id: 'olddemo', demo: true, latencyMs: 999999 });
    const b = await (await fetch(`${live.base}/api/shows/${show.slug}/board?token=${adminToken}`)).json();
    expect(b.totals.avgLatencyMs).toBe(v.latencyMs);
    await live.close();
    await fake.close();
  });
});

describe('the fitting room limit', () => {
  it('queues starts beyond the per-minute limit instead of failing', async () => {
    const s2 = await startServer({ CLOTHSY_STARTS_PER_MINUTE: '2' });
    const r = await fetch(`${s2.base}/api/shows`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Queue', designerName: 'Q' }) });
    const { show, adminToken } = await r.json();
    const fd = new FormData();
    fd.append('image', new Blob([new Uint8Array(await photo('garment'))], { type: 'image/jpeg' }), 'l.jpg');
    fd.append('name', 'Look');
    const look = await (await fetch(`${s2.base}/api/shows/${show.slug}/looks`, { method: 'POST', body: fd, headers: { 'x-admin-token': adminToken } })).json();
    const views = [];
    for (let i = 0; i < 3; i++) {
      const f = new FormData();
      f.append('selfie', new Blob([new Uint8Array(await photo('person'))], { type: 'image/jpeg' }), 'me.jpg');
      f.append('show', show.slug);
      f.append('lookId', look.id);
      f.append('consent', 'true');
      views.push(await (await fetch(`${s2.base}/api/tryons`, { method: 'POST', body: f })).json());
    }
    await wait(50);
    const third = await (await fetch(`${s2.base}/api/tryons/${views[2].id}`)).json();
    expect(third.status).toBe('queued');
    expect(third.queuePosition).toBe(1);
    await s2.close();
  });
});
