import fs from 'node:fs';
import path from 'node:path';
import type { TryonStatus } from '../shared/types.js';
import type { PresetId } from '../shared/presets.js';

export interface Show {
  id: string;
  slug: string;
  title: string;
  designerName: string;
  adminToken: string;
  createdAt: string;
}

export interface Look {
  id: string;
  showId: string;
  n: number;
  name: string;
  price: string | null;
  sizes: string[];
  file: string; // relative to dataDir/looks
  preset?: PresetId | null;
  clothsyImageId: string | null;
  clothsyImageExpiresAt: string | null;
  createdAt: string;
}

export interface Tryon {
  id: string;
  showId: string;
  lookId: string;
  status: TryonStatus;
  clothsyId: string | null;
  resultFile: string | null; // relative to dataDir/results
  errorCode: string | null;
  demo: boolean;
  /** One of our AI models in a sample look: a ready-made picture, no Clothsy call. */
  house?: boolean;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  latencyMs: number | null;
}

export interface Reservation {
  id: string;
  showId: string;
  lookId: string;
  size: string;
  name: string;
  contact: string;
  tryonId: string | null;
  createdAt: string;
}

interface Data {
  shows: Show[];
  looks: Look[];
  tryons: Tryon[];
  reservations: Reservation[];
}

/** A small JSON file store. Fine for one show night; swap for a database if it grows. */
export class Store {
  data: Data = { shows: [], looks: [], tryons: [], reservations: [] };
  private file: string;
  private timer: NodeJS.Timeout | null = null;

  constructor(public dir: string) {
    for (const sub of ['looks', 'results', 'selfies']) fs.mkdirSync(path.join(dir, sub), { recursive: true });
    this.file = path.join(dir, 'db.json');
    if (fs.existsSync(this.file)) this.data = { ...this.data, ...JSON.parse(fs.readFileSync(this.file, 'utf8')) };
  }

  /** Write soon, so a burst of changes becomes one write. */
  save() {
    if (this.timer) return;
    this.timer = setTimeout(() => this.flush(), 50);
  }

  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1));
    fs.renameSync(tmp, this.file);
  }

  showBySlug(slug: string) {
    return this.data.shows.find((s) => s.slug === slug) || null;
  }
  looksFor(showId: string) {
    return this.data.looks.filter((l) => l.showId === showId).sort((a, b) => a.n - b.n);
  }
  look(id: string) {
    return this.data.looks.find((l) => l.id === id) || null;
  }
  tryon(id: string) {
    return this.data.tryons.find((t) => t.id === id) || null;
  }
}
