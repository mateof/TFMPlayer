import { toPathAndQuery } from '@/services/api/v1';
import { serverCapabilities } from '@/services/server/capabilities';
import type { Track } from '@/types/models';
import { __resetFetchedCovers, fetchCover, knownCover } from './fetchCover';

/**
 * The thumbnail Telegram keeps for the message of a channel track
 * (`files.thumbnails`), as a data: URL. Audio uploads often carry the album
 * art there even when the file has no embedded picture. Null when there is
 * none, for local files and on servers without the feature. Never throws.
 */
export async function thumbnailCover(track: Pick<Track, 'channelId' | 'messageId' | 'isLocalFile'>): Promise<string | null> {
  if (track.isLocalFile || !track.channelId || !track.messageId) return null;
  const key = `${track.channelId}:${track.messageId}`;
  const known = knownCover(key);
  if (known !== undefined) return known;
  try {
    if (!(await serverCapabilities.has('files.thumbnails'))) return null;
  } catch {
    return null;
  }
  return fetchCover(key, `/api/v1/channels/${encodeURIComponent(track.channelId)}/messages/${track.messageId}/thumbnail`);
}

/**
 * The cover a server handed out with the track (`coverUrl` of
 * `files.audioInfo`), fetched with the API key header like the thumbnails.
 * Null when there is none or it cannot be read. Never throws.
 */
export function urlCover(track: Pick<Track, 'coverUrl'>): Promise<string | null> {
  if (!track.coverUrl) return Promise.resolve(null);
  const path = toPathAndQuery(track.coverUrl);
  // Same image as the message thumbnail: share its entry when it is one
  const match = /\/api\/v1\/channels\/([^/]+)\/messages\/(\d+)\/thumbnail/.exec(path);
  const key = match ? `${decodeURIComponent(match[1])}:${match[2]}` : `url:${path}`;
  return fetchCover(key, path);
}

/** Test helper. */
export function __resetThumbnailCovers(): void {
  __resetFetchedCovers();
}
