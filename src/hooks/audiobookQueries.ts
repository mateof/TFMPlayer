import { useEffect, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { getV1Api, isApiError, AUDIOBOOKS_DISABLED, type AudiobookListQuery } from '@/services/api/v1';
import { queryKeys } from '@/services/query/queryClient';
import { progressSync } from '@/services/audiobooks/progressSync';
import { useServerFeatures } from '@/hooks/useServerFeatures';

// Persisted through the apiCache table: the screens render offline
const persisted = { meta: { persist: true } } as const;
const PAGE_SIZE = 60;

const AVAILABLE_KEY = 'tfm.audiobooksAvailable';

function readRemembered(): boolean {
  try {
    return localStorage.getItem(AVAILABLE_KEY) === '1';
  } catch {
    return false;
  }
}

function remember(value: boolean): void {
  try {
    if (value) localStorage.setItem(AVAILABLE_KEY, '1');
    else localStorage.removeItem(AVAILABLE_KEY);
  } catch {
    // ignore
  }
}

/**
 * The server has audiobooks (`audiobooks` capability). Offline the
 * capabilities come back empty, so the last answer is remembered: downloaded
 * books stay reachable without network.
 */
export function useAudiobooksAvailable(): { available: boolean; loaded: boolean } {
  const { features, loaded } = useServerFeatures();
  const known = features.size > 0;
  const available = known ? features.has('audiobooks') : readRemembered();
  useEffect(() => {
    if (known) remember(features.has('audiobooks'));
  }, [known, features]);
  return { available, loaded: loaded || available };
}

/** The catalogue is switched off in the server settings (503 audiobooks_disabled). */
export function isAudiobooksDisabled(error: unknown): boolean {
  return isApiError(error) && (error.code === AUDIOBOOKS_DISABLED || error.status === 503);
}

const api = async () => (await getV1Api()).audiobooks;

export function useContinueListening(enabled = true) {
  return useQuery({
    queryKey: queryKeys.audiobooks.continue,
    queryFn: async () => (await api()).continueListening(20),
    enabled,
    ...persisted
  });
}

export function useAudiobookList(query: Omit<AudiobookListQuery, 'page' | 'pageSize'>, enabled = true) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.audiobooks.all, 'list', query],
    queryFn: async ({ pageParam }) => (await api()).list({ ...query, page: pageParam, pageSize: PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page.hasNext ? last.page.page + 1 : undefined),
    enabled,
    retry: (count, error) => !isAudiobooksDisabled(error) && count < 1,
    ...persisted
  });
}

export function useAudiobookAuthors(enabled = true) {
  return useQuery({
    queryKey: [...queryKeys.audiobooks.all, 'authors'],
    queryFn: async () => (await api()).authors(),
    enabled,
    retry: (count, error) => !isAudiobooksDisabled(error) && count < 1,
    ...persisted
  });
}

export function useAudiobookSeries(enabled = true) {
  return useQuery({
    queryKey: [...queryKeys.audiobooks.all, 'series'],
    queryFn: async () => (await api()).series(),
    enabled,
    retry: (count, error) => !isAudiobooksDisabled(error) && count < 1,
    ...persisted
  });
}

/** One book; its server progress becomes the device copy unless a change is queued. */
export function useAudiobook(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.audiobooks.detail(id ?? ''),
    queryFn: async () => {
      const book = await (await api()).get(id!);
      void progressSync.adoptServer(book.id, book.progress ?? null).catch(() => {});
      return book;
    },
    enabled: !!id,
    ...persisted
  });
}

/**
 * URL of a server image usable in `<img>` (on the configured server, with
 * the key in the query string); null until the client is ready.
 */
export function useServerImageUrl(url: string | null | undefined): string | null {
  const [resolved, setResolved] = useState<{ from: string; to: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    getV1Api()
      .then((client) => {
        if (!cancelled) setResolved({ from: url, to: client.http.authUrl(url) });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [url]);
  return url && resolved?.from === url ? resolved.to : null;
}
