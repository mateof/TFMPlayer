import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ global: vi.fn() }));
vi.mock('./client', () => ({ apiClient: { getClient: async () => ({}), onReset: () => {} } }));
vi.mock('./channels.api', () => ({ channelsApi: {} }));
vi.mock('./v1', () => ({ getV1Api: async () => ({ search: { global: mocks.global } }), peekV1Api: () => null }));
vi.mock('@/services/server/capabilities', () => ({
  serverCapabilities: { get: async () => ({ features: new Set(['search.v1']) }) }
}));

import { searchApi } from './search.api';

const file = (id: string, name: string, category: string) => ({ id, name, category, isFile: true, path: '/', size: 1, type: '' });
const group = (channelId: string, channelName: string, files: unknown[]) => ({ channelId, channelName, files });

beforeEach(() => {
  mocks.global.mockReset();
});

describe('searchApi.search', () => {
  it('adds the audio that the audio filter of the server misses', async () => {
    mocks.global.mockImplementation(async ({ filter }: { filter: string }) => filter === 'audio'
      ? { channels: [group('2', 'Rock', [file('a', 'b.mp3', 'Audio')])], local: [], truncated: false }
      : {
        channels: [
          group('2', 'Rock', [file('a', 'b.mp3', 'Audio'), file('c', 'a.ape', 'Other'), file('d', 'cover.jpg', 'Photo')]),
          group('1', 'Books', [file('e', 'book.m4b', 'Audio')]),
          group('3', 'Films', [file('f', 'x.mkv', 'Video')])
        ],
        local: [], truncated: false
      });

    const result = await searchApi.search('b');
    expect(result.channels.map((g) => [g.channelName, g.files.map((f) => f.name)])).toEqual([
      ['Books', ['book.m4b']],
      ['Rock', ['a.ape', 'b.mp3']]
    ]);
    expect(mocks.global.mock.calls.every(([q]) => q.limit === 500)).toBe(true);
  });

  it('keeps the audio results when the unfiltered search fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.global.mockImplementation(async ({ filter }: { filter: string }) => {
      if (filter === 'all') throw new Error('timeout');
      return { channels: [group('2', 'Rock', [file('a', 'b.mp3', 'Audio')])], local: [], truncated: true };
    });
    const result = await searchApi.search('b');
    expect(result.channels[0].files).toHaveLength(1);
    expect(result.truncated).toBe(true);
  });
});
