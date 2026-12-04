// Music details that do not need the audio file itself (mirrors
// Controllers/Api/V1/AudioController.cs and Models/Api/AudioDtos.cs of
// TelegramFileManager): cue sheets (`files.cue`) and the audio attributes
// Telegram keeps for every audio document (`files.audioInfo`).
import type { HttpClient } from '../http';
import type { ApiFileDto } from '../types/files';
import type { ChannelId } from '../types/channels';

/** One track of a cue sheet: a slice of an audio file. */
export interface ApiCueTrackDto {
  number: number;
  title?: string | null;
  /** The track performer, or the album one. */
  performer?: string | null;
  /** Seconds into the file where the track starts. */
  start: number;
  /** Seconds where it ends; null for the last track of a file (plays to the end). */
  end: number | null;
  /** The file name as written in the cue sheet. */
  fileName: string;
  /** The audio file holding the track, with its URLs; null when it was not found. */
  file: ApiFileDto | null;
}

/** A cue sheet read and matched with the audio files next to it. */
export interface ApiCueSheetDto {
  /** Entry id of the sheet, or its relative path for local files. */
  id: string;
  name: string;
  /** Album title. */
  title?: string | null;
  /** Album performer. */
  performer?: string | null;
  date?: string | null;
  genre?: string | null;
  tracks: ApiCueTrackDto[];
  /** `FILE` names with no matching audio file in the folder. */
  missingFiles: string[];
}

/** The audio details Telegram keeps for a document, read without downloading it. */
export interface ApiAudioInfoDto {
  fileId: string;
  /** The message that holds the file (first part of a split file). */
  messageId?: number | null;
  /** Seconds. */
  duration?: number | null;
  title?: string | null;
  performer?: string | null;
  hasCover: boolean;
  /** Thumbnail of the message (the album cover for music); needs the API key. */
  coverUrl?: string | null;
}

/** Most ids one audio-info request may carry. */
export const AUDIO_INFO_MAX_IDS = 500;

const enc = encodeURIComponent;

export function createAudioApi(http: HttpClient) {
  return {
    /** GET /api/v1/channels/{channelId}/files/{fileId}/cue (400 when not a cue or too big). */
    channelCue: (channelId: ChannelId, fileId: string, collectionId?: string, signal?: AbortSignal) =>
      http.get<ApiCueSheetDto>(`/api/v1/channels/${enc(channelId)}/files/${enc(fileId)}/cue`, { query: { collectionId }, signal }),
    /** GET /api/v1/local/cue?path= (path relative to the local root). */
    localCue: (path: string, signal?: AbortSignal) =>
      http.get<ApiCueSheetDto>('/api/v1/local/cue', { query: { path }, signal }),
    /** POST /api/v1/channels/{channelId}/files/audio-info (at most {@link AUDIO_INFO_MAX_IDS} ids). */
    audioInfo: (channelId: ChannelId, body: { fileIds: string[]; collectionId?: string }, signal?: AbortSignal) =>
      http.post<ApiAudioInfoDto[]>(`/api/v1/channels/${enc(channelId)}/files/audio-info`, body, { signal })
  };
}
