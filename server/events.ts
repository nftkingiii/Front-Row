import type { Response } from 'express';

/** Server-sent events per show, so the designer's board updates as guests act. */
export class Events {
  private subs = new Map<string, Set<Response>>();

  subscribe(showId: string, res: Response) {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.flushHeaders();
    res.write('retry: 3000\n\n');
    const set = this.subs.get(showId) || new Set();
    set.add(res);
    this.subs.set(showId, set);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    res.on('close', () => {
      clearInterval(ping);
      set.delete(res);
    });
  }

  emit(showId: string, kind: string, payload: unknown = {}) {
    const set = this.subs.get(showId);
    if (!set) return;
    const msg = `event: ${kind}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of set) res.write(msg);
  }
}
