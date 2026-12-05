// Audiobooks of TelegramFileManager (`audiobooks`), mirrors
// Controllers/Api/V1/AudiobooksController.cs and Models/Api/AudiobookDtos.cs.
// Positions are on the book timeline: every track one after the other, track
// i starting at `tracks[i].startMs`; chapters and bookmarks use it too.
import type { HttpClient, Paged, PagedQuery } from '../http';

/** Listening progress of a book, on the whole-book timeline. */
export interface ApiAudiobookProgressDto {
  positionMs: number;
  durationMs: number;
  /** 0-1. */
  progress: number;
  finished: boolean;
  finishedAt?: string | null;
  /** Last playback speed, so every client starts at it. */
  speed?: number | null;
  startedAt: string;
  lastPlayedAt: string;
}

export interface ApiAudiobookSeriesRef {
  name: string;
  /** As the provider writes it: "2", "2.5", "1-3". */
  sequence?: string | null;
}

/** An audiobook in a list. */
export interface ApiAudiobookDto {
  id: string;
  title: string;
  subtitle?: string | null;
  authors: string[];
  narrators: string[];
  series: ApiAudiobookSeriesRef[];
  year?: number | null;
  language?: string | null;
  /** Absolute server URL (needs the API key). */
  coverUrl?: string | null;
  /** Sum of the tracks; 0 while Telegram does not know it. */
  durationMs: number;
  size: number;
  trackCount: number;
  chapterCount: number;
  /** `matched`, `review`, `unmatched` or `ignored`. */
  status: string;
  confidence: number;
  locked: boolean;
  provider?: string | null;
  channelId: number;
  folderPath: string;
  createdAt: string;
  progress?: ApiAudiobookProgressDto | null;
}

/** One audio file of a book. */
export interface ApiAudiobookTrackDto {
  index: number;
  fileId: string;
  fileName: string;
  title?: string | null;
  size: number;
  durationMs: number;
  /** Where the track starts on the book timeline. */
  startMs: number;
  isSplit: boolean;
  messageId?: number | null;
  /** The original file (ranges supported). */
  contentUrl: string;
  /** What to play: the content URL, or a transcoded copy (WMA...). */
  playbackUrl: string;
}

export interface ApiAudiobookChapterDto {
  index: number;
  title: string;
  startMs: number;
  endMs: number;
}

export interface ApiAudiobookBookmarkDto {
  id: string;
  positionMs: number;
  note?: string | null;
  createdAt: string;
}

/** A book with its tracks, chapters, bookmarks and progress. */
export interface ApiAudiobookDetailDto extends ApiAudiobookDto {
  description?: string | null;
  publisher?: string | null;
  genres: string[];
  rating?: number | null;
  providerId?: string | null;
  externalIds: Record<string, string>;
  matchSource: string;
  /** `embedded`, `files`, `audnexus` or `none`. */
  chapterSource: string;
  error?: string | null;
  tracks: ApiAudiobookTrackDto[];
  chapters: ApiAudiobookChapterDto[];
  bookmarks: ApiAudiobookBookmarkDto[];
}

/** An author or a series with its number of books. */
export interface ApiAudiobookGroupDto {
  name: string;
  count: number;
  coverUrl?: string | null;
  /** Series: book ids in reading order. */
  bookIds: string[];
}

export type AudiobookSort = 'title' | 'author' | 'series' | 'added' | 'lastPlayed' | 'year' | 'duration';
export type AudiobookProgressFilter = 'inProgress' | 'finished' | 'notStarted';

export interface AudiobookListQuery extends PagedQuery {
  sortBy?: AudiobookSort;
  search?: string;
  author?: string;
  series?: string;
  narrator?: string;
  progress?: AudiobookProgressFilter;
  includeHidden?: boolean;
}

export interface AudiobookProgressRequest {
  positionMs: number;
  durationMs?: number;
  /** Omit to let the server decide (finished within the last 30 s). */
  finished?: boolean;
  speed?: number;
}

/** Error code of the catalogue while audiobooks are off in the server settings. */
export const AUDIOBOOKS_DISABLED = 'audiobooks_disabled';

export const AUDIOBOOKS_BASE = '/api/v1/audiobooks';
const base = AUDIOBOOKS_BASE;
const enc = encodeURIComponent;

export function createAudiobooksApi(http: HttpClient) {
  return {
    list: (query: AudiobookListQuery = {}, signal?: AbortSignal): Promise<Paged<ApiAudiobookDto>> =>
      http.getPaged<ApiAudiobookDto>(base, { query: { ...query }, signal }),
    continueListening: (limit = 20, signal?: AbortSignal) =>
      http.get<ApiAudiobookDto[]>(`${base}/continue`, { query: { limit }, signal }),
    authors: (signal?: AbortSignal) => http.get<ApiAudiobookGroupDto[]>(`${base}/authors`, { signal }),
    series: (signal?: AbortSignal) => http.get<ApiAudiobookGroupDto[]>(`${base}/series`, { signal }),
    get: (id: string, signal?: AbortSignal) => http.get<ApiAudiobookDetailDto>(`${base}/${enc(id)}`, { signal }),

    getProgress: (id: string, signal?: AbortSignal) =>
      http.get<ApiAudiobookProgressDto | null>(`${base}/${enc(id)}/progress`, { signal }),
    /** `keepalive` lets the request outlive the page (pagehide). */
    setProgress: (id: string, body: AudiobookProgressRequest, options: { keepalive?: boolean } = {}) =>
      http.request<ApiAudiobookProgressDto>('PUT', `${base}/${enc(id)}/progress`, { body, keepalive: options.keepalive }),
    resetProgress: (id: string) => http.delete<void>(`${base}/${enc(id)}/progress`),
    markFinished: (id: string) => http.post<ApiAudiobookProgressDto>(`${base}/${enc(id)}/finished`),
    markNotFinished: (id: string) => http.delete<ApiAudiobookProgressDto>(`${base}/${enc(id)}/finished`),

    addBookmark: (id: string, body: { positionMs: number; note?: string | null }) =>
      http.post<ApiAudiobookBookmarkDto>(`${base}/${enc(id)}/bookmarks`, body),
    updateBookmark: (id: string, bookmarkId: string, note: string | null) =>
      http.request<ApiAudiobookBookmarkDto>('PATCH', `${base}/${enc(id)}/bookmarks/${enc(bookmarkId)}`, { body: { note } }),
    deleteBookmark: (id: string, bookmarkId: string) =>
      http.delete<void>(`${base}/${enc(id)}/bookmarks/${enc(bookmarkId)}`)
  };
}

export type AudiobooksApi = ReturnType<typeof createAudiobooksApi>;
