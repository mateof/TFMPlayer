import { apiClient, buildLocalStreamUrlSync } from '@/services/api/client';
import { getV1Api, type ApiFileDto } from '@/services/api/v1';
import { serverCapabilities } from '@/services/server/capabilities';
import { cacheService } from '@/services/cache/CacheService';
import { getApiCache, setApiCache } from '@/db/database';
import { toLocalV1Path } from '@/services/files/fileManager';
import { loadMusicMetadata } from '@/utils/musicMetadata';
import { pictureToDataUrl } from '@/utils/audioTags';
import { shrinkImage } from '@/utils/shrinkImage';
import { openRemoteFile } from '@/utils/remoteFile';
import type { IPicture } from 'music-metadata';
import { fetchCover } from './fetchCover';

/*
 * Covers of the audio files in the server's local folder. Telegram keeps
 * nothing about them, so they come from the file itself or, failing that,
 * from the image next to it (cover.jpg, folder.jpg...).
 */

const HEAD_BYTES = 64 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const COVER_NAME = /^(cover|folder|front|album|albumart.*|portada|car[aá]tula)\.[a-z]+$/i;

/** The picture inside a local file, reading only the parts that hold it. */
export async function embeddedCover(filePath: string): Promise<string | null> {
  const apiKey = await apiClient.getApiKey();
  const file = await openRemoteFile(buildLocalStreamUrlSync(filePath), {
    headers: apiKey ? { 'X-API-Key': apiKey } : {},
    headBytes: HEAD_BYTES
  });
  if (!file) return null;
  let picture: IPicture | undefined;
  try {
    await (await loadMusicMetadata()).parseBlob(file, {
      skipPostHeaders: true,
      observer: ({ tag }) => {
        if (tag.type === 'common' && tag.id === 'picture') picture ??= tag.value as unknown as IPicture;
      }
    });
  } catch (error) {
    // The picture may have been read before the parser gave up
    if (!picture) console.warn('No cover read from', filePath, error);
  }
  return pictureToDataUrl(picture) ?? null;
}

/** The image that stands for a folder: a usual cover name, else the only one there. */
export function pickFolderImage(files: Pick<ApiFileDto, 'id' | 'name' | 'size'>[], isRoot = false): string | null {
  const usable = files.filter((f) => f.size > 0 && f.size <= MAX_IMAGE_BYTES);
  const named = usable.find((f) => COVER_NAME.test(f.name));
  return (named ?? (usable.length === 1 && !isRoot ? usable[0] : undefined))?.id ?? null;
}

// Image path per folder, for the session: every track of an album asks for it
const folderImages = new Map<string, Promise<string | null>>();

function folderImage(folder: string): Promise<string | null> {
  let pending = folderImages.get(folder);
  if (!pending) {
    pending = (async () => {
      if (!(await serverCapabilities.has('files.content'))) return null;
      const v1 = await getV1Api();
      const { contents } = await v1.local.list({ path: folder || undefined, filter: 'photo', filesOnly: true, pageSize: 100 });
      return pickFolderImage(contents?.items ?? [], !folder);
    })();
    // Failures are not remembered
    pending.catch(() => folderImages.delete(folder));
    folderImages.set(folder, pending);
  }
  return pending;
}

/** The cover image in the folder of a local file, as a data: URL. Never throws. */
export async function folderCover(filePath: string | undefined): Promise<string | null> {
  if (!filePath) return null;
  try {
    const path = toLocalV1Path(filePath);
    const image = await folderImage(path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
    if (!image) return null;
    const query = new URLSearchParams({ path: toLocalV1Path(image), disposition: 'inline' });
    return await fetchCover(`local:${image}`, `/api/v1/local/download?${query}`);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Small covers for the lists
// ---------------------------------------------------------------------------

// They are kept, so a big library must not fill the storage
const THUMB_SIZE = 112;
const MAX_ACTIVE = 2;
const cacheKey = (filePath: string) => `localcover:${toLocalV1Path(filePath)}`;

interface Job {
  filePath: string;
  fileId: string;
  waiting: Set<(cover: string | null) => void>;
}

// null: it has none (only for the session, one may be added later)
const thumbs = new Map<string, string | null>();
const jobs = new Map<string, Job>();
const queue: Job[] = [];
let active = 0;

async function loadThumb({ filePath, fileId }: Job): Promise<string | null | undefined> {
  const key = cacheKey(filePath);
  const stored = await getApiCache<string>(key);
  if (stored) return stored;
  const downloaded = await cacheService.getCoverArt(fileId);
  if (!downloaded && !navigator.onLine) return undefined;
  const cover = downloaded || (await embeddedCover(filePath)) || (await folderCover(filePath));
  if (!cover) return null;
  const thumb = await shrinkImage(cover, THUMB_SIZE);
  setApiCache(key, thumb).catch(() => {});
  return thumb;
}

function pump(): void {
  while (active < MAX_ACTIVE && queue.length > 0) {
    // The newest first: they are the rows on screen
    const job = queue.pop()!;
    // Its row is gone
    if (job.waiting.size === 0) {
      jobs.delete(cacheKey(job.filePath));
      continue;
    }
    active++;
    loadThumb(job)
      .catch(() => undefined)
      .then((cover) => {
        const key = cacheKey(job.filePath);
        // undefined: could not be known now, it may be asked again
        if (cover !== undefined) thumbs.set(key, cover);
        jobs.delete(key);
        job.waiting.forEach((done) => done(cover ?? null));
        active--;
        pump();
      });
  }
}

/** The small cover of a local file if it is already known. */
export function knownLocalThumb(filePath: string): string | null | undefined {
  return thumbs.get(cacheKey(filePath));
}

/** Asks for the small cover of a local file; returns a function that gives up. */
export function requestLocalThumb(filePath: string, fileId: string, done: (cover: string | null) => void): () => void {
  const key = cacheKey(filePath);
  let job = jobs.get(key);
  if (!job) {
    job = { filePath, fileId, waiting: new Set() };
    jobs.set(key, job);
    queue.push(job);
  }
  const { waiting } = job;
  waiting.add(done);
  pump();
  return () => waiting.delete(done);
}

/** Test helper. */
export function __resetLocalCovers(): void {
  folderImages.clear();
  thumbs.clear();
  jobs.clear();
  queue.length = 0;
}
