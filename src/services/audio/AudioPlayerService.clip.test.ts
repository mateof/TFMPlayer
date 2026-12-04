import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/types/models';

// ---- Media Session (before the player is built) ------------------------------
const session = vi.hoisted(() => {
  const mediaSession = {
    metadata: null as unknown,
    playbackState: 'none',
    setActionHandler: () => {},
    setPositionState: (() => {}) as (state: MediaPositionState) => void
  };
  Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: mediaSession });
  (globalThis as unknown as { MediaMetadata: unknown }).MediaMetadata = class {
    constructor(init: Record<string, unknown>) {
      Object.assign(this, init);
    }
  };
  return mediaSession;
});

// ---- Fake media element ----------------------------------------------------
// jsdom has no media playback: emulate just enough of HTMLMediaElement.
interface FakeState {
  paused: boolean;
  currentTime: number;
  duration: number;
  ended: boolean;
}
const state = new WeakMap<HTMLMediaElement, FakeState>();
const st = (el: HTMLMediaElement) => {
  let s = state.get(el);
  if (!s) {
    s = { paused: true, currentTime: 0, duration: NaN, ended: false };
    state.set(el, s);
  }
  return s;
};
let holdPlaying = false;

beforeEach(() => {
  const proto = window.HTMLMediaElement.prototype;
  Object.defineProperty(proto, 'paused', { configurable: true, get() { return st(this).paused; } });
  Object.defineProperty(proto, 'ended', { configurable: true, get() { return st(this).ended; } });
  Object.defineProperty(proto, 'duration', { configurable: true, get() { return st(this).duration; } });
  // Metadata is "loaded" once the duration is known
  Object.defineProperty(proto, 'readyState', { configurable: true, get() { return Number.isNaN(st(this).duration) ? 0 : 1; } });
  Object.defineProperty(proto, 'currentTime', {
    configurable: true,
    get() { return st(this).currentTime; },
    set(v: number) { st(this).currentTime = v; }
  });
  proto.play = function (this: HTMLMediaElement) {
    st(this).paused = false;
    this.dispatchEvent(new Event('play'));
    if (!holdPlaying) this.dispatchEvent(new Event('playing'));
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
    st(this).duration = this.getAttribute('src') ? 100 : NaN;
  };
});

vi.mock('@/services/api/client', () => ({
  buildStreamUrlWithAuth: async (_c: string, fileId: string) => `http://server/stream/${fileId}`,
  buildLocalStreamUrlWithAuth: async (path: string) => `http://server/local/${path}`,
  apiClient: { onReset: () => {}, getApiKey: async () => 'k' }
}));
vi.mock('@/services/cache/PlaybackCacheService', () => ({
  playbackCache: { onCached: () => {}, onProgress: () => {}, cacheTrackInBackground: async () => {}, cancel: () => {} }
}));
vi.mock('@/services/queue/QueueSourceService', () => ({ loadNextQueuePage: async () => {} }));
vi.mock('@/services/server/serverPreload', () => ({ preloadOnServer: async () => {} }));

import { audioPlayer } from './AudioPlayerService';
import { usePlayerStore } from '@/stores/playerStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { trackUid } from '@/services/player/playerTrack';

const plain = (id: string): Track => ({
  fileId: id, channelId: '1', channelName: 'c', fileName: `${id}.flac`, filePath: '/', fileType: '.flac',
  fileSize: 1, order: 0, dateAdded: '', isLocalFile: false, streamUrl: `http://server/s/${id}`
});
const cue = (file: string, number: number, start: number, end: number | null): Track => ({
  ...plain(file), title: `T${number}`, clip: { start, end, cueId: 'sheet', number }
});

type Internals = { elements: [HTMLAudioElement, HTMLAudioElement]; audio: HTMLAudioElement; outgoing: HTMLAudioElement | null };
const internals = () => audioPlayer as unknown as Internals;
const flush = () => new Promise((r) => setTimeout(r, 30));
const current = () => usePlayerStore.getState().currentTrack;

function tick(el: HTMLAudioElement, time: number) {
  st(el).currentTime = time;
  el.dispatchEvent(new Event('timeupdate'));
}

async function start(tracks: Track[], index = 0) {
  await audioPlayer.play(tracks[index], tracks, index);
  const el = internals().audio;
  st(el).duration = 100;
  el.dispatchEvent(new Event('loadedmetadata'));
  return el;
}

describe('AudioPlayerService cue sheet clips', () => {
  const album = [cue('f1', 1, 10, 40), cue('f1', 2, 40, 90), cue('f1', 3, 90, null)];

  beforeEach(() => {
    holdPlaying = false;
    audioPlayer.stop();
    usePlayerStore.setState({ shuffle: false, repeatMode: 'none', sleepTimerEndsAt: null, sleepAtEndOfTrack: false });
    useSettingsStore.setState({ crossfadeSeconds: 0, resumeLongTracks: false });
  });

  afterEach(() => {
    audioPlayer.stop();
  });

  it('starts at the clip start and reports time relative to the track', async () => {
    const el = await start(album);
    expect(el.currentTime).toBe(10);
    expect(usePlayerStore.getState().duration).toBe(30);

    tick(el, 25);
    expect(usePlayerStore.getState().position).toBe(15);
    expect(audioPlayer.currentTime).toBe(15);
    expect(audioPlayer.duration).toBe(30);

    // Seeks are relative too, and stay inside the clip
    audioPlayer.seek(5);
    expect(el.currentTime).toBe(15);
    audioPlayer.seek(500);
    expect(el.currentTime).toBe(40);
  });

  it('tells the lock screen the position inside the track', async () => {
    const calls: MediaPositionState[] = [];
    session.setPositionState = (s: MediaPositionState) => calls.push(s);
    const el = await start(album, 1);
    tick(el, 55);
    audioPlayer.forceUpdatePositionState();
    expect(calls.at(-1)).toEqual({ duration: 50, playbackRate: 1, position: 15 });
    expect((session.metadata as { title?: string } | null)?.title).toBe('T2');
  });

  it('continues into the next clip of the same file without reloading', async () => {
    const el = await start(album);
    const src = el.src;
    tick(el, 30);
    await flush();
    // Nothing is loaded in the other element for the same file
    const standby = internals().elements.find((e) => e !== el)!;
    expect(standby.getAttribute('src')).toBeNull();

    tick(el, 40);
    expect(trackUid(current()!)).toBe(trackUid(album[1]));
    expect(usePlayerStore.getState().currentIndex).toBe(1);
    expect(internals().audio).toBe(el);
    expect(el.src).toBe(src);
    expect(el.currentTime).toBe(40); // no seek: the audio just goes on
    expect(el.paused).toBe(false);
    expect(usePlayerStore.getState().duration).toBe(50);
    expect(usePlayerStore.getState().position).toBe(0);

    // The last clip plays to the end of the file
    tick(el, 90);
    expect(trackUid(current()!)).toBe(trackUid(album[2]));
    expect(usePlayerStore.getState().duration).toBe(10);
  });

  it('jumps between clips of the loaded file by seeking', async () => {
    const el = await start(album);
    await audioPlayer.play(album[2]);
    expect(internals().audio).toBe(el);
    expect(el.currentTime).toBe(90);
    expect(trackUid(current()!)).toBe(trackUid(album[2]));
    expect(usePlayerStore.getState().state).toBe('playing');
  });

  it('advances at the clip end when the next track is another file', async () => {
    const queue = [cue('f1', 1, 0, 30), plain('b')];
    const a = await start(queue);
    holdPlaying = true;
    tick(a, 30);
    await flush();
    const b = internals().audio;
    expect(b).not.toBe(a);
    expect(current()?.fileId).toBe('b');
    // The old element holds the audio session but is nearly silent: it is
    // already playing what follows the clip in its file
    expect(internals().outgoing).toBe(a);
    expect(a.volume).toBeLessThan(0.1);
    b.dispatchEvent(new Event('playing'));
    expect(internals().outgoing).toBeNull();
  });

  it('prepares the next file at its clip start for a gapless change', async () => {
    const queue = [plain('a'), cue('f2', 4, 20, 50)];
    const a = await start(queue);
    tick(a, 75);
    await flush();
    const standby = internals().elements.find((e) => e !== a)!;
    expect(standby.getAttribute('src')).toBe('http://server/stream/f2');
    expect(standby.currentTime).toBe(20);

    tick(a, 99.8);
    await flush();
    expect(internals().audio).toBe(standby);
    expect(trackUid(current()!)).toBe(trackUid(queue[1]));
    expect(standby.currentTime).toBe(20);
    expect(usePlayerStore.getState().duration).toBe(30);
  });

  it('stops at the end of the last clip of the queue', async () => {
    const a = await start([cue('f1', 1, 0, 30)]);
    tick(a, 29);
    expect(usePlayerStore.getState().state).toBe('playing');
    tick(a, 30);
    expect(usePlayerStore.getState().state).toBe('stopped');
  });

  it('repeats one clip from its own start', async () => {
    usePlayerStore.setState({ repeatMode: 'one' });
    const a = await start(album, 1);
    tick(a, 90);
    expect(a.currentTime).toBe(40);
    expect(trackUid(current()!)).toBe(trackUid(album[1]));
  });
});
