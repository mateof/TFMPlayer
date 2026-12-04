import { create } from 'zustand';
import { AUDIO_INFO_MAX_IDS, getV1Api, peekV1Api, type ApiAudioInfoDto } from '@/services/api/v1';
import { apiClient } from '@/services/api/client';
import { toPathAndQuery } from '@/services/api/v1/http';
import { serverCapabilities } from '@/services/server/capabilities';
import type { Track } from '@/types/models';
import { log } from '@/utils/logger';

/**
 * The audio details Telegram keeps for every audio document (title,
 * performer, duration, cover), read by the server without downloading the
 * file (`files.audioInfo`). Listings ask for them in the background; rows
 * and the tracks queued from them use them until the embedded tags are read.
 * Kept in memory for the session, per channel and file; failures are ignored
 * (the rows simply keep their file names).
 */
export interface AudioDetails {
  title?: string;
  performer?: string;
  /** Seconds. */
  duration?: number;
  messageId?: number;
  /** Absolute cover URL (without the API key). */
  coverUrl?: string;
}

interface AudioInfoState {
  /** `{channelId}:{fileId}` → details (null: Telegram has none). */
  infos: Record<string, AudioDetails | null>;
}

export const useAudioInfoStore = create<AudioInfoState>(() => ({ infos: {} }));

const MAX_REMEMBERED = 20_000;
// Asked for and not answered yet (ids are not asked twice at once)
const inflight = new Set<string>();

const keyOf = (channelId: string, fileId: string) => `${channelId}:${fileId}`;

function toDetails(dto: ApiAudioInfoDto): AudioDetails | null {
  const details: AudioDetails = {};
  if (dto.title?.trim()) details.title = dto.title.trim();
  if (dto.performer?.trim()) details.performer = dto.performer.trim();
  if (dto.duration && dto.duration > 0) details.duration = dto.duration;
  if (dto.messageId) details.messageId = dto.messageId;
  // The server builds absolute URLs from the host it was reached at: rebase
  if (dto.hasCover && dto.coverUrl) details.coverUrl = `${apiClient.getBaseUrl()}${toPathAndQuery(dto.coverUrl)}`;
  return details.title || details.performer || details.duration || details.coverUrl ? details : null;
}

/** Details already known for a file (undefined: not asked yet). */
export function audioDetailsFor(channelId: string, fileId: string): AudioDetails | null | undefined {
  return useAudioInfoStore.getState().infos[keyOf(channelId, fileId)];
}

/** Reactive version of {@link audioDetailsFor}. */
export function useAudioDetails(channelId: string | undefined, fileId: string): AudioDetails | null | undefined {
  return useAudioInfoStore((s) => (channelId ? s.infos[keyOf(channelId, fileId)] : undefined));
}

/**
 * Fetches the details of these files of a channel (only the ones not known
 * yet), in batches of {@link AUDIO_INFO_MAX_IDS}. Does nothing on servers
 * without `files.audioInfo`. Never throws.
 */
export async function loadAudioInfo(channelId: string, fileIds: string[], collectionId?: string): Promise<void> {
  try {
    const known = useAudioInfoStore.getState().infos;
    const wanted = [...new Set(fileIds)].filter((id) => {
      const key = keyOf(channelId, id);
      return id && !(key in known) && !inflight.has(key);
    });
    if (wanted.length === 0) return;
    if (!(await serverCapabilities.has('files.audioInfo'))) return;

    wanted.forEach((id) => inflight.add(keyOf(channelId, id)));
    const api = (await getV1Api()).audio;
    for (let i = 0; i < wanted.length; i += AUDIO_INFO_MAX_IDS) {
      const batch = wanted.slice(i, i + AUDIO_INFO_MAX_IDS);
      try {
        const answer = await api.audioInfo(channelId, { fileIds: batch, collectionId });
        const found = new Map((answer ?? []).map((dto) => [dto.fileId, dto]));
        const update: Record<string, AudioDetails | null> = {};
        for (const id of batch) {
          const dto = found.get(id);
          update[keyOf(channelId, id)] = dto ? toDetails(dto) : null;
        }
        useAudioInfoStore.setState((s) => {
          const infos = Object.keys(s.infos).length > MAX_REMEMBERED ? {} : s.infos;
          return { infos: { ...infos, ...update } };
        });
      } catch (error) {
        // Not remembered: a later listing asks again
        log.debug('Audio details unavailable:', error);
      } finally {
        batch.forEach((id) => inflight.delete(keyOf(channelId, id)));
      }
    }
  } catch (error) {
    log.debug('Audio details unavailable:', error);
  }
}

/**
 * The cover of these details as an `<img>` source (the API key goes in the
 * query, since images cannot send headers); undefined without a cover.
 */
export function audioCoverSrc(details: AudioDetails | null | undefined): string | undefined {
  const client = peekV1Api();
  return details?.coverUrl && client ? client.http.authUrl(details.coverUrl) : undefined;
}

/** "Performer – Title", or the title alone; undefined without a title. */
export function audioDetailsLabel(details: AudioDetails | null | undefined): string | undefined {
  if (!details?.title) return undefined;
  return details.performer ? `${details.performer} – ${details.title}` : details.title;
}

/**
 * A channel track with the known Telegram details as its starting metadata
 * (the player shows them before the file is read; the embedded tags may
 * still refine them). Tracks of local files and cue sheet tracks (whose
 * title comes from the sheet) are returned as they are.
 */
export function withAudioDetails(track: Track): Track {
  if (track.isLocalFile || track.clip) return track;
  const details = audioDetailsFor(track.channelId, track.fileId);
  if (!details) return track;
  return {
    ...track,
    title: details.title ?? track.title,
    artist: details.performer ?? track.artist,
    duration: track.duration ?? details.duration,
    messageId: track.messageId || details.messageId,
    coverUrl: track.coverUrl ?? details.coverUrl
  };
}

/** Test helper. */
export function __resetAudioInfo(): void {
  inflight.clear();
  useAudioInfoStore.setState({ infos: {} });
}
