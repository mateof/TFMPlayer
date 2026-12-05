import { describe, expect, it } from 'vitest';
import {
  bookDuration, chapterEnd, chapterIndexAt, clampSpeed, effectiveChapters, globalPosition, isBookFinished, locate,
  nextChapterTarget, previousChapterTarget, skipTarget
} from './timeline';

// Three files: 0-60 s, 60-150 s, 150-180 s
const tracks = [
  { startMs: 0, durationMs: 60_000 },
  { startMs: 60_000, durationMs: 90_000 },
  { startMs: 150_000, durationMs: 30_000 }
];

const chapters = [
  { title: 'One', startMs: 0, endMs: 40_000 },
  { title: 'Two', startMs: 40_000, endMs: 100_000 },
  { title: 'Three', startMs: 100_000, endMs: 180_000 }
];

describe('book position <-> file and offset', () => {
  it('finds the file and the offset of a book position', () => {
    expect(locate(tracks, 0)).toEqual({ index: 0, offsetMs: 0 });
    expect(locate(tracks, 59_999)).toEqual({ index: 0, offsetMs: 59_999 });
    expect(locate(tracks, 60_000)).toEqual({ index: 1, offsetMs: 0 });
    expect(locate(tracks, 155_000)).toEqual({ index: 2, offsetMs: 5_000 });
  });

  it('clamps positions outside the book', () => {
    expect(locate(tracks, -5)).toEqual({ index: 0, offsetMs: 0 });
    expect(locate(tracks, 999_999)).toEqual({ index: 2, offsetMs: 30_000 });
    expect(locate([], 10)).toEqual({ index: -1, offsetMs: 0 });
  });

  it('takes the first of several files starting at the same place (unknown durations)', () => {
    const unknown = [{ startMs: 0, durationMs: 0 }, { startMs: 0, durationMs: 0 }];
    expect(locate(unknown, 0).index).toBe(0);
  });

  it('turns a file offset (seconds) into a book position', () => {
    expect(globalPosition(tracks, 1, 12.5)).toBe(72_500);
    expect(globalPosition(tracks, 0, Number.NaN)).toBe(0);
    expect(globalPosition(tracks, 9, 1)).toBe(0);
  });

  it('round-trips', () => {
    for (const pos of [0, 1_234, 60_000, 149_999, 170_000]) {
      const { index, offsetMs } = locate(tracks, pos);
      expect(globalPosition(tracks, index, offsetMs / 1000)).toBe(pos);
    }
  });

  it('uses the declared duration, else the end of the last file', () => {
    expect(bookDuration(tracks, 0)).toBe(180_000);
    expect(bookDuration(tracks, 200_000)).toBe(200_000);
  });
});

describe('chapters', () => {
  it('finds the current chapter', () => {
    expect(chapterIndexAt(chapters, 0)).toBe(0);
    expect(chapterIndexAt(chapters, 39_999)).toBe(0);
    expect(chapterIndexAt(chapters, 40_000)).toBe(1);
    expect(chapterIndexAt(chapters, 179_000)).toBe(2);
    expect(chapterIndexAt([], 10)).toBe(-1);
  });

  it('knows where a chapter ends', () => {
    expect(chapterEnd(chapters, 0, 180_000)).toBe(40_000);
    expect(chapterEnd(chapters, 2, 180_000)).toBe(180_000);
    // Without an end of its own, the next chapter start
    expect(chapterEnd([{ title: 'a', startMs: 0, endMs: 0 }, { title: 'b', startMs: 5, endMs: 0 }], 0, 10)).toBe(5);
  });

  it('goes back to the chapter start, or to the previous one right at it', () => {
    expect(previousChapterTarget(chapters, 50_000)).toBe(40_000);
    expect(previousChapterTarget(chapters, 41_000)).toBe(0);
    expect(previousChapterTarget(chapters, 1_000)).toBe(0);
  });

  it('goes to the next chapter, none after the last', () => {
    expect(nextChapterTarget(chapters, 10_000)).toBe(40_000);
    expect(nextChapterTarget(chapters, 120_000)).toBeNull();
  });

  it('makes one chapter per file when the book has none', () => {
    const made = effectiveChapters([], [
      { startMs: 0, durationMs: 60_000, title: 'Intro', fileName: '01.mp3' },
      { startMs: 60_000, durationMs: 90_000, fileName: '02 - Capítulo.mp3' }
    ], 150_000);
    expect(made).toEqual([
      { title: 'Intro', startMs: 0, endMs: 60_000 },
      { title: '02 - Capítulo', startMs: 60_000, endMs: 150_000 }
    ]);
  });

  it('keeps the book chapters, in order', () => {
    const made = effectiveChapters([chapters[2], chapters[0], chapters[1]], tracks, 180_000);
    expect(made.map((c) => c.title)).toEqual(['One', 'Two', 'Three']);
  });
});

describe('finished rule and skips', () => {
  it('counts a book finished within its last 30 seconds', () => {
    expect(isBookFinished(150_000, 180_000)).toBe(true);
    expect(isBookFinished(149_999, 180_000)).toBe(false);
    expect(isBookFinished(10, 0)).toBe(false);
  });

  it('keeps skips inside the book', () => {
    expect(skipTarget(10_000, -15_000, 180_000)).toBe(0);
    expect(skipTarget(170_000, 30_000, 180_000)).toBe(180_000);
    expect(skipTarget(60_000, 30_000, 180_000)).toBe(90_000);
  });

  it('keeps speeds between 0.5 and 3', () => {
    expect(clampSpeed(undefined)).toBe(1);
    expect(clampSpeed(0.1)).toBe(0.5);
    expect(clampSpeed(4)).toBe(3);
    expect(clampSpeed(1.25)).toBe(1.25);
  });
});
