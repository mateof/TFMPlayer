import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { audioPlayer, type PlaybackDelegate } from '@/services/audio/AudioPlayerService';
import { getV1Api, type ApiAudiobookDetailDto } from '@/services/api/v1';
import { queryClient, queryKeys } from '@/services/query/queryClient';
import { usePlayerStore } from '@/stores/playerStore';
import { useUiStore } from '@/stores/uiStore';
import type { Track } from '@/types/models';
import { log } from '@/utils/logger';
import { t } from '@/i18n';
import { bookToTracks, toSessionBook, type SessionBook } from './audiobookTracks';
import { pickProgress, progressSync, startProgressSync } from './progressSync';
import {
  chapterEnd, chapterIndexAt, clampSpeed, globalPosition, isBookFinished, locate, nextChapterTarget,
  previousChapterTarget, skipTarget
} from './timeline';

/** Seconds of the back / forward buttons in a book. */
export const SKIP_BACK_SECONDS = 15;
export const SKIP_FORWARD_SECONDS = 30;

// Progress goes to the server this often while playing
const SAVE_INTERVAL_MS = 15_000;
// A chapter ending this close to the end of its file is left to the
// player's own "end of track" (exact, with the file's real end)
const CHAPTER_AT_FILE_END_MS = 1_500;
// timeupdate comes every ~250 ms: stop this close before the chapter end
const CHAPTER_END_LEAD_MS = 300;

interface SessionState {
  /** The book of the audiobook tracks in the queue. */
  book: SessionBook | null;
  speed: number;
  /** Live position on the book timeline (ms). */
  positionMs: number;
  chapterIndex: number;
}

/** The book being listened to; kept across reloads so the queue still makes sense. */
export const useAudiobookSession = create<SessionState>()(
  persist(
    () => ({ book: null, speed: 1, positionMs: 0, chapterIndex: -1 }) as SessionState,
    {
      name: 'tfm-audiobook-session',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ book: s.book, speed: s.speed, positionMs: s.positionMs, chapterIndex: s.chapterIndex })
    }
  )
);

/** The current track is a file of the session book. */
function activeBook(track: Track | null = usePlayerStore.getState().currentTrack): SessionBook | null {
  const book = useAudiobookSession.getState().book;
  if (!book || !track?.audiobook || track.audiobook.bookId !== book.id) return null;
  return book;
}

/** Book position of the player right now. */
function currentPositionMs(): number {
  const { currentTrack, position } = usePlayerStore.getState();
  if (!currentTrack?.audiobook) return useAudiobookSession.getState().positionMs;
  return Math.round(currentTrack.audiobook.startMs + Math.max(0, position) * 1000);
}

function baseUrlOf(api: Awaited<ReturnType<typeof getV1Api>>): string {
  return api.http.baseUrl;
}

class AudiobookPlayback implements PlaybackDelegate {
  readonly skipBackSeconds = SKIP_BACK_SECONDS;
  readonly skipForwardSeconds = SKIP_FORWARD_SECONDS;
  private started = false;
  private lastSaveAt = 0;
  private lastTrackUid: string | null = null;
  // Position the store still held when the file changed (not of the new file)
  private stalePosition: number | null = null;

  owns(track: Track | null | undefined): boolean {
    return !!track && !!activeBook(track);
  }

  metadata(track: Track): { title: string; artist: string; album: string } | null {
    const book = activeBook(track);
    if (!book) return null;
    const chapter = book.chapters[useAudiobookSession.getState().chapterIndex];
    return {
      title: chapter?.title || book.title,
      artist: book.authors.join(', '),
      album: book.title
    };
  }

  /** Wires the session to the player (once, at startup). */
  start(): void {
    if (this.started) return;
    this.started = true;
    audioPlayer.setDelegate(this);
    const speed = useAudiobookSession.getState().speed;
    audioPlayer.setAudiobookRate(speed);
    usePlayerStore.subscribe((s, prev) => this.onPlayerChange(s, prev));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.saveNow({ keepalive: true });
    });
    window.addEventListener('pagehide', () => this.saveNow({ keepalive: true }));
    startProgressSync();
  }

  // ---------------------------------------------------------------------------
  // Starting a book
  // ---------------------------------------------------------------------------

  /**
   * Plays a book: from `positionMs` when given, else where it was left (the
   * newest of this device and the server), from the start when finished.
   */
  async play(detail: ApiAudiobookDetailDto, positionMs?: number): Promise<void> {
    const api = await getV1Api();
    const tracks = bookToTracks(detail, baseUrlOf(api));
    if (tracks.length === 0) {
      useUiStore.getState().addToast(t('This audiobook has no audio files'), 'error');
      return;
    }
    const book = toSessionBook(detail);
    const local = await progressSync.get(detail.id).catch(() => undefined);
    const progress = pickProgress(detail.progress, local);

    let start = positionMs;
    if (start === undefined) start = progress && !progress.finished ? progress.positionMs : 0;
    start = Math.max(0, Math.min(start, book.durationMs || start));

    // Same book already loaded: just move
    if (activeBook() && useAudiobookSession.getState().book?.id === book.id && usePlayerStore.getState().queue.length === tracks.length) {
      useAudiobookSession.setState({ book });
      this.seekTo(start, { play: true });
      return;
    }

    // Leaving another book: keep its place
    this.saveNow();
    const speed = clampSpeed(progress?.speed ?? useAudiobookSession.getState().speed);
    useAudiobookSession.setState({ book, speed, positionMs: start, chapterIndex: chapterIndexAt(book.chapters, start) });
    audioPlayer.setAudiobookRate(speed);
    const { index, offsetMs } = locate(book.tracks, start);
    this.lastTrackUid = null;
    await audioPlayer.play(tracks[index], tracks, index, { startAt: offsetMs / 1000 });
  }

  // ---------------------------------------------------------------------------
  // Moving inside the book
  // ---------------------------------------------------------------------------

  /** Goes to a book position (another file if needed). `play` starts playback when paused. */
  seekTo(positionMs: number, options: { play?: boolean } = {}): void {
    const book = activeBook();
    if (!book) return;
    const target = skipTarget(positionMs, 0, book.durationMs);
    const { index, offsetMs } = locate(book.tracks, target);
    const store = usePlayerStore.getState();
    useAudiobookSession.setState({ positionMs: target, chapterIndex: chapterIndexAt(book.chapters, target) });
    audioPlayer.refreshMediaSession();
    if (index === store.currentIndex) {
      audioPlayer.seek(offsetMs / 1000);
      if (options.play && store.state !== 'playing') audioPlayer.resume();
    } else {
      void audioPlayer.playAtIndex(index, { startAt: offsetMs / 1000 });
    }
    this.saveNow();
  }

  skip(seconds: number): void {
    const book = activeBook();
    if (!book) return;
    this.seekTo(skipTarget(currentPositionMs(), seconds * 1000, book.durationMs));
  }

  next(): void {
    const book = activeBook();
    if (!book) return;
    const target = nextChapterTarget(book.chapters, currentPositionMs());
    if (target !== null) this.seekTo(target);
  }

  previous(): void {
    const book = activeBook();
    if (!book) return;
    this.seekTo(previousChapterTarget(book.chapters, currentPositionMs()));
  }

  goToChapter(index: number): void {
    const book = activeBook();
    const chapter = book?.chapters[index];
    if (chapter) this.seekTo(chapter.startMs, { play: true });
  }

  setSpeed(speed: number): void {
    const value = clampSpeed(speed);
    useAudiobookSession.setState({ speed: value });
    audioPlayer.setAudiobookRate(value);
    this.saveNow();
  }

  /** Sleep timer at the end of the current chapter. */
  sleepAtChapterEnd(): void {
    usePlayerStore.getState().setSleepAtEndOfChapter();
  }

  // ---------------------------------------------------------------------------
  // Bookmarks
  // ---------------------------------------------------------------------------

  async addBookmark(note: string | null, positionMs = currentPositionMs()): Promise<boolean> {
    const book = useAudiobookSession.getState().book;
    if (!book) return false;
    try {
      await (await getV1Api()).audiobooks.addBookmark(book.id, { positionMs: Math.round(positionMs), note: note?.trim() || null });
      void queryClient.invalidateQueries({ queryKey: queryKeys.audiobooks.detail(book.id) });
      useUiStore.getState().addToast(t('Bookmark added'), 'success');
      return true;
    } catch (error) {
      log.warn('Could not add the bookmark:', error);
      useUiStore.getState().addToast(t('Could not add the bookmark (are you online?)'), 'error');
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Progress
  // ---------------------------------------------------------------------------

  /** Sends the book position now (no-op outside a book). */
  saveNow(options: { keepalive?: boolean; finished?: boolean } = {}): void {
    const book = activeBook();
    if (!book) return;
    const positionMs = options.finished ? book.durationMs : currentPositionMs();
    this.lastSaveAt = Date.now();
    void progressSync.save(book.id, {
      positionMs,
      durationMs: book.durationMs,
      speed: useAudiobookSession.getState().speed,
      finished: options.finished
    }, { keepalive: options.keepalive }).then((ok) => {
      if (ok) void queryClient.invalidateQueries({ queryKey: queryKeys.audiobooks.continue });
    });
  }

  private onPlayerChange(
    s: ReturnType<typeof usePlayerStore.getState>,
    prev: ReturnType<typeof usePlayerStore.getState>
  ): void {
    const book = activeBook(s.currentTrack);
    if (!book) {
      // Left the book for something else: keep where it was
      const left = activeBook(prev.currentTrack);
      if (left && prev.currentTrack?.audiobook) {
        void progressSync.save(left.id, {
          positionMs: globalPosition(left.tracks, prev.currentTrack.audiobook.index, prev.position),
          durationMs: left.durationMs,
          speed: useAudiobookSession.getState().speed
        });
      }
      this.lastTrackUid = null;
      this.stalePosition = null;
      return;
    }
    const track = s.currentTrack!;
    const uid = `${track.audiobook!.bookId}:${track.audiobook!.index}`;
    if (uid !== this.lastTrackUid) {
      // New file: the store still has the old position until the player sets it
      // (saved on the first real position of the new file)
      if (this.lastTrackUid !== null) this.lastSaveAt = 0;
      this.lastTrackUid = uid;
      this.stalePosition = s.position;
      return;
    }
    if (this.stalePosition !== null) {
      if (s.position === this.stalePosition) return;
      this.stalePosition = null;
    }

    const positionMs = globalPosition(book.tracks, track.audiobook!.index, s.position);
    // The start of a file also accepts the session's place (restored queue)
    const session = useAudiobookSession.getState();
    const chapterIndex = chapterIndexAt(book.chapters, positionMs);
    if (positionMs !== session.positionMs || chapterIndex !== session.chapterIndex) {
      useAudiobookSession.setState({ positionMs, chapterIndex });
    }
    if (chapterIndex !== session.chapterIndex) {
      audioPlayer.refreshMediaSession();
      if (s.state === 'playing') this.saveNow();
    }

    // The book ended: the queue stopped right after its end
    if (s.state === 'stopped' && prev.state !== 'stopped') {
      if (isBookFinished(session.positionMs, book.durationMs)) this.saveNow({ finished: true });
      return;
    }
    if (s.state === 'paused' && prev.state !== 'paused') {
      this.saveNow();
      return;
    }
    if (s.state === 'playing' && Date.now() - this.lastSaveAt >= SAVE_INTERVAL_MS) this.saveNow();

    if (s.sleepAtEndOfChapter && s.state === 'playing') this.checkChapterSleep(book, s, positionMs, chapterIndex);
  }

  private checkChapterSleep(
    book: SessionBook,
    s: ReturnType<typeof usePlayerStore.getState>,
    positionMs: number,
    chapterIndex: number
  ): void {
    const end = chapterEnd(book.chapters, chapterIndex, book.durationMs);
    const track = s.currentTrack!.audiobook!;
    const fileEnd = s.duration > 0 ? track.startMs + s.duration * 1000 : Number.POSITIVE_INFINITY;
    if (Math.abs(fileEnd - end) <= CHAPTER_AT_FILE_END_MS) {
      // The player stops at the file end exactly (and does not start the next one)
      if (!s.sleepAtEndOfTrack) usePlayerStore.setState({ sleepAtEndOfTrack: true });
      return;
    }
    if (positionMs >= end - CHAPTER_END_LEAD_MS) {
      usePlayerStore.getState().setSleepTimer(null, false);
      audioPlayer.pause();
      useUiStore.getState().addToast(t('Sleep timer: playback paused'), 'info');
    }
  }
}

export const audiobookPlayback = new AudiobookPlayback();
