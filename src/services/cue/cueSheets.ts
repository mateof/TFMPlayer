import { apiClient } from '@/services/api/client';
import { getV1Api, toPathAndQuery, type ApiCueSheetDto, type ApiCueTrackDto } from '@/services/api/v1';
import { apiFileToChannelFile, toLocalV1Path } from '@/services/files/fileManager';
import { fileToTrack } from '@/utils/channelTracks';
import { localFileToTrack } from '@/utils/collectTracks';
import type { ChannelFile, Track } from '@/types/models';
import { t } from '@/i18n';

/**
 * Cue sheets (`files.cue`): an album kept as one audio file plus a `.cue`
 * that says where each track starts. The server reads the sheet and matches
 * its `FILE` lines with the audio files next to it; here every track becomes
 * a queue Track that plays a slice (`clip`) of that file.
 */

/** Where a cue sheet lives: a channel index (or one of its shared collections) or the local disk. */
export type CueSource =
  | { kind: 'channel'; channelId: string; channelName: string; collectionId?: string }
  | { kind: 'local' };

/** How many cue files of a folder the music view looks for. */
const CUE_LIST_LIMIT = 200;

export function isCueFile(file: Pick<ChannelFile, 'name' | 'category'>): boolean {
  return file.category !== 'Folder' && /\.cue$/i.test(file.name ?? '');
}

/** Reads the sheet through the server (400 when it is not a cue or too big). */
export async function loadCueSheet(source: CueSource, file: Pick<ChannelFile, 'id'>, signal?: AbortSignal): Promise<ApiCueSheetDto> {
  const api = (await getV1Api()).audio;
  return source.kind === 'local'
    ? api.localCue(toLocalV1Path(file.id), signal)
    : api.channelCue(source.channelId, file.id, source.collectionId, signal);
}

/**
 * The cue files of a folder, for the music view (whose listing only has
 * audio and folders). `location` is the folder id (channels) or path (local).
 */
export async function listCueFiles(source: CueSource, location: string, signal?: AbortSignal): Promise<ChannelFile[]> {
  const api = await getV1Api();
  const query = { search: '.cue', filesOnly: true, pageSize: CUE_LIST_LIMIT };
  if (source.kind === 'local') {
    const { contents } = await api.local.list({ ...query, path: toLocalV1Path(location) || undefined }, signal);
    return (contents?.items ?? []).map((dto) => apiFileToChannelFile(dto, 'local')).filter(isCueFile);
  }
  const { contents } = await api.files.list(
    source.channelId,
    { ...query, folderId: location || undefined, path: location ? undefined : '/', collectionId: source.collectionId },
    signal
  );
  return (contents?.items ?? []).map((dto) => apiFileToChannelFile(dto, 'channel')).filter(isCueFile);
}

export function cueTrackTitle(track: Pick<ApiCueTrackDto, 'title' | 'number'>): string {
  return track.title?.trim() || t('Track {number}', { number: track.number });
}

/** Seconds the track lasts, when its end is known. */
export function cueTrackDuration(track: Pick<ApiCueTrackDto, 'start' | 'end'>): number | undefined {
  return track.end != null ? Math.max(0, track.end - track.start) : undefined;
}

/** Album name of a sheet: its TITLE, else the cue file name. */
export function cueAlbumTitle(sheet: Pick<ApiCueSheetDto, 'title' | 'name'>): string {
  return sheet.title?.trim() || sheet.name.replace(/\.cue$/i, '');
}

/**
 * Queue tracks of a sheet, one per cue track and in the same order; null
 * where the audio file was not found. Each one carries the whole file
 * (so the cache and downloads are shared) and the slice it plays.
 */
export function cueToTracks(sheet: ApiCueSheetDto, source: CueSource): (Track | null)[] {
  const album = cueAlbumTitle(sheet);
  return sheet.tracks.map((cue) => {
    if (!cue.file) return null;
    let base: Track;
    if (source.kind === 'local') {
      base = localFileToTrack(apiFileToChannelFile(cue.file, 'local'));
    } else {
      base = fileToTrack(apiFileToChannelFile(cue.file, 'channel'), source.channelId, source.channelName);
      if (source.collectionId) {
        // The mobile stream endpoint only reads channel indexes: shared
        // collections play from the v1 URL the server handed out (rebased
        // onto the address this device uses; the key is added when playing)
        const url = cue.file.playbackUrl ?? cue.file.contentUrl ?? cue.file.streamUrl;
        if (url) base.streamUrl = `${apiClient.getBaseUrl()}${toPathAndQuery(url)}`;
      }
    }
    return {
      ...base,
      title: cueTrackTitle(cue),
      artist: cue.performer?.trim() || sheet.performer?.trim() || undefined,
      album,
      duration: cueTrackDuration(cue),
      clip: { start: Math.max(0, cue.start), end: cue.end, cueId: sheet.id, number: cue.number }
    };
  });
}

/** The playable tracks of a sheet (those whose file was found). */
export function playableCueTracks(sheet: ApiCueSheetDto, source: CueSource): Track[] {
  return cueToTracks(sheet, source).filter((track): track is Track => track !== null);
}
