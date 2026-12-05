import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/database';
import { ApiError, type ApiAudiobookProgressDto, type AudiobooksApi } from '@/services/api/v1';
import { createProgressSync, pickProgress, shouldSendQueued, useLocalProgressStore, type LocalProgress } from './progressSync';

const serverProgress = (positionMs: number, lastPlayedAt: string, extra: Partial<ApiAudiobookProgressDto> = {}): ApiAudiobookProgressDto => ({
  positionMs,
  durationMs: 100_000,
  progress: positionMs / 100_000,
  finished: false,
  startedAt: '2026-01-01T00:00:00Z',
  lastPlayedAt,
  ...extra
});

const local = (positionMs: number, updatedAt: number, extra: Partial<LocalProgress> = {}): LocalProgress => ({
  bookId: 'b1', positionMs, durationMs: 100_000, updatedAt, dirty: 1, ...extra
});

describe('pickProgress', () => {
  const at = Date.parse('2026-06-01T10:00:00Z');

  it('takes the newest of the device and the server', () => {
    expect(pickProgress(serverProgress(10, '2026-06-01T10:00:00Z'), local(20, at + 1))?.positionMs).toBe(20);
    expect(pickProgress(serverProgress(10, '2026-06-01T10:00:00Z'), local(20, at - 1))?.positionMs).toBe(10);
    // Ties go to the server
    expect(pickProgress(serverProgress(10, '2026-06-01T10:00:00Z'), local(20, at))?.positionMs).toBe(10);
  });

  it('works with only one side, or none', () => {
    expect(pickProgress(null, local(20, 1))?.positionMs).toBe(20);
    expect(pickProgress(serverProgress(5, '2026-06-01T10:00:00Z'), null)?.positionMs).toBe(5);
    expect(pickProgress(null, undefined)).toBeNull();
  });

  it('applies the finished rule to device copies without the flag', () => {
    expect(pickProgress(null, local(80_000, 1))?.finished).toBe(true);
    expect(pickProgress(null, local(10_000, 1))?.finished).toBe(false);
  });
});

describe('shouldSendQueued', () => {
  it('drops a queued change older than what the server has', () => {
    const t = Date.parse('2026-06-01T10:00:00Z');
    expect(shouldSendQueued(local(1, t + 1000), serverProgress(0, '2026-06-01T10:00:00Z'))).toBe(true);
    expect(shouldSendQueued(local(1, t - 1000), serverProgress(0, '2026-06-01T10:00:00Z'))).toBe(false);
    expect(shouldSendQueued(local(1, t), null)).toBe(true);
  });
});

describe('progress queue', () => {
  let online = true;
  const api = {
    setProgress: vi.fn(async () => serverProgress(0, '2026-01-01T00:00:00Z')),
    getProgress: vi.fn(async () => null as ApiAudiobookProgressDto | null)
  };
  let clock = 1_000;
  const sync = createProgressSync({ getApi: async () => api as unknown as AudiobooksApi, now: () => clock });

  beforeEach(async () => {
    online = true;
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
    api.setProgress.mockReset().mockResolvedValue(serverProgress(0, '2026-01-01T00:00:00Z'));
    api.getProgress.mockReset().mockResolvedValue(null);
    clock = 1_000;
    await db.audiobookProgress.clear();
    useLocalProgressStore.setState({ byBook: {} });
  });

  afterEach(() => vi.restoreAllMocks());

  it('sends the progress and keeps a clean copy on the device', async () => {
    expect(await sync.save('b1', { positionMs: 1234.6, durationMs: 100_000, speed: 1.5 })).toBe(true);
    expect(api.setProgress).toHaveBeenCalledWith('b1', { positionMs: 1235, durationMs: 100_000, finished: undefined, speed: 1.5 }, { keepalive: false });
    expect(await db.audiobookProgress.get('b1')).toMatchObject({ positionMs: 1235, dirty: 0 });
    expect(useLocalProgressStore.getState().byBook.b1.positionMs).toBe(1235);
  });

  it('queues the progress offline and flushes it when back', async () => {
    online = false;
    expect(await sync.save('b1', { positionMs: 5_000, durationMs: 100_000 })).toBe(false);
    expect(api.setProgress).not.toHaveBeenCalled();
    expect(await sync.pendingCount()).toBe(1);

    online = true;
    await sync.flush();
    expect(api.getProgress).toHaveBeenCalledWith('b1');
    expect(api.setProgress).toHaveBeenCalledTimes(1);
    expect(await sync.pendingCount()).toBe(0);
  });

  it('keeps only the latest change per book', async () => {
    online = false;
    await sync.save('b1', { positionMs: 1_000, durationMs: 100_000 });
    clock = 2_000;
    await sync.save('b1', { positionMs: 2_000, durationMs: 100_000 });
    expect(await sync.pendingCount()).toBe(1);
    online = true;
    await sync.flush();
    expect(api.setProgress).toHaveBeenCalledTimes(1);
    expect((api.setProgress.mock.calls[0] as unknown[])[1]).toMatchObject({ positionMs: 2_000 });
  });

  it('keeps the change queued when the server fails', async () => {
    api.setProgress.mockRejectedValue(new ApiError('network_error', 'down', 0));
    expect(await sync.save('b1', { positionMs: 1_000, durationMs: 100_000 })).toBe(false);
    expect(await sync.pendingCount()).toBe(1);
  });

  it('drops a queued change when the server has a newer one', async () => {
    online = false;
    await sync.save('b1', { positionMs: 1_000, durationMs: 100_000 });
    online = true;
    api.getProgress.mockResolvedValue(serverProgress(50_000, new Date(clock + 60_000).toISOString()));
    await sync.flush();
    expect(api.setProgress).not.toHaveBeenCalled();
    expect(await sync.pendingCount()).toBe(0);
  });

  it('forgets queued changes of books the server no longer has', async () => {
    online = false;
    await sync.save('gone', { positionMs: 1_000, durationMs: 100_000 });
    online = true;
    api.getProgress.mockRejectedValue(new ApiError('not_found', 'Audiobook not found', 404));
    await sync.flush();
    expect(await db.audiobookProgress.get('gone')).toBeUndefined();
  });

  it('adopts the server copy unless a change is waiting', async () => {
    await sync.adoptServer('b1', serverProgress(7_000, '2026-06-01T10:00:00Z'));
    expect(await db.audiobookProgress.get('b1')).toMatchObject({ positionMs: 7_000, dirty: 0 });

    online = false;
    await sync.save('b1', { positionMs: 9_000, durationMs: 100_000 });
    await sync.adoptServer('b1', serverProgress(1_000, '2026-06-01T10:00:00Z'));
    expect(await db.audiobookProgress.get('b1')).toMatchObject({ positionMs: 9_000, dirty: 1 });
  });
});
