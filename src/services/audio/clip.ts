import type { Track } from '@/types/models';

/**
 * Time arithmetic of cue sheet tracks. A clip is the slice [start, end) of the
 * file its media element holds; positions shown to the user (UI, lock screen,
 * resume points, history) are relative to `start`, the element works in file
 * time. A plain track is the clip [0, end of file).
 */
export interface ClipBounds {
  start: number;
  /** null: to the end of the file. */
  end: number | null;
}

export const FULL_FILE: ClipBounds = { start: 0, end: null };

/** How close to its end a clip counts as finished (timeupdate is coarse). */
export const CLIP_END_TOLERANCE = 0.05;

export function clipOf(track: Pick<Track, 'clip'> | null | undefined): ClipBounds {
  const clip = track?.clip;
  if (!clip) return FULL_FILE;
  const start = Number.isFinite(clip.start) && clip.start > 0 ? clip.start : 0;
  const end = clip.end != null && Number.isFinite(clip.end) && clip.end > start ? clip.end : null;
  return { start, end };
}

/** Length of the clip; NaN while the file duration is needed and unknown. */
export function clipDuration(clip: ClipBounds, mediaDuration: number): number {
  if (clip.end !== null) return clip.end - clip.start;
  return Number.isFinite(mediaDuration) && mediaDuration > 0 ? Math.max(0, mediaDuration - clip.start) : NaN;
}

/** Position inside the clip (never negative). */
export function clipPosition(clip: ClipBounds, currentTime: number): number {
  return Number.isFinite(currentTime) ? Math.max(0, currentTime - clip.start) : 0;
}

/** File time of a position inside the clip (clamped to the clip). */
export function fileTime(clip: ClipBounds, position: number, mediaDuration: number): number {
  const length = clipDuration(clip, mediaDuration);
  const inside = Number.isFinite(length) ? Math.min(Math.max(0, position), length) : Math.max(0, position);
  return clip.start + inside;
}

/** The element has played through the end of the clip (only clips with an end). */
export function clipEnded(clip: ClipBounds, currentTime: number): boolean {
  return clip.end !== null && currentTime >= clip.end - CLIP_END_TOLERANCE;
}

/** Same audio file (so one element can play both without reloading). */
export function sameSource(
  a: Pick<Track, 'fileId' | 'channelId' | 'isLocalFile' | 'streamUrl'> | null | undefined,
  b: Pick<Track, 'fileId' | 'channelId' | 'isLocalFile' | 'streamUrl'> | null | undefined
): boolean {
  if (!a || !b) return false;
  return a.fileId === b.fileId && a.isLocalFile === b.isLocalFile && String(a.channelId) === String(b.channelId)
    && a.streamUrl === b.streamUrl;
}
