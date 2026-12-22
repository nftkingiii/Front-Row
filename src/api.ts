import type { BoardView, PublicLook, PublicShow, TryonView } from '../shared/types';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new ApiError(0, 'NETWORK', 'You seem to be offline. Check your connection and try again.');
  }
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body.code || 'ERROR', body.message || 'Something went wrong.');
  return body as T;
}

const json = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

export const api = {
  health: () => req<{ mode: 'live' | 'mock'; queue: number }>('/api/health'),
  createShow: (title: string, designerName: string) => req<{ show: PublicShow; adminToken: string }>('/api/shows', json({ title, designerName })),
  sampleShow: () => req<{ show: PublicShow; adminToken: string }>('/api/sample-show', { method: 'POST' }),
  show: (slug: string) => req<PublicShow>(`/api/shows/${slug}`),
  addLook: (slug: string, token: string, fd: FormData) =>
    req<PublicLook>(`/api/shows/${slug}/looks`, { method: 'POST', body: fd, headers: { 'x-admin-token': token } }),
  removeLook: (slug: string, token: string, id: string) =>
    req<void>(`/api/shows/${slug}/looks/${id}`, { method: 'DELETE', headers: { 'x-admin-token': token } }),
  startTryon: (fd: FormData) => req<TryonView>('/api/tryons', { method: 'POST', body: fd }),
  houseTryon: (slug: string, lookId: string) => req<{ id: string }>(`/api/shows/${slug}/house-tryons`, json({ lookId })),
  tryon: (id: string) => req<TryonView>(`/api/tryons/${id}`),
  reserve: (slug: string, body: { lookId: string; size: string; name: string; contact: string; tryonId?: string }) =>
    req<{ id: string }>(`/api/shows/${slug}/reservations`, json(body)),
  board: (slug: string, token: string) =>
    req<BoardView & { reservations: { id: string; lookName: string; size: string; name: string; contact: string; at: string }[] }>(
      `/api/shows/${slug}/board?token=${encodeURIComponent(token)}`,
    ),
};

/** The designer's secret link keeps its token after the #, so it never reaches server logs. */
export function designerToken(slug: string): string {
  const fromHash = new URLSearchParams(location.hash.slice(1)).get('token');
  if (fromHash) localStorage.setItem(`fr-token-${slug}`, fromHash);
  return fromHash || localStorage.getItem(`fr-token-${slug}`) || '';
}
