import type { PresetId } from './presets.js';

export type TryonStatus = 'queued' | 'running' | 'success' | 'failed';

export interface PublicLook {
  id: string;
  n: number;
  name: string;
  price: string | null;
  sizes: string[];
  imageUrl: string;
  /** Set when the look is one of our sample looks with ready-made house-model photos. */
  preset: PresetId | null;
}

export interface PublicShow {
  slug: string;
  title: string;
  designerName: string;
  looks: PublicLook[];
}

export interface TryonView {
  id: string;
  lookId: string;
  status: TryonStatus;
  queuePosition: number | null;
  resultUrl: string | null;
  error: { code: string; message: string } | null;
  demo: boolean;
  /** From the start of the Clothsy try-on to its picture. In demo mode this is a made-up wait, so never show it as a real time. */
  latencyMs: number | null;
}

export interface BoardLook {
  lookId: string;
  n: number;
  name: string;
  tryons: number;
  reservations: number;
  sizes: Record<string, number>;
}

export interface BoardView {
  show: PublicShow;
  mode: 'live' | 'mock';
  /** `house` is how many of the try-ons were on our AI models. They use ready-made pictures, so they never count towards the average time. */
  totals: { tryons: number; house: number; reservations: number; avgLatencyMs: number | null };
  looks: BoardLook[];
  recent: { at: string; kind: 'tryon' | 'reservation'; lookName: string; detail: string }[];
}
