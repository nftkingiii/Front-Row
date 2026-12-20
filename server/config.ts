import path from 'node:path';

export interface Config {
  port: number;
  mode: 'live' | 'mock';
  clothsyBaseUrl: string;
  clothsyApiKey: string;
  publicBaseUrl: string;
  dataDir: string;
  /** Milliseconds between status polls to Clothsy. */
  pollMs: number;
  /** Give up on a try-on after this long. */
  timeoutMs: number;
  /** Clothsy allows 12 try-on starts per minute per key. */
  startsPerMinute: number;
  mockLatencyMs: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT || 8787);
  const key = (env.CLOTHSY_API_KEY || '').trim();
  const wanted = (env.TRYON_MODE || 'auto').toLowerCase();
  const mode: 'live' | 'mock' = wanted === 'mock' || !key ? 'mock' : 'live';
  const publicBaseUrl = (env.PUBLIC_BASE_URL || `http://localhost:${port}`).replace(/\/$/, '');
  return {
    port,
    mode,
    // In mock mode the client talks to the built-in fake Clothsy, so the same code path runs.
    clothsyBaseUrl:
      mode === 'live'
        ? (env.CLOTHSY_BASE_URL || 'https://api.clothsyai.fabricvton.com/api/v1').replace(/\/$/, '')
        : `http://127.0.0.1:${port}/mock-clothsy/api/v1`,
    clothsyApiKey: mode === 'live' ? key : 'mock-key',
    publicBaseUrl,
    dataDir: path.resolve(env.DATA_DIR || './data'),
    pollMs: Number(env.CLOTHSY_POLL_MS || 2500),
    timeoutMs: Number(env.CLOTHSY_TIMEOUT_MS || 150000),
    startsPerMinute: Number(env.CLOTHSY_STARTS_PER_MINUTE || 12),
    mockLatencyMs: Number(env.MOCK_LATENCY_MS || 6000),
  };
}
