/**
 * Arithmetic of the audiobook timeline: every track of a book one after the
 * other, track i starting at `tracks[i].startMs`. Chapters, bookmarks and the
 * progress the server keeps all use it; the player works per file.
 */

export interface TimelineTrack {
  startMs: number;
  durationMs: number;
}

export interface TimelineChapter {
  title: string;
  startMs: number;
  endMs: number;
}

/** The server marks a book finished this close to its end. */
export const FINISHED_WINDOW_MS = 30_000;

/** Pressing "previous chapter" further than this into a chapter restarts it. */
export const RESTART_CHAPTER_MS = 3_000;

/** Whole book length: the server's sum, else the end of the last track. */
export function bookDuration(tracks: readonly TimelineTrack[], declaredMs = 0): number {
  if (declaredMs > 0) return declaredMs;
  const last = tracks[tracks.length - 1];
  return last ? last.startMs + Math.max(0, last.durationMs) : 0;
}

/**
 * Track and offset (ms into that track) of a book position. Positions past
 * the end land at the end of the last track; tracks whose duration is not
 * known yet (0) only take positions at their exact start.
 */
export function locate(tracks: readonly TimelineTrack[], positionMs: number): { index: number; offsetMs: number } {
  if (tracks.length === 0) return { index: -1, offsetMs: 0 };
  const pos = Math.max(0, Number.isFinite(positionMs) ? positionMs : 0);
  let index = 0;
  for (let i = 0; i < tracks.length; i++) {
    if (tracks[i].startMs <= pos) index = i;
    else break;
  }
  // Several tracks start here (unknown durations): the first of them
  while (index > 0 && tracks[index - 1].startMs === tracks[index].startMs && tracks[index - 1].durationMs <= 0) index--;
  const track = tracks[index];
  let offsetMs = pos - track.startMs;
  if (track.durationMs > 0) offsetMs = Math.min(offsetMs, track.durationMs);
  return { index, offsetMs: Math.max(0, offsetMs) };
}

/** Book position of an offset (seconds) into track `index`. */
export function globalPosition(tracks: readonly TimelineTrack[], index: number, offsetSeconds: number): number {
  const track = tracks[index];
  if (!track) return 0;
  const offset = Number.isFinite(offsetSeconds) ? Math.max(0, offsetSeconds) * 1000 : 0;
  return Math.round(track.startMs + offset);
}

/**
 * Chapters to navigate with: the book's own, else one per track (books
 * without chapter marks still get previous/next).
 */
export function effectiveChapters(
  chapters: readonly TimelineChapter[],
  tracks: readonly (TimelineTrack & { title?: string | null; fileName?: string })[],
  durationMs: number
): TimelineChapter[] {
  if (chapters.length > 0) return [...chapters].sort((a, b) => a.startMs - b.startMs);
  return tracks.map((t, i) => ({
    title: t.title || (t.fileName ? t.fileName.replace(/\.[^/.]+$/, '') : `${i + 1}`),
    startMs: t.startMs,
    endMs: i < tracks.length - 1 ? tracks[i + 1].startMs : Math.max(t.startMs, durationMs)
  }));
}

/** Index of the chapter playing at a book position (-1 without chapters). */
export function chapterIndexAt(chapters: readonly TimelineChapter[], positionMs: number): number {
  let found = -1;
  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i].startMs <= positionMs) found = i;
    else break;
  }
  return chapters.length > 0 && found < 0 ? 0 : found;
}

/** End of a chapter: its own end, or where the next one starts. */
export function chapterEnd(chapters: readonly TimelineChapter[], index: number, durationMs: number): number {
  const chapter = chapters[index];
  if (!chapter) return durationMs;
  const next = chapters[index + 1];
  if (chapter.endMs > chapter.startMs) return next ? Math.min(chapter.endMs, next.startMs) : chapter.endMs;
  return next ? next.startMs : durationMs;
}

/** Where "previous chapter" goes: the chapter start, or the one before when right at it. */
export function previousChapterTarget(chapters: readonly TimelineChapter[], positionMs: number): number {
  const i = chapterIndexAt(chapters, positionMs);
  if (i < 0) return 0;
  if (positionMs - chapters[i].startMs > RESTART_CHAPTER_MS || i === 0) return chapters[i].startMs;
  return chapters[i - 1].startMs;
}

/** Where "next chapter" goes; null at the last chapter. */
export function nextChapterTarget(chapters: readonly TimelineChapter[], positionMs: number): number | null {
  const i = chapterIndexAt(chapters, positionMs);
  const next = chapters[i + 1];
  return next ? next.startMs : null;
}

/** The server's rule: finished within the last 30 seconds. */
export function isBookFinished(positionMs: number, durationMs: number): boolean {
  return durationMs > 0 && positionMs >= durationMs - FINISHED_WINDOW_MS;
}

/** Clamps a skip to the book. */
export function skipTarget(positionMs: number, deltaMs: number, durationMs: number): number {
  const target = positionMs + deltaMs;
  return Math.max(0, durationMs > 0 ? Math.min(target, durationMs) : target);
}

/** Playback speeds offered (the server accepts any; the element plays 0.5-3 well). */
export const MIN_SPEED = 0.5;
export const MAX_SPEED = 3;

export function clampSpeed(speed: number | null | undefined): number {
  if (!speed || !Number.isFinite(speed)) return 1;
  return Math.round(Math.min(MAX_SPEED, Math.max(MIN_SPEED, speed)) * 100) / 100;
}
