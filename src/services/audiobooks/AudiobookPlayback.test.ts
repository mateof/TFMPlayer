import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiAudiobookDetailDto } from '@/services/api/v1';

// ---- Fake media element (same idea as AudioPlayerService.test.ts) ----------
interface FakeState { paused: boolean; currentTime: number; duration: number; ended: boolean }
const state = new WeakMap<HTMLMediaElement, FakeState>();
const st = (el: HTMLMediaElement) => {
  let s = state.get(el);
  if (!s) {
    s = { paused: true, currentTime: 0, duration: NaN, ended: false };
    state.set(el, s);
  }
  return s;
};
// File lengths by URL (seconds), so loadedmetadata knows each one
const lengths = new Map<string, number>();

beforeEach(() => {
  const proto = window.HTMLMediaElement.prototype;
  Object.defineProperty(proto, 'paused', { configurable: true, get() { return st(this).paused; } });
  Object.defineProperty(proto, 'ended', { configurable: true, get() { return st(this).ended; } });
  Object.defineProperty(proto, 'duration', { configurable: true, get() { return st(this).duration; } });
  Object.defineProperty(proto, 'readyState', { configurable: true, get() { return Number.isFinite(st(this).duration) ? 4 : 0; } });
  Object.defineProperty(proto, 'currentTime', {
    configurable: true,
    get() { return st(this).currentTime; },
    set(v: number) { st(this).currentTime = v; }
  });
  proto.play = function (this: HTMLMediaElement) {
    st(this).paused = false;
    this.dispatchEvent(new Event('play'));
    this.dispatchEvent(new Event('playing'));
    return Promise.resolve();
  };
  proto.pause = function (this: HTMLMediaElement) {
    if (!st(this).paused) {
      st(this).paused = true;
      this.dispatchEvent(new Event('pause'));
    }
  };
  proto.load = function (this: HTMLMediaElement) {
    st(this).currentTime = 0;
    st(this).duration = NaN;
  };
});

const server = vi.hoisted(() => ({
  setProgress: [] as { id: string; body: { positionMs: number; speed?: number } }[]
}));

vi.mock('@/services/api/client', () => ({
  buildStreamUrlWithAuth: async (_c: string, fileId: string) => `http://server/stream/${fileId}`,
  buildLocalStreamUrlWithAuth: async (path: string) => `http://server/local/${path}`,
  apiClient: { onReset: () => {}, getApiKey: async () => 'key', getBaseUrl: () => 'http://server' }
}));
vi.mock('@/services/cache/PlaybackCacheService', () => ({
  playbackCache: { onCached: () => {}, onProgress: () => {}, cacheTrackInBackground: async () => {}, cancel: () => {} }
}));
vi.mock('@/services/queue/QueueSourceService', () => ({ loadNextQueuePage: async () => {} }));
vi.mock('@/services/server/serverPreload', () => ({ preloadOnServer: async () => {} }));
vi.mock('@/services/api/v1', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api/v1')>()),
  getV1Api: async () => ({
    http: { baseUrl: 'http://my-server:5000' },
    audiobooks: {
      setProgress: async (id: string, body: { positionMs: number; speed?: number }) => {
        server.setProgress.push({ id, body });
        return null;
      },
      getProgress: async () => null
    }
  })
}));

import { audioPlayer } from '@/services/audio/AudioPlayerService';
import { usePlayerStore } from '@/stores/playerStore';
import { db } from '@/db/database';
import { audiobookPlayback, useAudiobookSession } from './AudiobookPlayback';
import { bookToTracks, toSessionBook } from './audiobookTracks';

type Internals = { audio: HTMLAudioElement };
const active = () => (audioPlayer as unknown as Internals).audio;
const flush = () => new Promise((r) => setTimeout(r, 30));

/** The active element got its metadata (as the browser would after load). */
function loaded(el = active()) {
  const length = lengths.get(el.src.split('?')[0]) ?? 100;
  st(el).duration = length;
  el.dispatchEvent(new Event('loadedmetadata'));
}

function tick(time: number, el = active()) {
  st(el).currentTime = time;
  el.dispatchEvent(new Event('timeupdate'));
}

// Two files: 0-100 s and 100-250 s; chapters at 0, 60 s and 150 s
const book = (extra: Partial<ApiAudiobookDetailDto> = {}): ApiAudiobookDetailDto => ({
  id: 'book1',
  title: 'El libro',
  authors: ['Autora'],
  narrators: ['Voz'],
  series: [],
  durationMs: 250_000,
  size: 2,
  trackCount: 2,
  chapterCount: 3,
  status: 'matched',
  confidence: 1,
  locked: false,
  channelId: 42,
  folderPath: '/Audiolibros/Autora/El libro/',
  createdAt: '2026-01-01T00:00:00Z',
  genres: [],
  externalIds: {},
  matchSource: 'auto',
  chapterSource: 'embedded',
  tracks: [
    { index: 0, fileId: 'f1', fileName: '01.mp3', size: 1, durationMs: 100_000, startMs: 0, isSplit: false, contentUrl: 'http://docker:8080/api/v1/channels/42/files/f1/content', playbackUrl: 'http://docker:8080/api/v1/channels/42/files/f1/content' },
    { index: 1, fileId: 'f2', fileName: '02.mp3', size: 1, durationMs: 150_000, startMs: 100_000, isSplit: false, contentUrl: 'http://docker:8080/api/v1/channels/42/files/f2/content', playbackUrl: 'http://docker:8080/api/v1/channels/42/files/f2/content' }
  ],
  chapters: [
    { index: 0, title: 'Uno', startMs: 0, endMs: 60_000 },
    { index: 1, title: 'Dos', startMs: 60_000, endMs: 150_000 },
    { index: 2, title: 'Tres', startMs: 150_000, endMs: 250_000 }
  ],
  bookmarks: [],
  progress: null,
  ...extra
});

beforeEach(async () => {
  lengths.clear();
  lengths.set('http://my-server:5000/api/v1/channels/42/files/f1/content', 100);
  lengths.set('http://my-server:5000/api/v1/channels/42/files/f2/content', 150);
  server.setProgress.length = 0;
  audioPlayer.stop();
  usePlayerStore.setState({ queue: [], currentIndex: 0, currentTrack: null, shuffle: false, repeatMode: 'none' });
  useAudiobookSession.setState({ book: null, speed: 1, positionMs: 0, chapterIndex: -1 });
  await db.audiobookProgress.clear();
  audiobookPlayback.start();
});

describe('book -> queue tracks', () => {
  it('puts the files on the configured server, in order, with their place in the book', () => {
    const tracks = bookToTracks(book(), 'http://my-server:5000');
    expect(tracks.map((t) => t.streamUrl)).toEqual([
      'http://my-server:5000/api/v1/channels/42/files/f1/content',
      'http://my-server:5000/api/v1/channels/42/files/f2/content'
    ]);
    expect(tracks[1]).toMatchObject({ fileId: 'f2', channelId: '42', title: 'El libro', artist: 'Autora', audiobook: { bookId: 'book1', index: 1, startMs: 100_000 } });
  });

  it('keeps one chapter per file when the book has no chapters', () => {
    expect(toSessionBook(book({ chapters: [] })).chapters.map((c) => c.startMs)).toEqual([0, 100_000]);
  });
});

describe('audiobook playback', () => {
  it('resumes at the saved position, in the right file, at the saved speed', async () => {
    await audiobookPlayback.play(book({
      progress: { positionMs: 130_000, durationMs: 250_000, progress: 0.52, finished: false, speed: 1.5, startedAt: '', lastPlayedAt: '2026-06-01T00:00:00Z' }
    }));
    const store = usePlayerStore.getState();
    expect(store.currentIndex).toBe(1);
    expect(store.queue).toHaveLength(2);
    const el = active();
    expect(el.src).toBe('http://my-server:5000/api/v1/channels/42/files/f2/content?apiKey=key');
    loaded(el);
    expect(el.currentTime).toBe(30);
    expect(el.playbackRate).toBe(1.5);
    expect(el.preservesPitch).toBe(true);
    expect(useAudiobookSession.getState().speed).toBe(1.5);
  });

  it('starts a finished book from the beginning', async () => {
    await audiobookPlayback.play(book({
      progress: { positionMs: 250_000, durationMs: 250_000, progress: 1, finished: true, startedAt: '', lastPlayedAt: '2026-06-01T00:00:00Z' }
    }));
    expect(usePlayerStore.getState().currentIndex).toBe(0);
    loaded();
    expect(active().currentTime).toBe(0);
  });

  it('follows the book position and the chapter as the file plays', async () => {
    await audiobookPlayback.play(book(), 0);
    loaded();
    tick(10);
    tick(65);
    expect(useAudiobookSession.getState()).toMatchObject({ positionMs: 65_000, chapterIndex: 1 });
  });

  it('moves by chapters with the player next/previous (lock screen, shortcuts)', async () => {
    await audiobookPlayback.play(book(), 0);
    loaded();
    tick(10);
    await audioPlayer.next();
    // Chapter 2 starts at 60 s, same file
    expect(usePlayerStore.getState().currentIndex).toBe(0);
    expect(active().currentTime).toBe(60);

    tick(61);
    await audioPlayer.next();
    // Chapter 3 starts at 150 s: 50 s into the second file
    await flush();
    expect(usePlayerStore.getState().currentIndex).toBe(1);
    loaded();
    expect(active().currentTime).toBe(50);

    tick(60);
    // 10 s into the chapter: back to its start
    await audioPlayer.previous();
    expect(active().currentTime).toBe(50);
  });

  it('skips across files on the book timeline', async () => {
    await audiobookPlayback.play(book(), 0);
    loaded();
    tick(80);
    audiobookPlayback.skip(30);
    await flush();
    expect(usePlayerStore.getState().currentIndex).toBe(1);
    loaded();
    expect(active().currentTime).toBe(10);
  });

  it('plays the files in order whatever shuffle says', async () => {
    usePlayerStore.setState({ shuffle: true });
    await audiobookPlayback.play(book(), 0);
    loaded();
    tick(75);
    await flush();
    tick(99.8);
    await flush();
    expect(usePlayerStore.getState().currentIndex).toBe(1);
  });

  it('stops at the end of the book (no repeat) and saves it as finished', async () => {
    usePlayerStore.setState({ repeatMode: 'all' });
    await audiobookPlayback.play(book(), 240_000);
    const el = active();
    loaded(el);
    tick(141, el);
    tick(149.9, el);
    expect(el.loop).toBe(false);
    st(el).ended = true;
    el.dispatchEvent(new Event('ended'));
    await flush();
    expect(usePlayerStore.getState().state).toBe('stopped');
    expect(server.setProgress[server.setProgress.length - 1]).toMatchObject({ body: { positionMs: 250_000, finished: true } });
  });

  it('sleep timer: pauses at the end of a chapter inside a file', async () => {
    await audiobookPlayback.play(book(), 0);
    loaded();
    tick(50);
    audiobookPlayback.sleepAtChapterEnd();
    tick(55);
    expect(usePlayerStore.getState().state).toBe('playing');
    tick(59.8);
    expect(usePlayerStore.getState().state).toBe('paused');
    expect(usePlayerStore.getState().sleepAtEndOfChapter).toBe(false);
  });

  it('sleep timer: a chapter ending with its file uses the player end of track', async () => {
    await audiobookPlayback.play(book(), 70_000);
    loaded();
    tick(71);
    audiobookPlayback.sleepAtChapterEnd();
    tick(72);
    // Chapter "Dos" ends at 150 s, inside the second file: not at this file's end
    expect(usePlayerStore.getState().sleepAtEndOfTrack).toBe(false);
    await audiobookPlayback.play(book({ chapters: [] }), 70_000);
    loaded();
    tick(71);
    audiobookPlayback.sleepAtChapterEnd();
    tick(72);
    // One chapter per file: the chapter ends where the file does
    expect(usePlayerStore.getState().sleepAtEndOfTrack).toBe(true);
  });

  it('saves the book position (and speed) when paused', async () => {
    await audiobookPlayback.play(book(), 100_000);
    loaded();
    tick(1);
    tick(12);
    audiobookPlayback.setSpeed(1.25);
    audioPlayer.pause();
    await flush();
    const last = server.setProgress[server.setProgress.length - 1];
    expect(last).toMatchObject({ id: 'book1', body: { positionMs: 112_000, speed: 1.25 } });
  });
});
