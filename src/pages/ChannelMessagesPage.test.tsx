import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = vi.hoisted(() => ({
  features: new Set<string>(['messages.browse', 'messages.content', 'messages.topics']),
  topics: vi.fn(),
  search: vi.fn()
}));

vi.mock('@/services/api/client', () => ({
  apiClient: { getClient: async () => ({}), onReset: () => {}, getBaseUrl: () => 'http://server', getApiKey: async () => 'k' },
  buildStreamUrlWithAuth: async () => 'http://server/stream',
  buildLocalStreamUrlWithAuth: async () => 'http://server/local',
  buildStreamUrlSync: () => 'http://server/stream',
  buildLocalStreamUrlSync: () => 'http://server/local',
  buildTranscodedUrlSync: () => '',
  buildLocalTranscodedUrlSync: () => '',
  buildV1TranscodedUrlSync: () => '',
  buildV1LocalTranscodedUrlSync: () => ''
}));
vi.mock('@/services/server/capabilities', () => ({
  serverCapabilities: {
    get: async () => ({ apiVersion: 1, serverVersion: '4', features: api.features }),
    has: async (f: string) => api.features.has(f)
  }
}));
vi.mock('@/services/api/channels.api', () => ({
  channelsApi: { getInfo: async () => ({ id: 42, name: 'Música', type: 'group' }) }
}));
vi.mock('@/services/api/v1', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api/v1')>()),
  getV1Api: async () => ({
    http: { baseUrl: 'http://server', authUrl: (u: string) => `${u}&apiKey=k` },
    messages: { topics: api.topics, search: api.search }
  })
}));

import { ChannelMessagesPage } from './ChannelMessagesPage';

const topics = [
  { id: 1, title: 'General', color: '#6fb9f0', lastMessageDate: new Date().toISOString(), isPinned: false, isClosed: false },
  { id: 7, title: 'jazz', color: '#ff93b2', lastMessageDate: '2026-01-02T10:00:00Z', isPinned: true, isClosed: true }
];

function CurrentUrl() {
  const location = useLocation();
  return <output data-testid="url">{location.pathname + location.search}</output>;
}

function renderAt(url: string) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/channels/:id/messages" element={<><ChannelMessagesPage /><CurrentUrl /></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const lastSearch = () => api.search.mock.calls.at(-1)?.[1];

describe('ChannelMessagesPage in a group with topics', () => {
  beforeEach(() => {
    api.features = new Set(['messages.browse', 'messages.content', 'messages.topics']);
    api.topics.mockReset().mockResolvedValue(topics);
    api.search.mockReset().mockResolvedValue({ items: [], total: 0, nextOffsetId: null });
  });

  it('lists the topics first, then the whole group', async () => {
    renderAt('/channels/42/messages');

    const list = await screen.findByRole('list', { name: 'Topics' });
    const entries = list.querySelectorAll('li');
    expect(entries).toHaveLength(3);
    // "General" shows "#", the others their first letter
    expect(entries[0].textContent).toContain('#');
    expect(entries[1].textContent).toMatch(/^Jjazz/);
    expect(entries[2].textContent).toContain('All messages of the group');
    expect(screen.getByText('Pinned topic')).toBeTruthy();
    expect(screen.getByText('Closed topic')).toBeTruthy();
    expect(screen.getByText('Last activity: Just now')).toBeTruthy();
    expect(api.topics).toHaveBeenCalledWith('42', expect.anything());
    expect(api.search).not.toHaveBeenCalled();
  });

  it('opens a topic with its id in the URL and in every request', async () => {
    renderAt('/channels/42/messages');
    fireEvent.click(await screen.findByRole('button', { name: /jazz/ }));

    await waitFor(() => expect(screen.getByTestId('url').textContent).toBe('/channels/42/messages?topic=7'));
    await waitFor(() => expect(lastSearch()).toMatchObject({ kind: 'audio', topicId: 7 }));
    expect(screen.getByRole('heading', { name: 'jazz' })).toBeTruthy();
    expect(await screen.findByText('No audio in this topic')).toBeTruthy();

    // The search keeps the topic
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search the chat audio' }), { target: { value: 'blue' } });
    await waitFor(() => expect(lastSearch()).toMatchObject({ q: 'blue', topicId: 7 }), { timeout: 2000 });
  });

  it('reads the whole group without a topic id', async () => {
    renderAt('/channels/42/messages?topic=all');
    await waitFor(() => expect(api.search).toHaveBeenCalled());
    expect(lastSearch()?.topicId).toBeUndefined();
    expect(screen.getByRole('heading', { name: 'All messages of the group' })).toBeTruthy();
  });

  it('shows the plain chat audio when the chat has no topics', async () => {
    api.topics.mockResolvedValue([]);
    renderAt('/channels/42/messages');
    await waitFor(() => expect(api.search).toHaveBeenCalled());
    expect(lastSearch()?.topicId).toBeUndefined();
    expect(screen.queryByRole('list', { name: 'Topics' })).toBeNull();
  });

  it('ignores topics on servers without them', async () => {
    api.features = new Set(['messages.browse', 'messages.content']);
    renderAt('/channels/42/messages?topic=7');
    await waitFor(() => expect(api.search).toHaveBeenCalled());
    expect(lastSearch()?.topicId).toBeUndefined();
    expect(api.topics).not.toHaveBeenCalled();
  });
});
