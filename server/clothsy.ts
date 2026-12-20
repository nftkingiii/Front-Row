// Thin client for the Clothsy try-on API. The key only ever lives on the server.
export class ClothsyError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryAfterMs: number | null = null,
  ) {
    super(message);
  }
}

export interface TryonState {
  id: string;
  status: 'pending' | 'success' | 'failed';
  resultUrl: string | null;
  message?: string;
}

export class ClothsyClient {
  constructor(
    private baseUrl: string,
    private apiKey: string,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  private async call<T>(path: string, init: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchImpl(this.baseUrl + path, {
        ...init,
        headers: { Authorization: `Bearer ${this.apiKey}`, ...(init.headers || {}) },
      });
    } catch (e) {
      throw new ClothsyError(0, 'NETWORK', `Could not reach Clothsy: ${(e as Error).message}`);
    }
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    if (!res.ok) {
      const ra = res.headers.get('retry-after');
      throw new ClothsyError(
        res.status,
        body?.code || `HTTP_${res.status}`,
        body?.error || res.statusText || 'Clothsy error',
        ra ? Math.max(1, Number(ra)) * 1000 : null,
      );
    }
    return body as T;
  }

  async uploadImage(bytes: Buffer, mime: 'image/jpeg' | 'image/png' = 'image/jpeg'): Promise<{ id: string; expiresAt: string }> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(bytes)], { type: mime }), mime === 'image/png' ? 'image.png' : 'image.jpg');
    return this.call('/images', { method: 'POST', body: form });
  }

  async startTryon(args: {
    person: { id: string } | { url: string };
    garment: { id: string } | { url: string };
    title?: string;
    idempotencyKey: string;
  }): Promise<{ id: string; status: string; pollUrl: string }> {
    const body: Record<string, unknown> = { consent: true };
    if ('id' in args.person) body.personImageId = args.person.id;
    else body.personImageUrl = args.person.url;
    if ('id' in args.garment) body.garmentImageId = args.garment.id;
    else body.garmentImageUrl = args.garment.url;
    if (args.title) body.title = args.title.slice(0, 120);
    return this.call('/tryons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': args.idempotencyKey },
      body: JSON.stringify(body),
    });
  }

  async getTryon(id: string): Promise<TryonState> {
    return this.call(`/tryons/${encodeURIComponent(id)}`, { method: 'GET' });
  }

  async download(url: string): Promise<Buffer> {
    // Result links are public for 24 hours, so no key is sent with this request.
    const res = await this.fetchImpl(url);
    if (!res.ok) throw new ClothsyError(res.status, 'RESULT_DOWNLOAD_FAILED', 'Could not download the try-on image');
    return Buffer.from(await res.arrayBuffer());
  }
}

/** Words a guest sees for each Clothsy error code. */
export function guestMessage(code: string): string {
  switch (code) {
    case 'PERSON_PHOTO_REJECTED':
      return 'We need a clear photo of one adult, ideally head to knees, facing the camera. Try another photo.';
    case 'IMAGE_REJECTED':
    case 'UNSUPPORTED_IMAGE':
      return 'That photo could not be used. Try a JPEG or PNG taken in good light.';
    case 'IMAGE_TOO_LARGE':
      return 'That photo is too large. Try a smaller one.';
    case 'GARMENT_REJECTED':
      return 'This look could not be fitted. The designer has been told.';
    case 'RATE_LIMITED':
      return 'The fitting room is busy. You are still in line.';
    case 'INSUFFICIENT_CREDITS':
      return 'Try-ons are paused for this show right now. You can still reserve the look.';
    case 'TIMEOUT':
      return 'The fitting took too long. Try again in a moment.';
    default:
      return 'Something went wrong with the fitting. Try again in a moment.';
  }
}
