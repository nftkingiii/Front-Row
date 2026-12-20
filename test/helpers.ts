import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';

export async function photo(kind: 'person' | 'garment' | 'blank' = 'person'): Promise<Buffer> {
  if (kind === 'blank') return sharp({ create: { width: 600, height: 800, channels: 3, background: '#f4f4f4' } }).jpeg().toBuffer();
  const svg = kind === 'person'
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#d9cbb8"/><circle cx="300" cy="160" r="80" fill="#7b4f35"/><rect x="190" y="250" width="220" height="420" fill="#2a45c9"/></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#fbf8f3"/><path d="M180 120 L420 120 L480 700 L120 700 Z" fill="#c4562e"/><circle cx="300" cy="400" r="60" fill="#f3e3c3"/></svg>`;
  return sharp(Buffer.from(svg)).jpeg().toBuffer();
}

export async function startServer(env: Record<string, string> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frontrow-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const cfg = loadConfig({ PORT: String(port), DATA_DIR: dir, MOCK_LATENCY_MS: '300', CLOTHSY_POLL_MS: '100', ...env });
  const made = createApp(cfg);
  const server = made.app.listen(port);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { ...made, cfg, base, dir, close: () => new Promise((r) => server.close(r)) };
}

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
