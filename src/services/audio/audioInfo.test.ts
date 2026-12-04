import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiAudioInfoDto } from '@/services/api/v1';
import type { Track } from '@/types/models';

import { HttpClient } from '@/services/api/v1/http';

const features = new Set<string>();
let peeked: { http: HttpClient } | null = null;
const audioInfo = vi.fn<(channelId: string, body: { fileIds: string[]; collectionId?: string }) => Promise<ApiAudioInfoDto[]>>();

vi.mock('@/services/api/client', () => ({
  apiClient: { getBaseUrl: () => 'http://me:8080', onReset: () => {} }
}));
vi.mock('@/services/server/capabilities', () => ({
  serverCapabilities: { has: async (feature: string) => features.has(feature) }
}));
vi.mock('@/services/api/v1', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api/v1')>()),
  getV1Api: async () => ({ audio: { audioInfo } }),
  peekV1Api: () => peeked
}));

import { __resetAudioInfo, audioCoverSrc, audioDetailsFor, audioDetailsLabel, loadAudioInfo, withAudioDetails } from './audioInfo';

const answer = (ids: string[]): ApiAudioInfoDto[] =>
  ids.map((id) => ({
    fileId: id,
    messageId: 900,
    duration: 215,
    title: ` Song ${id} `,
    performer: 'Band',
    hasCover: true,
    coverUrl: 'http://docker:5000/api/v1/channels/42/messages/900/thumbnail'
  }));

const track = (extra: Partial<Track> = {}): Track => ({
  fileId: 'f1', channelId: '42', channelName: 'Music', fileName: 'f1.mp3', filePath: '/', fileType: '.mp3',
  fileSize: 1, order: 0, dateAdded: '', isLocalFile: false, streamUrl: '', title: 'f1', ...extra
});

describe('audio info', () => {
  beforeEach(() => {
    __resetAudioInfo();
    features.clear();
    audioInfo.mockReset();
    audioInfo.mockImplementation(async (_ch, body) => answer(body.fileIds));
  });

  it('does nothing on servers without files.audioInfo', async () => {
    await loadAudioInfo('42', ['f1', 'f2']);
    expect(audioInfo).not.toHaveBeenCalled();
    expect(audioDetailsFor('42', 'f1')).toBeUndefined();
    expect(withAudioDetails(track())).toEqual(track());
  });

  it('asks in batches of 500 and remembers the answers per channel and file', async () => {
    features.add('files.audioInfo');
    const ids = Array.from({ length: 1200 }, (_, i) => `id${i}`);
    await loadAudioInfo('42', ids, 'col');
    expect(audioInfo.mock.calls.map(([, body]) => body.fileIds.length)).toEqual([500, 500, 200]);
    expect(audioInfo.mock.calls[0][1].collectionId).toBe('col');

    // Known now: not asked again; another channel is another key
    await loadAudioInfo('42', ids.slice(0, 10));
    expect(audioInfo).toHaveBeenCalledTimes(3);
    expect(audioDetailsFor('7', 'id1')).toBeUndefined();
  });

  it('keeps what Telegram knows, rebasing the cover URL onto this server', async () => {
    features.add('files.audioInfo');
    audioInfo.mockImplementation(async () => [
      ...answer(['f1']),
      { fileId: 'f2', hasCover: false, title: null, performer: null, duration: null }
    ]);
    await loadAudioInfo('42', ['f1', 'f2', 'f3']);
    expect(audioDetailsFor('42', 'f1')).toEqual({
      title: 'Song f1', performer: 'Band', duration: 215, messageId: 900,
      coverUrl: 'http://me:8080/api/v1/channels/42/messages/900/thumbnail'
    });
    // Nothing useful, or not in the answer: known as "none"
    expect(audioDetailsFor('42', 'f2')).toBeNull();
    expect(audioDetailsFor('42', 'f3')).toBeNull();
    expect(audioDetailsLabel(audioDetailsFor('42', 'f1'))).toBe('Band – Song f1');
    expect(audioDetailsLabel({ title: 'Solo' })).toBe('Solo');
    expect(audioDetailsLabel(null)).toBeUndefined();
  });

  it('ignores errors and asks again later', async () => {
    features.add('files.audioInfo');
    audioInfo.mockRejectedValueOnce(new Error('boom'));
    await expect(loadAudioInfo('42', ['f1'])).resolves.toBeUndefined();
    expect(audioDetailsFor('42', 'f1')).toBeUndefined();
    await loadAudioInfo('42', ['f1']);
    expect(audioDetailsFor('42', 'f1')?.title).toBe('Song f1');
  });

  it('is the starting metadata of the tracks queued from a listing', async () => {
    features.add('files.audioInfo');
    await loadAudioInfo('42', ['f1']);
    const enriched = withAudioDetails(track());
    expect(enriched).toMatchObject({
      title: 'Song f1', artist: 'Band', duration: 215, messageId: 900,
      coverUrl: 'http://me:8080/api/v1/channels/42/messages/900/thumbnail'
    });
    // Cue sheet tracks keep the sheet's names; local files have no Telegram details
    const cue = track({ clip: { start: 0, end: 10, cueId: 'c', number: 1 } });
    expect(withAudioDetails(cue)).toBe(cue);
    expect(withAudioDetails(track({ isLocalFile: true }))).toEqual(track({ isLocalFile: true }));
  });

  it('gives the cover as an image source with the API key', () => {
    const details = { coverUrl: 'http://me:8080/api/v1/channels/42/messages/900/thumbnail' };
    peeked = null;
    expect(audioCoverSrc(details)).toBeUndefined();
    peeked = { http: new HttpClient({ baseUrl: 'http://me:8080', apiKey: 'k' }) };
    expect(audioCoverSrc(details)).toBe('http://me:8080/api/v1/channels/42/messages/900/thumbnail?apiKey=k');
    expect(audioCoverSrc({ title: 'No cover' })).toBeUndefined();
    peeked = null;
  });
});
