import { getV1Api } from '@/services/api/v1';

// data: URL per image (null = there is none), for the session
const known = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();
const MAX_REMEMBERED = 300;

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsDataURL(blob);
  });
}

/** Fetches an image of the v1 API (header auth) as a data: URL, remembered per key. */
export function fetchCover(key: string, path: string): Promise<string | null> {
  if (known.has(key)) return Promise.resolve(known.get(key)!);
  let pending = inflight.get(key);
  if (!pending) {
    pending = (async () => {
      try {
        const v1 = await getV1Api();
        const response = await v1.http.raw('GET', path, { headers: { Accept: 'image/*' } });
        const blob = await response.blob();
        const url = blob.size > 0 && blob.type.startsWith('image/') ? await toDataUrl(blob) : null;
        if (known.size >= MAX_REMEMBERED) known.clear();
        known.set(key, url);
        return url;
      } catch {
        // 404: the message has no thumbnail. Network errors are not remembered
        return null;
      } finally {
        inflight.delete(key);
      }
    })();
    inflight.set(key, pending);
  }
  return pending;
}

/** What is known of an image (undefined: not asked yet). */
export function knownCover(key: string): string | null | undefined {
  return known.get(key);
}

/** Test helper. */
export function __resetFetchedCovers(): void {
  known.clear();
  inflight.clear();
}
