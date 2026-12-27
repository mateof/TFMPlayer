import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, setApiCache } from '@/db/database';
import { apiClient } from '@/services/api/client';
import { audioMetadataService } from '@/services/audio/AudioMetadataService';
import { tagEnd } from '@/utils/tagEnd';
import { embeddedCover, pickFolderImage } from './localCover';

const text = (value: string) => new TextEncoder().encode(value);
const be = (value: number, size = 4) => Uint8Array.from({ length: size }, (_, i) => (value >>> (8 * (size - 1 - i))) & 255);
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

/** A FLAC file whose cover has this many bytes. */
function flac(coverBytes: number): Uint8Array {
  const info = new Uint8Array(34);
  info.set([0x10, 0, 0x10, 0], 0);
  info.set([0x0a, 0xc4, 0x42, 0xf0, 0, 0, 0xac, 0x44], 10);
  const picture = join(be(3), be(10), text('image/jpeg'), be(0), be(1), be(1), be(24), be(0), be(coverBytes), new Uint8Array(coverBytes).fill(7));
  const block = (type: number, data: Uint8Array, last = false) => join(Uint8Array.of(type | (last ? 128 : 0)), be(data.length, 3), data);
  return join(text('fLaC'), block(0, info), block(6, picture, true), new Uint8Array(200_000));
}

function serve(file: Uint8Array) {
  const mock = vi.fn(async (_url: string, init?: RequestInit) => {
    const [, from, to] = /(\d+)-(\d+)/.exec((init!.headers as Record<string, string>).Range)!;
    const part = file.slice(Number(from), Number(to) + 1);
    return new Response(part, { status: 206, headers: { 'content-range': `bytes ${from}-${to}/${file.length}` } });
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

const coverSize = (dataUrl?: string | null) => (dataUrl ? atob(dataUrl.split(',')[1]).length : 0);

describe('covers bigger than the head of the file', () => {
  beforeEach(async () => {
    audioMetadataService.clearAllCache();
    await db.apiCache.clear();
    await db.cachedTracks.clear();
    vi.spyOn(apiClient, 'getApiKey').mockResolvedValue('secret');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ['local file', 'http://server/api/mobile/stream/local?path=a.flac'],
    ['channel file', 'http://server/api/mobile/stream/tfm/1/2']
  ])('finds the one of a FLAC: %s', async (name, url) => {
    const file = flac(900_000);
    const mock = serve(file);
    const meta = await audioMetadataService.getMetadata(name, url, file.length);
    expect(coverSize(meta?.coverArt)).toBe(900_000);
    for (const [, init] of mock.mock.calls) expect(init!.headers).toMatchObject({ 'X-API-Key': 'secret' });
  });

  it('reads again what an older version stored without a cover', async () => {
    await setApiCache('trackmeta:old', { title: 'Old', source: 'url' });
    serve(flac(900_000));
    const meta = await audioMetadataService.getMetadata('old', 'http://server/api/mobile/stream/local?path=a.flac');
    expect(coverSize(meta?.coverArt)).toBe(900_000);
  });

  it('reads the cover for a list row', async () => {
    const mock = serve(flac(300_000));
    expect(coverSize(await embeddedCover('/music/a.flac'))).toBe(300_000);
    expect(mock.mock.calls.length).toBeLessThanOrEqual(4);
  });

  it('knows where the tags end', () => {
    const file = flac(900_000);
    expect(tagEnd(file.subarray(0, 1000))).toBeGreaterThan(900_000);
    expect(tagEnd(file)).toBe(file.length - 200_000);
    expect(tagEnd(Uint8Array.of(0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 1, 0, ...new Uint8Array(200)))).toBe(138);
    expect(tagEnd(text('RIFFxxxx'))).toBe(0);
  });
});

describe('pickFolderImage', () => {
  const file = (name: string, size = 1000) => ({ id: name, name, size });
  it('prefers the usual names, then the only image', () => {
    expect(pickFolderImage([file('back.jpg'), file('Folder.JPG')])).toBe('Folder.JPG');
    expect(pickFolderImage([file('scan.png')])).toBe('scan.png');
    expect(pickFolderImage([file('a.png'), file('b.png')])).toBeNull();
    expect(pickFolderImage([file('scan.png')], true)).toBeNull();
    expect(pickFolderImage([file('cover.jpg', 50 * 1024 * 1024)])).toBeNull();
  });
});
