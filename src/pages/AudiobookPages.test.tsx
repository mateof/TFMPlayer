import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const books = vi.hoisted(() => {
  const base = {
    subtitle: null, narrators: ['Voz'], series: [{ name: 'Saga', sequence: '2' }], year: 2020, language: 'es',
    coverUrl: 'http://docker:8080/api/v1/library/images/abc?size=original', size: 1024, trackCount: 1, chapterCount: 2,
    status: 'matched', confidence: 1, locked: false, provider: 'itunes', channelId: 42, folderPath: '/Audiolibros/',
    createdAt: '2026-01-01T00:00:00Z'
  };
  const started = { ...base, id: 'b1', title: 'Primer libro', authors: ['Autora'], durationMs: 3_600_000, progress: {
    positionMs: 1_800_000, durationMs: 3_600_000, progress: 0.5, finished: false, speed: 1.25, startedAt: '', lastPlayedAt: '2026-06-01T00:00:00Z'
  } };
  const fresh = { ...base, id: 'b2', title: 'Segundo libro', authors: ['Otro'], durationMs: 7_200_000, progress: null };
  return {
    list: [started, fresh],
    detail: {
      ...started,
      description: 'Una historia.',
      genres: [], externalIds: {}, matchSource: 'auto', chapterSource: 'embedded', publisher: null,
      tracks: [{ index: 0, fileId: 'f1', fileName: '01.m4b', size: 1024, durationMs: 3_600_000, startMs: 0, isSplit: false, contentUrl: 'http://docker:8080/c', playbackUrl: 'http://docker:8080/c' }],
      chapters: [
        { index: 0, title: 'Prólogo', startMs: 0, endMs: 1_000_000 },
        { index: 1, title: 'El viaje', startMs: 1_000_000, endMs: 3_600_000 }
      ],
      bookmarks: [{ id: 'm1', positionMs: 1_200_000, note: 'Cita bonita', createdAt: '' }]
    }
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
  serverCapabilities: {
    get: async () => ({ apiVersion: 1, serverVersion: '4', features: new Set(['audiobooks']) }),
    has: async (f: string) => f === 'audiobooks'
  }
}));
vi.mock('@/services/api/v1', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api/v1')>()),
  getV1Api: async () => ({
    http: { baseUrl: 'http://server', authUrl: (u: string) => `${u}&apiKey=k` },
    audiobooks: {
      list: async () => ({ items: books.list, page: { page: 1, pageSize: 60, totalItems: 2, totalPages: 1, hasNext: false, hasPrevious: false } }),
      continueListening: async () => [books.list[0]],
      authors: async () => [{ name: 'Autora', count: 1, coverUrl: null, bookIds: ['b1'] }],
      series: async () => [],
      get: async () => books.detail
    }
  })
}));

import { AudiobooksPage } from './AudiobooksPage';
import { AudiobookDetailPage } from './AudiobookDetailPage';

function renderAt(url: string) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/audiobooks" element={<AudiobooksPage />} />
          <Route path="/audiobooks/:id" element={<AudiobookDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('AudiobooksPage', () => {
  it('shows continue listening and the library grid with progress', async () => {
    renderAt('/audiobooks');
    await waitFor(() => expect(screen.getByText('Continue listening')).toBeTruthy());
    expect(screen.getAllByText('Primer libro').length).toBe(2);
    expect(screen.getByText('Segundo libro')).toBeTruthy();
    expect(screen.getAllByRole('progressbar', { name: 'Listened: 50%' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('tab', { name: 'Finished books' })).toBeTruthy();
  });

  it('lists the authors', async () => {
    renderAt('/audiobooks?view=authors');
    await waitFor(() => expect(screen.getByText('Autora')).toBeTruthy());
    expect(screen.getByText('1 books')).toBeTruthy();
  });
});

describe('AudiobookDetailPage', () => {
  it('shows the book, its chapters and bookmarks and offers to continue', async () => {
    renderAt('/audiobooks/b1');
    await waitFor(() => expect(screen.getAllByRole('heading', { name: 'Primer libro' }).length).toBe(2));
    expect(screen.getByText('Narrated by Voz')).toBeTruthy();
    expect(screen.getByText(/Saga #2/)).toBeTruthy();
    expect(screen.getByText('Una historia.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Continue/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /From the beginning/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Mark as finished/ })).toBeTruthy();
    expect(screen.getByText('Prólogo')).toBeTruthy();
    expect(screen.getByText('Cita bonita')).toBeTruthy();
    // Half way, in the second chapter
    expect(screen.getByText(/30 min left · El viaje/)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: /^Download$/ })).toBeTruthy());
  });
});
