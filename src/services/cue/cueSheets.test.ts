import { describe, expect, it, vi } from 'vitest';
import type { ApiCueSheetDto, ApiFileDto } from '@/services/api/v1';

vi.mock('@/services/api/client', () => ({
  apiClient: { getBaseUrl: () => 'http://me:8080', onReset: () => {}, getApiKey: async () => 'k' },
  buildStreamUrlSync: (ch: string, id: string) => `http://me:8080/api/mobile/stream/tfm/${ch}/${id}`,
  buildLocalStreamUrlSync: (p: string) => `http://me:8080/api/mobile/stream/local?path=${p}`
}));
vi.mock('@/services/server/capabilities', () => ({ serverCapabilities: { has: async () => true } }));

import { cueToTracks, isCueFile, playableCueTracks } from './cueSheets';
import { canSyncTrack, trackKey, trackUid } from '@/services/player/playerTrack';
import { dedupeTracks } from '@/utils/collectTracks';

const audio = (extra: Partial<ApiFileDto> = {}): ApiFileDto => ({
  id: 'flac1', name: 'Album.flac', path: '/music/', parentId: null, isFile: true, hasChildren: false,
  size: 300_000_000, sizeText: '286 MB', type: '.flac', category: 'Audio', dateCreated: '2026-01-01',
  dateModified: '2026-01-01', messageId: 77, isSplit: false, md5Hash: null, xxHash: null,
  streamUrl: null, downloadUrl: null, ...extra
});

const sheet = (extra: Partial<ApiCueSheetDto> = {}): ApiCueSheetDto => ({
  id: 'cue1',
  name: 'Album.cue',
  title: 'The Album',
  performer: 'The Band',
  date: '1999',
  genre: 'Rock',
  missingFiles: [],
  tracks: [
    { number: 1, title: 'Intro', performer: null, start: 0, end: 61.5, fileName: 'Album.flac', file: audio() },
    { number: 2, title: null, performer: 'Guest', start: 61.5, end: 200, fileName: 'Album.flac', file: audio() },
    { number: 3, title: 'Outro', performer: null, start: 200, end: null, fileName: 'Album.flac', file: audio() }
  ],
  ...extra
});

describe('cue sheet tracks', () => {
  it('recognises cue files', () => {
    expect(isCueFile({ name: 'A.CUE', category: 'Document' })).toBe(true);
    expect(isCueFile({ name: 'a.flac', category: 'Audio' })).toBe(false);
    expect(isCueFile({ name: 'x.cue', category: 'Folder' })).toBe(false);
  });

  it('turns every cue track into a queue track that plays a slice of the file', () => {
    const tracks = playableCueTracks(sheet(), { kind: 'channel', channelId: '42', channelName: 'Music' });
    expect(tracks).toHaveLength(3);
    const [first, second, last] = tracks;

    // The whole file: shared stream, cache and downloads
    expect(first.fileId).toBe('flac1');
    expect(second.fileId).toBe('flac1');
    expect(first.streamUrl).toBe('http://me:8080/api/mobile/stream/tfm/42/flac1');
    expect(first.messageId).toBe(77);

    expect(first).toMatchObject({ title: 'Intro', artist: 'The Band', album: 'The Album', duration: 61.5 });
    expect(first.clip).toEqual({ start: 0, end: 61.5, cueId: 'cue1', number: 1 });
    // No title: "Track N"; the track performer wins over the album one
    expect(second).toMatchObject({ title: 'Track 2', artist: 'Guest', duration: 138.5 });
    // Last track of the file: plays to the end, length unknown
    expect(last.clip).toEqual({ start: 200, end: null, cueId: 'cue1', number: 3 });
    expect(last.duration).toBeUndefined();
  });

  it('gives each cue track its own identity, kept off the server', () => {
    const tracks = playableCueTracks(sheet(), { kind: 'channel', channelId: '42', channelName: 'Music' });
    expect(tracks.map(trackKey)).toEqual(['cue:42:cue1:1', 'cue:42:cue1:2', 'cue:42:cue1:3']);
    expect(new Set(tracks.map(trackUid)).size).toBe(3);
    expect(dedupeTracks([...tracks, tracks[0]])).toHaveLength(3);
    expect(tracks.every((tr) => !canSyncTrack(tr))).toBe(true);
    // A plain track of the same file keeps the server key
    expect(trackKey({ ...tracks[0], clip: undefined })).toBe('channel:42:flac1');
  });

  it('leaves a hole where the audio file was not found', () => {
    const data = sheet();
    data.tracks[1] = { ...data.tracks[1], file: null };
    const tracks = cueToTracks(data, { kind: 'channel', channelId: '42', channelName: 'Music' });
    expect(tracks[1]).toBeNull();
    expect(playableCueTracks(data, { kind: 'channel', channelId: '42', channelName: 'Music' })).toHaveLength(2);
  });

  it('builds local tracks from the path and keys them by the sheet path', () => {
    const data = sheet({
      id: 'music/Album.cue',
      tracks: [{ number: 1, title: 'A', start: 0, end: 10, fileName: 'Album.flac', file: audio({ id: 'music/Album.flac' }) }]
    });
    const [track] = playableCueTracks(data, { kind: 'local' });
    expect(track.isLocalFile).toBe(true);
    expect(track.fileId).toBe('/music/Album.flac');
    expect(track.streamUrl).toBe('http://me:8080/api/mobile/stream/local?path=/music/Album.flac');
    expect(trackKey(track)).toBe('cue:local:music/Album.cue:1');
  });

  it('plays shared collection tracks from the v1 URL, rebased onto this server address', () => {
    const data = sheet({
      tracks: [{
        number: 1, title: 'A', start: 5, end: 10, fileName: 'Album.flac',
        file: audio({ playbackUrl: 'http://docker:5000/api/v1/channels/42/files/flac1/content?collectionId=c9' })
      }]
    });
    const [track] = playableCueTracks(data, { kind: 'channel', channelId: '42', channelName: 'Shared', collectionId: 'c9' });
    expect(track.streamUrl).toBe('http://me:8080/api/v1/channels/42/files/flac1/content?collectionId=c9');
  });
});
