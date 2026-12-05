import { create } from 'zustand';
import { db, type AudiobookProgressEntity } from '@/db/database';
import { getV1Api, type ApiAudiobookProgressDto, type AudiobooksApi } from '@/services/api/v1';
import { log } from '@/utils/logger';
import { isBookFinished } from './timeline';

export type LocalProgress = AudiobookProgressEntity;

export interface ProgressUpdate {
  positionMs: number;
  durationMs: number;
  speed?: number;
  /** Omitted: the server decides (last 30 s). */
  finished?: boolean;
}

/** What a screen shows: position, length, speed and finished flag. */
export interface ProgressView {
  positionMs: number;
  durationMs: number;
  speed?: number;
  finished: boolean;
  /** Epoch ms of the last change. */
  updatedAt: number;
}

/**
 * The newest of what this device and the server know (ties go to the
 * server). Null when neither has anything.
 */
export function pickProgress(
  server: ApiAudiobookProgressDto | null | undefined,
  local: LocalProgress | null | undefined
): ProgressView | null {
  const serverAt = server ? Date.parse(server.lastPlayedAt) || 0 : -1;
  if (local && (!server || local.updatedAt > serverAt)) {
    return {
      positionMs: local.positionMs,
      durationMs: local.durationMs,
      speed: local.speed,
      finished: local.finished ?? isBookFinished(local.positionMs, local.durationMs),
      updatedAt: local.updatedAt
    };
  }
  if (!server) return null;
  return {
    positionMs: server.positionMs,
    durationMs: server.durationMs,
    speed: server.speed ?? undefined,
    finished: server.finished,
    updatedAt: serverAt
  };
}

/**
 * A change queued offline goes to the server unless the server heard of a
 * newer one meanwhile (another device kept listening): then it is dropped.
 */
export function shouldSendQueued(record: LocalProgress, server: ApiAudiobookProgressDto | null | undefined): boolean {
  if (!server) return true;
  const serverAt = Date.parse(server.lastPlayedAt) || 0;
  return record.updatedAt > serverAt;
}

/** Last known progress per book, for the screens (updated as it is saved). */
export const useLocalProgressStore = create<{ byBook: Record<string, LocalProgress> }>(() => ({ byBook: {} }));

function remember(record: LocalProgress): void {
  useLocalProgressStore.setState((s) => ({ byBook: { ...s.byBook, [record.bookId]: record } }));
}

function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

export interface ProgressSyncDeps {
  getApi: () => Promise<AudiobooksApi>;
  now?: () => number;
}

/**
 * Audiobook progress, offline first: every change is written to IndexedDB
 * (`audiobookProgress`, flagged dirty) and sent to the server; when that
 * fails it stays queued and goes out on the next flush (back online, app
 * start, next save). Only the latest change per book matters.
 */
export function createProgressSync(deps: ProgressSyncDeps) {
  const now = deps.now ?? (() => Date.now());
  let flushing: Promise<void> | null = null;

  async function markClean(bookId: string, updatedAt: number): Promise<void> {
    // Only if nothing newer was written while the request was out
    await db.audiobookProgress
      .where('bookId').equals(bookId)
      .and((r) => r.updatedAt === updatedAt && r.dirty === 1)
      .modify({ dirty: 0 });
  }

  async function send(record: LocalProgress, keepalive = false): Promise<boolean> {
    if (!isOnline()) return false;
    try {
      const api = await deps.getApi();
      await api.setProgress(record.bookId, {
        positionMs: Math.round(record.positionMs),
        durationMs: record.durationMs > 0 ? Math.round(record.durationMs) : undefined,
        finished: record.finished,
        speed: record.speed
      }, { keepalive });
      return true;
    } catch (error) {
      log.warn('Audiobook progress queued (server unreachable):', error);
      return false;
    }
  }

  return {
    async get(bookId: string): Promise<LocalProgress | undefined> {
      const record = await db.audiobookProgress.get(bookId);
      if (record) remember(record);
      return record;
    },

    /**
     * Saves the position on the device and sends it. `keepalive` is for the
     * page going away: the request is started right away and may finish
     * after the page is gone (the queued copy covers it if it does not).
     */
    save(bookId: string, update: ProgressUpdate, options: { keepalive?: boolean } = {}): Promise<boolean> {
      const record: LocalProgress = {
        bookId,
        positionMs: Math.max(0, Math.round(update.positionMs)),
        durationMs: Math.max(0, Math.round(update.durationMs)),
        speed: update.speed,
        finished: update.finished,
        updatedAt: now(),
        dirty: 1
      };
      remember(record);
      const stored = db.audiobookProgress.put(record).catch((e) => log.warn('Could not store audiobook progress:', e));
      // Started before the write completes: on pagehide there is no time to wait
      const sent = send(record, options.keepalive);
      return Promise.all([stored, sent]).then(async ([, ok]) => {
        // After the write, so the clean flag cannot be overwritten by it
        if (ok) await markClean(bookId, record.updatedAt).catch(() => {});
        return ok;
      });
    },

    /** Records a server answer as the device's copy (nothing to send). */
    async adoptServer(bookId: string, server: ApiAudiobookProgressDto | null): Promise<void> {
      const current = await db.audiobookProgress.get(bookId);
      if (current?.dirty) return;
      if (!server) {
        if (current) await db.audiobookProgress.delete(bookId);
        useLocalProgressStore.setState((s) => {
          const byBook = { ...s.byBook };
          delete byBook[bookId];
          return { byBook };
        });
        return;
      }
      const record: LocalProgress = {
        bookId,
        positionMs: server.positionMs,
        durationMs: server.durationMs,
        speed: server.speed ?? undefined,
        finished: server.finished,
        updatedAt: Date.parse(server.lastPlayedAt) || now(),
        dirty: 0
      };
      await db.audiobookProgress.put(record);
      remember(record);
    },

    /** Forgets the device's copy (progress reset, marked (not) finished on the server). */
    async forget(bookId: string): Promise<void> {
      await db.audiobookProgress.delete(bookId);
      useLocalProgressStore.setState((s) => {
        const byBook = { ...s.byBook };
        delete byBook[bookId];
        return { byBook };
      });
    },

    /** Sends every queued change (each one checked against the server first). */
    flush(): Promise<void> {
      if (flushing) return flushing;
      flushing = (async () => {
        if (!isOnline()) return;
        const pending = await db.audiobookProgress.where('dirty').equals(1).toArray();
        if (pending.length === 0) return;
        const api = await deps.getApi();
        for (const record of pending) {
          try {
            const server = await api.getProgress(record.bookId);
            if (shouldSendQueued(record, server)) {
              if (await send(record)) await markClean(record.bookId, record.updatedAt);
            } else {
              log.debug('Dropped queued audiobook progress older than the server', record.bookId);
              await markClean(record.bookId, record.updatedAt);
            }
          } catch (error) {
            // 404: the book is gone. Anything else: try again later
            if ((error as { status?: number }).status === 404) await db.audiobookProgress.delete(record.bookId);
            else log.warn('Could not flush audiobook progress:', error);
          }
        }
      })().finally(() => {
        flushing = null;
      });
      return flushing;
    },

    /** Number of changes waiting for the server (tests, diagnostics). */
    pendingCount(): Promise<number> {
      return db.audiobookProgress.where('dirty').equals(1).count();
    }
  };
}

export type ProgressSync = ReturnType<typeof createProgressSync>;

export const progressSync = createProgressSync({
  getApi: async () => (await getV1Api()).audiobooks
});

let started = false;

/** Flushes the queue now and every time the device comes back online. */
export function startProgressSync(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('online', () => void progressSync.flush().catch(() => {}));
  void progressSync.flush().catch(() => {});
}
