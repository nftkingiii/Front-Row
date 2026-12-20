import { loadConfig } from './config.js';
import { createApp } from './app.js';

const cfg = loadConfig();
const { app, store } = createApp(cfg);
app.listen(cfg.port, () => {
  console.log(`Front Row on http://localhost:${cfg.port} (${cfg.mode === 'live' ? 'live Clothsy try-ons' : 'demo mode, no Clothsy key set'})`);
});
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { store.flush(); process.exit(0); });
