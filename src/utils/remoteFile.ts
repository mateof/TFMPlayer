// Reads of a file on the server go in blocks of this size
const BLOCK = 128 * 1024;
// No tag needs more than this: past it the file is treated as finished
const MAX_BYTES = 24 * 1024 * 1024;

interface RemoteFileOptions {
  headers?: Record<string, string>;
  /** Bytes read by the first request. */
  headBytes: number;
}

/**
 * A file on the server that can be handed to `parseBlob` of music-metadata:
 * it has what the parser uses of a Blob (`size`, `type`, `slice`), and only
 * downloads the ranges the parser asks for. So tags kept at the end of the
 * file (M4A, WAV) and covers of any size are found without downloading it.
 * Null when the server does not answer ranges or hides the file size.
 */
export async function openRemoteFile(url: string, { headers = {}, headBytes }: RemoteFileOptions): Promise<Blob | null> {
  const readRange = async (start: number, end: number): Promise<Response> => {
    const response = await fetch(url, { headers: { ...headers, Range: `bytes=${start}-${end - 1}` } });
    if (response.status !== 206) {
      await response.body?.cancel();
      throw new Error(`Range not served (${response.status})`);
    }
    return response;
  };

  let first: Response;
  try {
    first = await readRange(0, headBytes);
  } catch {
    return null;
  }
  const size = Number(/\/(\d+)/.exec(first.headers.get('content-range') ?? '')?.[1]);
  const head = new Uint8Array(await first.arrayBuffer());
  if (!size) return null;

  // The parser reads one thing at a time, so the parts never overlap
  const parts: { start: number; end: number; bytes: Uint8Array }[] = [{ start: 0, end: head.length, bytes: head }];
  let downloaded = head.length;

  const read = async (start: number, end: number): Promise<ArrayBuffer> => {
    const out = new Uint8Array(Math.max(0, end - start));
    let at = start;
    while (at < end) {
      let part = parts.find((p) => at >= p.start && at < p.end);
      if (!part) {
        if (downloaded >= MAX_BYTES) throw new Error('Too much read looking for the tags');
        // Up to the next part already here, in one request
        const next = Math.min(size, ...parts.filter((p) => p.start > at).map((p) => p.start));
        const stop = Math.min(next, Math.max(end, at + BLOCK));
        const bytes = new Uint8Array(await (await readRange(at, stop)).arrayBuffer());
        if (bytes.length === 0) throw new Error('Empty range');
        downloaded += bytes.length;
        part = { start: at, end: at + bytes.length, bytes };
        parts.push(part);
      }
      const chunk = part.bytes.subarray(at - part.start, Math.min(part.end, end) - part.start);
      out.set(chunk, at - start);
      at += chunk.length;
    }
    return out.buffer;
  };

  return {
    size,
    type: '',
    slice: (start = 0, end = size) => ({ arrayBuffer: () => read(start, Math.min(end, size)) })
  } as unknown as Blob;
}
