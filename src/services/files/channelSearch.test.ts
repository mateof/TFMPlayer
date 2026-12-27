import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from '@/services/api/v1';
import { forgetFolderPaths, searchChannelTree } from './channelSearch';

const page = { page: 1, pageSize: 50, totalItems: 0, totalPages: 1, hasNext: false, hasPrevious: false };
const answer = (data: unknown) => new Response(JSON.stringify({ success: true, data, page }));

function setup() {
  const fetch = vi.fn(async (url: string) =>
    answer(new URL(url).pathname.endsWith('/search') ? [] : { items: [], currentPath: '/music/rock/' }));
  const client = createApiClient({ baseUrl: 'http://h', apiKey: 'k', fetch: fetch as unknown as typeof globalThis.fetch });
  return { client, urls: () => fetch.mock.calls.map((c) => new URL(String(c[0]))) };
}

beforeEach(forgetFolderPaths);

describe('searchChannelTree', () => {
  it('searches the whole channel from the root', async () => {
    const { client, urls } = setup();
    await searchChannelTree(client, '7', undefined, 'queen', { filter: 'audio' });
    expect(urls()).toHaveLength(1);
    expect(urls()[0].pathname).toBe('/api/v1/channels/7/files/search');
    expect(Object.fromEntries(urls()[0].searchParams)).toEqual({ q: 'queen', path: '/', filter: 'audio' });
  });

  it('searches below the open folder, asking for its path only once', async () => {
    const { client, urls } = setup();
    const found = await searchChannelTree(client, '7', 'f1', 'queen', {});
    await searchChannelTree(client, '7', 'f1', 'abba', {});
    expect(found.path).toBe('/music/rock/');
    expect(urls().map((u) => u.pathname.split('/').pop())).toEqual(['files', 'search', 'search']);
    expect(urls()[2].searchParams.get('path')).toBe('/music/rock/');
  });
});
