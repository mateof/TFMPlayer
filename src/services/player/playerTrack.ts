import { buildLocalStreamUrlSync, buildStreamUrlSync } from '@/services/api/client';
import type { ApiPlayerTrackDto } from '@/services/api/v1';
import { serverCapabilities } from '@/services/server/capabilities';
import { useSettingsStore } from '@/stores/settingsStore';
import type { Track } from '@/types/models';
import { messageContentUrl, parseMessageTrackId } from '@/utils/messageTracks';

// The server normalises local paths: forward slashes, no leading slash
const normalizeLocalPath = (path: string) => path.replace(/\\/g, '/').trim().replace(/^\/+/, '');

/**
 * Same key the server computes: `channel:{channelId}:{fileId}` or `local:{path}`.
 * Cue sheet tracks share their file with the other tracks of the sheet, so
 * they get a key of their own: `cue:{channelId}:{cueId}:{number}` (the
 * channel is `local` for local files). The server never computes those.
 */
export function trackKey(track: Pick<Track, 'isLocalFile' | 'filePath' | 'channelId' | 'fileId' | 'clip'>): string {
  if (track.clip) {
    const channel = track.isLocalFile ? 'local' : String(track.channelId).trim();
    const cue = track.isLocalFile ? normalizeLocalPath(track.clip.cueId) : String(track.clip.cueId).trim();
    return `cue:${channel}:${cue}:${track.clip.number}`;
  }
  if (track.isLocalFile) {
    return `local:${normalizeLocalPath(track.filePath ?? '')}`;
  }
  return `channel:${String(track.channelId).trim()}:${String(track.fileId).trim()}`;
}

/**
 * Identity of a queue entry: the file id, or the cue key for a cue sheet
 * track (several tracks of one sheet share the file id). Use it wherever
 * "is this the same track" matters; use `fileId` for the file (cache,
 * downloads, covers, tags).
 */
export function trackUid(track: Pick<Track, 'isLocalFile' | 'filePath' | 'channelId' | 'fileId' | 'clip'>): string {
  return track.clip ? trackKey(track) : track.fileId;
}

/**
 * The server's shared player data (favourites, history, resume) stores a file
 * per track, without the slice a cue sheet track plays: those tracks stay on
 * this device.
 */
export function canSyncTrack(track: Pick<Track, 'clip'>): boolean {
  return !track.clip;
}

export function toApiTrack(track: Track): ApiPlayerTrackDto {
  return {
    key: trackKey(track),
    channelId: track.isLocalFile ? null : track.channelId,
    fileId: track.isLocalFile ? null : track.fileId,
    isLocalFile: track.isLocalFile,
    filePath: track.isLocalFile ? track.filePath : track.filePath || null,
    fileName: track.fileName,
    channelName: track.channelName || null,
    title: track.title ?? null,
    artist: track.artist ?? null,
    album: track.album ?? null,
    duration: track.duration ?? null,
    fileSize: track.fileSize || null
  };
}

/** A track the server remembers, ready for the queue. */
export function fromApiTrack(dto: ApiPlayerTrackDto): Track {
  const isLocal = !!dto.isLocalFile;
  const path = dto.filePath ?? '';
  const fileId = isLocal ? path : dto.fileId ?? '';
  // Local tracks are addressed by their path, like localFileToTrack does
  const channelId = isLocal ? 'local' : dto.channelId ?? '';
  const message = isLocal ? null : parseMessageTrackId(fileId);
  const ext = dto.fileName.includes('.') ? dto.fileName.slice(dto.fileName.lastIndexOf('.')) : '';
  return {
    fileId,
    channelId,
    channelName: dto.channelName ?? (isLocal ? 'Local Files' : ''),
    fileName: dto.fileName,
    filePath: path,
    fileType: ext,
    fileSize: dto.fileSize ?? 0,
    order: 0,
    dateAdded: '',
    isLocalFile: isLocal,
    streamUrl: isLocal
      ? buildLocalStreamUrlSync(path)
      : message
        ? messageContentUrl(message.channelId, message.messageId)
        : buildStreamUrlSync(channelId, fileId, dto.fileName),
    messageId: message?.messageId,
    duration: dto.duration ?? undefined,
    title: dto.title ?? dto.fileName.replace(/\.[^/.]+$/, ''),
    artist: dto.artist ?? undefined,
    album: dto.album ?? undefined
  };
}

/** Keys of cue sheet tracks (see trackKey), which only live on the device. */
export function isCueKey(key: string): boolean {
  return key.startsWith('cue:');
}

/** Favourites, history and resume points go to the server (feature + setting). */
export async function playerSyncEnabled(): Promise<boolean> {
  if (!useSettingsStore.getState().syncPlayerData) return false;
  return serverCapabilities.has('player.sync');
}
