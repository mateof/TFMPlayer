import { toPathAndQuery, type ApiAudiobookDetailDto, type ApiAudiobookDto } from '@/services/api/v1';
import type { Track } from '@/types/models';
import { bookDuration, effectiveChapters, type TimelineChapter, type TimelineTrack } from './timeline';

/** What the player session keeps of a book (survives reloads, works offline). */
export interface SessionBook {
  id: string;
  title: string;
  authors: string[];
  narrators: string[];
  coverUrl: string | null;
  durationMs: number;
  tracks: (TimelineTrack & { fileId: string; title?: string | null; fileName: string })[];
  chapters: TimelineChapter[];
}

/** "Autor, Autora" (empty when unknown). */
export function authorsText(book: Pick<ApiAudiobookDto, 'authors'>): string {
  return (book.authors ?? []).filter(Boolean).join(', ');
}

/** "Serie #2" of the first series, or null. */
export function seriesText(book: Pick<ApiAudiobookDto, 'series'>): string | null {
  const first = book.series?.[0];
  if (!first?.name) return null;
  return first.sequence ? `${first.name} #${first.sequence}` : first.name;
}

/**
 * The server builds absolute URLs from the host it was reached at, which may
 * not be the address this device uses: put them on the configured server.
 */
export function rebaseUrl(url: string, baseUrl: string): string {
  if (!url) return url;
  return `${baseUrl.replace(/\/+$/, '')}${toPathAndQuery(url)}`;
}

/** The book's files as queue tracks, in playing order. */
export function bookToTracks(book: ApiAudiobookDetailDto, baseUrl: string): Track[] {
  const artist = authorsText(book) || undefined;
  const folder = book.folderPath.endsWith('/') ? book.folderPath : `${book.folderPath}/`;
  return [...book.tracks]
    .sort((a, b) => a.index - b.index)
    .map((t, i) => {
      const ext = t.fileName.includes('.') ? t.fileName.slice(t.fileName.lastIndexOf('.')) : '';
      return {
        fileId: t.fileId,
        messageId: t.messageId ?? undefined,
        channelId: String(book.channelId),
        channelName: book.title,
        fileName: t.fileName,
        filePath: `${folder}${t.fileName}`,
        fileType: ext,
        fileSize: t.size,
        order: i,
        dateAdded: book.createdAt,
        isLocalFile: false,
        streamUrl: rebaseUrl(t.playbackUrl || t.contentUrl, baseUrl),
        duration: t.durationMs > 0 ? t.durationMs / 1000 : undefined,
        title: book.title,
        artist,
        album: book.title,
        coverUrl: book.coverUrl ?? undefined,
        audiobook: { bookId: book.id, index: i, startMs: t.startMs }
      } satisfies Track;
    });
}

export function toSessionBook(book: ApiAudiobookDetailDto): SessionBook {
  const tracks = [...book.tracks]
    .sort((a, b) => a.index - b.index)
    .map((t) => ({ startMs: t.startMs, durationMs: t.durationMs, fileId: t.fileId, title: t.title, fileName: t.fileName }));
  const durationMs = bookDuration(tracks, book.durationMs);
  return {
    id: book.id,
    title: book.title,
    authors: book.authors ?? [],
    narrators: book.narrators ?? [],
    coverUrl: book.coverUrl ?? null,
    durationMs,
    tracks,
    chapters: effectiveChapters(book.chapters ?? [], tracks, durationMs).map((c) => ({
      title: c.title,
      startMs: c.startMs,
      endMs: c.endMs
    }))
  };
}
