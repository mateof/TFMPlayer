import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Play, RotateCcw, CheckCircle2, Circle, Download, CheckCheck, Loader2, Bookmark, Pencil, Trash2, WifiOff, ListOrdered,
  ChevronDown, ChevronUp, Volume2
} from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { LoadingScreen } from '@/components/common/Spinner';
import { confirmDialog } from '@/components/common/confirm';
import { AudiobookCover, BookProgressBar } from '@/components/audiobooks/AudiobookCover';
import { formatBookLength } from '@/components/audiobooks/format';
import { BookmarkNoteDialog } from '@/components/audiobooks/BookmarkNoteDialog';
import { isAudiobooksDisabled, useAudiobook } from '@/hooks/audiobookQueries';
import { useCachedTrackIds } from '@/hooks/useCachedTrackIds';
import { getV1Api, type ApiAudiobookBookmarkDto, type ApiAudiobookDetailDto } from '@/services/api/v1';
import { audiobookPlayback, useAudiobookSession } from '@/services/audiobooks/AudiobookPlayback';
import { authorsText, bookToTracks, seriesText, toSessionBook } from '@/services/audiobooks/audiobookTracks';
import { pickProgress, progressSync, useLocalProgressStore } from '@/services/audiobooks/progressSync';
import { chapterIndexAt } from '@/services/audiobooks/timeline';
import { downloadManager, useDownloadStore } from '@/services/download/DownloadManager';
import { cacheService } from '@/services/cache/CacheService';
import { queryKeys } from '@/services/query/queryClient';
import { usePlayerStore } from '@/stores/playerStore';
import { useUiStore } from '@/stores/uiStore';
import { formatDuration, formatFileSize } from '@/utils/format';
import { log } from '@/utils/logger';
import { t } from '@/i18n';

/** One audiobook: details, chapters, bookmarks, play / continue, finished, download. */
export function AudiobookDetailPage() {
  const { id } = useParams<{ id: string }>();
  const query = useAudiobook(id);
  const book = query.data;

  if (query.isPending) {
    return (
      <div className="flex flex-col h-full">
        <Header title={t('Audiobook')} showBack />
        <LoadingScreen message={t('Loading...')} />
      </div>
    );
  }
  if (!book) {
    return (
      <div className="flex flex-col h-full">
        <Header title={t('Audiobook')} showBack />
        <p className="p-6 text-center text-slate-400">
          {isAudiobooksDisabled(query.error)
            ? t('Audiobooks are disabled. Enable them in the server settings.')
            : t('This audiobook could not be loaded. Check the connection to the server.')}
        </p>
      </div>
    );
  }
  return <BookDetail book={book} stale={!!query.error} />;
}

function BookDetail({ book, stale }: { book: ApiAudiobookDetailDto; stale: boolean }) {
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);
  const local = useLocalProgressStore((s) => s.byBook[book.id]);
  const progress = pickProgress(book.progress, local);
  const session = useMemo(() => toSessionBook(book), [book]);
  const [showAllChapters, setShowAllChapters] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<ApiAudiobookBookmarkDto | null>(null);

  // Is this book the one in the player?
  const playingBookId = usePlayerStore((s) => s.currentTrack?.audiobook?.bookId);
  const playerState = usePlayerStore((s) => s.state);
  const sessionBookId = useAudiobookSession((s) => s.book?.id);
  const livePosition = useAudiobookSession((s) => s.positionMs);
  const isCurrent = playingBookId === book.id && sessionBookId === book.id;
  const positionMs = isCurrent ? livePosition : progress?.positionMs ?? 0;
  const currentChapter = isCurrent || (progress && progress.positionMs > 0) ? chapterIndexAt(session.chapters, positionMs) : -1;

  const durationMs = session.durationMs;
  const ratio = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;
  const started = !!progress && progress.positionMs > 0 && !progress.finished;
  const finished = !!progress?.finished;

  // Download state of the book's files
  const fileIds = useMemo(() => book.tracks.map((tr) => tr.fileId), [book.tracks]);
  const cached = useCachedTrackIds(fileIds);
  const activeDownloads = useDownloadStore((s) => s.activeDownloads);
  const downloading = fileIds.filter((fid) => activeDownloads.has(fid)).length;
  const downloadedCount = fileIds.filter((fid) => cached.has(fid)).length;
  const allDownloaded = fileIds.length > 0 && downloadedCount === fileIds.length;

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.audiobooks.all });

  const play = (positionMs?: number) => {
    audiobookPlayback.play(book, positionMs).catch((error) => {
      log.warn('Could not play the audiobook:', error);
      addToast(t('Could not play the audiobook'), 'error');
    });
  };

  const playAt = (ms: number) => {
    if (isCurrent) audiobookPlayback.seekTo(ms, { play: true });
    else play(ms);
  };

  const toggleFinished = async () => {
    setBusy(true);
    try {
      const api = (await getV1Api()).audiobooks;
      const result = finished ? await api.markNotFinished(book.id) : await api.markFinished(book.id);
      await progressSync.forget(book.id);
      await progressSync.adoptServer(book.id, result ?? null);
      addToast(finished ? t('Marked as not finished') : t('Marked as finished'), 'success');
      await refresh();
    } catch (error) {
      log.warn('Could not change the finished state:', error);
      addToast(t('Could not reach the server'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    try {
      const client = await getV1Api();
      const tracks = bookToTracks(book, client.http.baseUrl);
      await downloadManager.addMultipleToQueue(tracks);
      addToast(t('Downloading "{title}"', { title: book.title }), 'info');
    } catch (error) {
      log.warn('Could not queue the download:', error);
      addToast(t('Could not start the download'), 'error');
    }
  };

  const removeDownload = async () => {
    const ok = await confirmDialog({
      title: t('Remove the download?'),
      message: t('The files of this audiobook are deleted from this device. It can still be streamed.'),
      confirmLabel: t('Remove'),
      danger: true
    });
    if (!ok) return;
    await Promise.all(fileIds.map((fid) => cacheService.removeCachedTrack(fid)));
    // Re-read the download state
    useDownloadStore.setState((s) => ({ completedDownloads: new Set([...s.completedDownloads, ...fileIds]) }));
  };

  const saveBookmark = async (bookmark: ApiAudiobookBookmarkDto, note: string) => {
    try {
      await (await getV1Api()).audiobooks.updateBookmark(book.id, bookmark.id, note || null);
      await refresh();
    } catch {
      addToast(t('Could not reach the server'), 'error');
    }
  };

  const deleteBookmark = async (bookmark: ApiAudiobookBookmarkDto) => {
    const ok = await confirmDialog({ message: t('Delete this bookmark?'), confirmLabel: t('Delete'), danger: true });
    if (!ok) return;
    try {
      await (await getV1Api()).audiobooks.deleteBookmark(book.id, bookmark.id);
      await refresh();
    } catch {
      addToast(t('Could not reach the server'), 'error');
    }
  };

  const series = seriesText(book);
  const authors = authorsText(book);
  const chapters = session.chapters;
  const visibleChapters = showAllChapters || chapters.length <= 12 ? chapters : chapters.slice(0, 12);

  return (
    <div className="flex flex-col min-h-full">
      <Header title={book.title} subtitle={authors || undefined} showBack />

      {stale && (
        <p className="flex items-center gap-2 px-4 pt-3 text-xs text-amber-300" role="status">
          <WifiOff className="w-4 h-4" aria-hidden />
          {t('Server unreachable: showing the last saved details.')}
        </p>
      )}

      <div className="p-4 md:flex md:gap-6">
        <AudiobookCover url={book.coverUrl} title={book.title} className="w-48 sm:w-56 mx-auto md:mx-0 shrink-0 rounded-2xl shadow-2xl" />

        <div className="mt-4 md:mt-0 flex-1 min-w-0 space-y-2 text-center md:text-left">
          <h2 className="text-2xl font-bold text-white">{book.title}</h2>
          {book.subtitle && <p className="text-slate-300">{book.subtitle}</p>}
          {authors && <p className="text-emerald-400">{authors}</p>}
          {book.narrators.length > 0 && (
            <p className="text-sm text-slate-300">{t('Narrated by {names}', { names: book.narrators.join(', ') })}</p>
          )}
          <p className="text-sm text-slate-400">
            {[series, book.year, formatBookLength(durationMs), book.size > 0 ? formatFileSize(book.size) : null]
              .filter(Boolean)
              .join(' · ')}
          </p>

          {(started || isCurrent) && (
            <div className="max-w-sm mx-auto md:mx-0">
              <BookProgressBar value={ratio} />
              <p className="mt-1 text-xs text-slate-400">
                {t('{left} left', { left: formatBookLength(Math.max(0, durationMs - positionMs)) || '0 min' })}
                {currentChapter >= 0 && chapters[currentChapter] ? ` · ${chapters[currentChapter].title}` : ''}
              </p>
            </div>
          )}
          {finished && (
            <p className="flex items-center justify-center md:justify-start gap-1.5 text-sm text-emerald-400">
              <CheckCircle2 className="w-4 h-4" aria-hidden />
              {t('Finished')}
            </p>
          )}

          <div className="flex flex-wrap justify-center md:justify-start gap-2 pt-2">
            {isCurrent && playerState === 'playing' ? (
              <span className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-emerald-500/15 text-emerald-300 font-medium">
                <Volume2 className="w-5 h-5" aria-hidden />
                {t('Playing')}
              </span>
            ) : (
              <button
                onClick={() => (isCurrent ? audiobookPlayback.seekTo(positionMs, { play: true }) : play())}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-emerald-500 text-white font-medium hover:bg-emerald-400"
              >
                <Play className="w-5 h-5" fill="currentColor" aria-hidden />
                {started || isCurrent ? t('Continue') : t('Play')}
              </button>
            )}
            {(started || finished || isCurrent) && (
              <button
                onClick={() => playAt(0)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-800 text-white hover:bg-slate-700"
              >
                <RotateCcw className="w-4 h-4" aria-hidden />
                {t('From the beginning')}
              </button>
            )}
            <button
              onClick={toggleFinished}
              disabled={busy}
              className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-800 text-white hover:bg-slate-700 disabled:opacity-60"
            >
              {finished ? <Circle className="w-4 h-4" aria-hidden /> : <CheckCircle2 className="w-4 h-4" aria-hidden />}
              {finished ? t('Mark as not finished') : t('Mark as finished')}
            </button>
            {allDownloaded ? (
              <button
                onClick={removeDownload}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-800 text-emerald-300 hover:bg-slate-700"
                title={t('Remove the download')}
              >
                <CheckCheck className="w-4 h-4" aria-hidden />
                {t('Downloaded')}
              </button>
            ) : downloading > 0 ? (
              <span className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-800 text-slate-200" role="status">
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                {t('Downloading {done}/{total}', { done: downloadedCount, total: fileIds.length })}
              </span>
            ) : (
              <button
                onClick={download}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-800 text-white hover:bg-slate-700"
              >
                <Download className="w-4 h-4" aria-hidden />
                {downloadedCount > 0
                  ? t('Download ({done}/{total} on the device)', { done: downloadedCount, total: fileIds.length })
                  : t('Download')}
              </button>
            )}
          </div>
        </div>
      </div>

      {book.description && (
        <section className="px-4 pb-2">
          <p className={`text-sm text-slate-300 whitespace-pre-line ${expanded ? '' : 'line-clamp-4'}`}>{book.description}</p>
          <button onClick={() => setExpanded((v) => !v)} className="mt-1 text-sm text-emerald-400 hover:underline">
            {expanded ? t('Show less') : t('Show more')}
          </button>
        </section>
      )}

      {book.bookmarks.length > 0 && (
        <section className="px-4 pt-4" aria-labelledby="bookmarks-title">
          <h3 id="bookmarks-title" className="flex items-center gap-2 mb-2 text-base font-semibold text-white">
            <Bookmark className="w-4 h-4" aria-hidden />
            {t('Bookmarks')}
          </h3>
          <ul className="divide-y divide-slate-800 rounded-xl bg-slate-800/40">
            {book.bookmarks.map((bm) => (
              <li key={bm.id} className="flex items-center gap-2 px-3 py-2">
                <button onClick={() => playAt(bm.positionMs)} className="flex-1 min-w-0 text-left">
                  <span className="text-sm text-emerald-400 tabular-nums">{formatDuration(bm.positionMs / 1000)}</span>
                  <span className="ml-2 text-sm text-slate-400">{chapters[chapterIndexAt(chapters, bm.positionMs)]?.title}</span>
                  {bm.note && <p className="text-sm text-white truncate">{bm.note}</p>}
                </button>
                <button onClick={() => setEditing(bm)} className="p-2 text-slate-400 hover:text-white" aria-label={t('Edit note')}>
                  <Pencil className="w-4 h-4" aria-hidden />
                </button>
                <button onClick={() => deleteBookmark(bm)} className="p-2 text-slate-400 hover:text-red-400" aria-label={t('Delete bookmark')}>
                  <Trash2 className="w-4 h-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {chapters.length > 0 && (
        <section className="px-4 pt-4 pb-6" aria-labelledby="chapters-title">
          <h3 id="chapters-title" className="flex items-center gap-2 mb-2 text-base font-semibold text-white">
            <ListOrdered className="w-4 h-4" aria-hidden />
            {t('Chapters')}
            <span className="text-sm font-normal text-slate-500">{chapters.length}</span>
          </h3>
          <ol className="divide-y divide-slate-800 rounded-xl bg-slate-800/40">
            {visibleChapters.map((chapter, i) => (
              <li key={`${chapter.startMs}-${i}`}>
                <button
                  onClick={() => playAt(chapter.startMs)}
                  aria-current={i === currentChapter ? 'true' : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-700/50 ${i === currentChapter ? 'text-emerald-400' : 'text-white'}`}
                >
                  <span className="w-7 text-xs text-slate-500 tabular-nums">{i + 1}</span>
                  <span className="flex-1 min-w-0 truncate text-sm">{chapter.title}</span>
                  <span className="text-xs text-slate-500 tabular-nums">{formatDuration(Math.max(0, chapter.endMs - chapter.startMs) / 1000)}</span>
                </button>
              </li>
            ))}
          </ol>
          {chapters.length > 12 && (
            <button onClick={() => setShowAllChapters((v) => !v)} className="mt-2 flex items-center gap-1 text-sm text-emerald-400 hover:underline">
              {showAllChapters ? <ChevronUp className="w-4 h-4" aria-hidden /> : <ChevronDown className="w-4 h-4" aria-hidden />}
              {showAllChapters ? t('Show less') : t('Show all {count} chapters', { count: chapters.length })}
            </button>
          )}
        </section>
      )}

      {editing && (
        <BookmarkNoteDialog
          title={t('Edit note')}
          subtitle={formatDuration(editing.positionMs / 1000)}
          initialNote={editing.note ?? ''}
          onSave={(note) => saveBookmark(editing, note)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
