import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const data = vi.hoisted(() => {
  const channel = (id: number, name: string, type: 'channel' | 'group' | 'chat', extra: object = {}) => ({
    id, name, type, imageUrl: '', isOwner: false, canPost: false, isFavorite: false, fileCount: 3, ...extra
  });
  return {
    channels: [
      channel(1, 'Jazz channel', 'channel'),
      channel(2, 'Music group', 'group'),
      channel(3, 'Forum group', 'group', { isForum: true }),
      channel(4, 'Private chat', 'chat')
    ]
  };
});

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
  serverCapabilities: { get: async () => ({ apiVersion: 1, serverVersion: '4', features: new Set() }), has: async () => false }
}));
vi.mock('@/services/api/channels.api', () => ({
  channelsApi: {
    getAll: async () => data.channels,
    getFavorites: async () => [],
    getFolders: async () => ({ folders: [], ungroupedChannels: [] })
  }
}));

import { ChannelsPage } from './ChannelsPage';

function CurrentUrl() {
  const location = useLocation();
  return <output data-testid="url">{location.pathname + location.search}</output>;
}

function renderAt(url: string) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <ChannelsPage />
        <CurrentUrl />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('ChannelsPage groups tab', () => {
  it('lists only the groups, with topics or not', async () => {
    renderAt('/channels');
    fireEvent.click(screen.getByRole('tab', { name: 'Groups' }));

    expect(await screen.findByText('Music group')).toBeTruthy();
    expect(screen.getByText('Forum group')).toBeTruthy();
    expect(screen.queryByText('Jazz channel')).toBeNull();
    expect(screen.queryByText('Private chat')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Groups' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('url').textContent).toBe('/channels?tab=groups');
  });

  it('opens on the groups tab from the URL and filters it with the search', async () => {
    renderAt('/channels?tab=groups');
    expect(await screen.findByText('Music group')).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('Search channels...'), { target: { value: 'forum' } });
    expect(screen.queryByText('Music group')).toBeNull();
    expect(screen.getByText('Forum group')).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('Search channels...'), { target: { value: 'nothing' } });
    expect(screen.getByText('You are not in any group')).toBeTruthy();
  });
});
