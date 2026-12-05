import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronDown, Play, Pause, SkipBack, SkipForward, RotateCcw, RotateCw, ListOrdered, BookmarkPlus, X, Minus, Plus, BookOpen
} from 'lucide-react';
import { SleepTimerButton } from '@/components/player/SleepTimerButton';
import { BookmarkNoteDialog } from './BookmarkNoteDialog';
import { AudiobookCover } from './AudiobookCover';
import { formatBookLength } from './format';
import { useSeekDrag } from '@/hooks/useSeekDrag';
import { audioPlayer } from '@/services/audio/AudioPlayerService';
import {
  audiobookPlayback, useAudiobookSession, SKIP_BACK_SECONDS, SKIP_FORWARD_SECONDS
} from '@/services/audiobooks/AudiobookPlayback';
import { chapterEnd } from '@/services/audiobooks/timeline';
import { usePlayerStore } from '@/stores/playerStore';
import { formatDuration } from '@/utils/format';
import { t } from '@/i18n';

const SPEEDS = [0.5, 0.75, 0.9, 1, 1.1, 1.2, 1.25, 1.3, 1.5, 1.75, 2, 2.5, 3];

/**
 * The expanded player while an audiobook plays: chapter title and chapter
 * seek bar, chapter and 15/30 s skips, speed, sleep timer (also at the end
 * of the chapter), bookmarks and the chapter list. Same engine and queue as
 * music; only the controls change.
 */
export function AudiobookPlayerView({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const book = useAudiobookSession((s) => s.book);
  const speed = useAudiobookSession((s) => s.speed);
  const positionMs = useAudiobookSession((s) => s.positionMs);
  const chapterIndex = useAudiobookSession((s) => s.chapterIndex);
  const state = usePlayerStore((s) => s.state);
  const [showChapters, setShowChapters] = useState(false);
  const [addingBookmark, setAddingBookmark] = useState<number | null>(null);

  const chapters = book?.chapters ?? [];
  const chapter = chapters[chapterIndex];
  const durationMs = book?.durationMs ?? 0;
  const chapterStart = chapter?.startMs ?? 0;
  const chapterStop = chapter ? chapterEnd(chapters, chapterIndex, durationMs) : durationMs;
  const chapterLength = Math.max(1, chapterStop - chapterStart) / 1000;
  const inChapter = Math.min(chapterLength, Math.max(0, (positionMs - chapterStart) / 1000));

  const seekInChapter = (seconds: number) => audiobookPlayback.seekTo(chapterStart + seconds * 1000);
  const seekBar = useSeekDrag(inChapter, seekInChapter);

  const isPlaying = state === 'playing';
  const isLoading = state === 'loading' || state === 'buffering';

  // Keyboard: the global shortcuts already map to the player (chapters on Shift+arrows)
  const openBook = () => {
    if (!book) return;
    onClose();
    navigate(`/audiobooks/${encodeURIComponent(book.id)}`);
  };

  if (!book) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-gradient-to-b from-slate-800 to-slate-950 text-white safe-area-top safe-area-bottom overscroll-none"
      role="dialog"
      aria-modal="true"
      aria-label={t('Audiobook player')}
    >
      <header className="flex items-center gap-2 px-3 pt-4 pb-2">
        <button onClick={onClose} className="p-2 text-slate-300 hover:text-white" aria-label={t('Minimize player (Esc)')}>
          <ChevronDown className="w-6 h-6" aria-hidden />
        </button>
        <button onClick={openBook} className="flex-1 min-w-0 text-center">
          <p className="text-xs uppercase tracking-wide text-slate-400">{t('Audiobook')}</p>
          <p className="text-sm text-slate-200 truncate">{book.title}</p>
        </button>
        <SleepTimerButton />
        <button
          onClick={() => setAddingBookmark(positionMs)}
          className="p-2 text-slate-300 hover:text-white"
          aria-label={t('Add bookmark')}
          title={t('Add bookmark')}
        >
          <BookmarkPlus className="w-5 h-5" aria-hidden />
        </button>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full max-w-md px-6 flex flex-col items-center gap-5 pb-6">
          <AudiobookCover url={book.coverUrl} title={book.title} className="w-full max-w-[min(70vw,40vh,22rem)] rounded-2xl shadow-2xl mt-2" />

          <div className="w-full text-center">
            <h1 className="text-xl font-bold truncate" title={chapter?.title || book.title}>{chapter?.title || book.title}</h1>
            <p className="mt-1 text-sm text-slate-400 truncate">
              {chapters.length > 1 && chapterIndex >= 0
                ? t('Chapter {n} of {total}', { n: chapterIndex + 1, total: chapters.length })
                : book.authors.join(', ')}
            </p>
          </div>

          <div className="w-full">
            <input
              type="range"
              min={0}
              max={chapterLength}
              step="any"
              {...seekBar.inputProps}
              aria-label={t('Position in the chapter')}
              className="w-full"
              data-no-dismiss
            />
            <div className="flex justify-between mt-1 text-xs text-slate-400 tabular-nums">
              <span>{formatDuration(seekBar.value)}</span>
              <span>-{formatDuration(Math.max(0, chapterLength - seekBar.value))}</span>
            </div>
            <p className="mt-1 text-center text-xs text-slate-500">
              {t('{left} left in the book', { left: formatBookLength(Math.max(0, durationMs - positionMs)) || '0 min' })}
            </p>
          </div>

          <div className="flex items-center justify-center gap-3">
            <button onClick={() => audiobookPlayback.previous()} className="p-2 rounded-full hover:bg-white/10" aria-label={t('Previous chapter')} title={t('Previous chapter')}>
              <SkipBack className="w-7 h-7" fill="currentColor" aria-hidden />
            </button>
            <button
              onClick={() => audiobookPlayback.skip(-SKIP_BACK_SECONDS)}
              className="relative p-2 rounded-full hover:bg-white/10"
              aria-label={t('Back {count} seconds', { count: SKIP_BACK_SECONDS })}
            >
              <RotateCcw className="w-8 h-8" aria-hidden />
              <span className="absolute inset-0 flex items-center justify-center text-[10px] font-semibold pt-0.5">{SKIP_BACK_SECONDS}</span>
            </button>
            <button
              onClick={() => void audioPlayer.togglePlayPause()}
              disabled={isLoading}
              aria-label={isPlaying ? t('Pause') : t('Play')}
              className="w-18 h-18 min-w-[4.5rem] min-h-[4.5rem] rounded-full bg-white text-slate-900 flex items-center justify-center shadow-xl active:scale-95 transition-transform disabled:opacity-60"
            >
              {isLoading ? (
                <div className="w-7 h-7 border-[3px] border-slate-900 border-t-transparent rounded-full animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-8 h-8" fill="currentColor" aria-hidden />
              ) : (
                <Play className="w-8 h-8 ml-1" fill="currentColor" aria-hidden />
              )}
            </button>
            <button
              onClick={() => audiobookPlayback.skip(SKIP_FORWARD_SECONDS)}
              className="relative p-2 rounded-full hover:bg-white/10"
              aria-label={t('Forward {count} seconds', { count: SKIP_FORWARD_SECONDS })}
            >
              <RotateCw className="w-8 h-8" aria-hidden />
              <span className="absolute inset-0 flex items-center justify-center text-[10px] font-semibold pt-0.5">{SKIP_FORWARD_SECONDS}</span>
            </button>
            <button onClick={() => audiobookPlayback.next()} className="p-2 rounded-full hover:bg-white/10" aria-label={t('Next chapter')} title={t('Next chapter')}>
              <SkipForward className="w-7 h-7" fill="currentColor" aria-hidden />
            </button>
          </div>

          <div className="flex items-center justify-center gap-2 flex-wrap">
            <SpeedControl speed={speed} />
            <button
              onClick={() => setShowChapters(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 text-sm"
            >
              <ListOrdered className="w-4 h-4" aria-hidden />
              {t('Chapters')}
            </button>
            <button
              onClick={openBook}
              className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 text-sm"
            >
              <BookOpen className="w-4 h-4" aria-hidden />
              {t('Book')}
            </button>
          </div>
        </div>
      </div>

      {showChapters && (
        <ChapterSheet
          chapters={chapters}
          current={chapterIndex}
          onPick={(i) => {
            audiobookPlayback.goToChapter(i);
            setShowChapters(false);
          }}
          onClose={() => setShowChapters(false)}
        />
      )}

      {addingBookmark !== null && (
        <BookmarkNoteDialog
          title={t('Add bookmark')}
          subtitle={`${formatDuration(addingBookmark / 1000)}${chapter ? ` · ${chapter.title}` : ''}`}
          onSave={(note) => audiobookPlayback.addBookmark(note || null, addingBookmark)}
          onClose={() => setAddingBookmark(null)}
        />
      )}
    </div>
  );
}

/** Speed: − / + in 0.05 steps and the usual presets (0.5-3×, pitch kept). */
function SpeedControl({ speed }: { speed: number }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const label = `${speed.toFixed(2).replace(/\.?0+$/, '')}×`;
  const step = (delta: number) => audiobookPlayback.setSpeed(Math.round((speed + delta) * 100) / 100);

  return (
    <div ref={rootRef} className="relative" data-no-dismiss>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t('Playback speed: {rate}', { rate: label })}
        className={`min-w-16 px-4 py-2 rounded-full text-sm font-semibold tabular-nums ${speed !== 1 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 hover:bg-white/15'}`}
      >
        {label}
      </button>
      {open && (
        <div role="dialog" aria-label={t('Playback speed')} className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 z-[80] w-64 p-3 rounded-xl bg-slate-800 border border-slate-700 shadow-2xl">
          <div className="flex items-center justify-between mb-3">
            <button onClick={() => step(-0.05)} className="p-2 rounded-full bg-slate-700 hover:bg-slate-600" aria-label={t('Slower')}>
              <Minus className="w-4 h-4" aria-hidden />
            </button>
            <span className="text-lg font-semibold tabular-nums">{label}</span>
            <button onClick={() => step(0.05)} className="p-2 rounded-full bg-slate-700 hover:bg-slate-600" aria-label={t('Faster')}>
              <Plus className="w-4 h-4" aria-hidden />
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {SPEEDS.map((s) => (
              <button
                key={s}
                onClick={() => audiobookPlayback.setSpeed(s)}
                aria-pressed={Math.abs(s - speed) < 0.001}
                className={`py-1.5 rounded-lg text-sm tabular-nums ${Math.abs(s - speed) < 0.001 ? 'bg-emerald-500 text-white' : 'bg-slate-700 hover:bg-slate-600 text-slate-200'}`}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ChapterSheet({
  chapters,
  current,
  onPick,
  onClose
}: {
  chapters: { title: string; startMs: number; endMs: number }[];
  current: number;
  onPick: (index: number) => void;
  onClose: () => void;
}) {
  const currentRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'center' });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[85] flex flex-col bg-slate-950/95" role="dialog" aria-modal="true" aria-label={t('Chapters')} data-no-dismiss>
      <div className="flex items-center justify-between px-4 h-14 border-b border-slate-800 safe-area-top">
        <h2 className="text-lg font-semibold">{t('Chapters')}</h2>
        <button onClick={onClose} className="p-2 text-slate-300 hover:text-white" aria-label={t('Close')}>
          <X className="w-6 h-6" aria-hidden />
        </button>
      </div>
      <ol className="flex-1 overflow-y-auto divide-y divide-slate-800 safe-area-bottom">
        {chapters.map((chapter, i) => (
          <li key={`${chapter.startMs}-${i}`}>
            <button
              ref={i === current ? currentRef : undefined}
              onClick={() => onPick(i)}
              aria-current={i === current ? 'true' : undefined}
              className={`w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-800 ${i === current ? 'text-emerald-400' : 'text-white'}`}
            >
              <span className="w-8 text-xs text-slate-500 tabular-nums">{i + 1}</span>
              <span className="flex-1 min-w-0 truncate">{chapter.title}</span>
              <span className="text-xs text-slate-500 tabular-nums">{formatDuration(Math.max(0, chapter.endMs - chapter.startMs) / 1000)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
