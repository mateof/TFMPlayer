import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BookAudio, CheckCircle2 } from 'lucide-react';
import { useServerImageUrl } from '@/hooks/audiobookQueries';
import type { ApiAudiobookDto } from '@/services/api/v1';
import { authorsText } from '@/services/audiobooks/audiobookTracks';
import type { ProgressView } from '@/services/audiobooks/progressSync';
import { t } from '@/i18n';

/** Square cover of a book (server image, cached by the service worker). */
export function AudiobookCover({ url, title, className = '' }: { url?: string | null; title: string; className?: string }) {
  const src = useServerImageUrl(url);
  const [failed, setFailed] = useState<string | null>(null);
  const show = src && failed !== src;
  return (
    <div className={`relative aspect-square overflow-hidden bg-slate-800 flex items-center justify-center ${className}`}>
      {show ? (
        <img
          src={src}
          alt={t('Cover of {title}', { title })}
          // CORS response, so the service worker can keep it for offline use
          crossOrigin="anonymous"
          loading="lazy"
          decoding="async"
          onError={() => setFailed(src)}
          className="w-full h-full object-cover"
        />
      ) : (
        <BookAudio className="w-1/3 h-1/3 text-slate-600" aria-hidden />
      )}
    </div>
  );
}

/** Thin listening progress bar (0-1). */
export function BookProgressBar({ value, className = '' }: { value: number; className?: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      className={`h-1 rounded-full bg-slate-700 overflow-hidden ${className}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={t('Listened: {pct}%', { pct })}
    >
      <div className="h-full bg-emerald-400" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** A book in a grid: cover, progress, title and authors. */
export function AudiobookCard({ book, progress }: { book: ApiAudiobookDto; progress: ProgressView | null }) {
  const ratio = progress && progress.durationMs > 0 ? progress.positionMs / progress.durationMs : 0;
  const authors = authorsText(book);
  return (
    <Link
      to={`/audiobooks/${encodeURIComponent(book.id)}`}
      className="group block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
    >
      <div className="relative">
        <AudiobookCover url={book.coverUrl} title={book.title} className="rounded-xl shadow-lg group-hover:opacity-90 transition-opacity" />
        {progress?.finished && (
          <span className="absolute top-1.5 right-1.5 rounded-full bg-slate-900/80 p-0.5" title={t('Finished')}>
            <CheckCircle2 className="w-5 h-5 text-emerald-400" aria-label={t('Finished')} />
          </span>
        )}
      </div>
      {progress && !progress.finished && ratio > 0 && <BookProgressBar value={ratio} className="mt-1.5" />}
      <p className="mt-1.5 text-sm font-medium text-white line-clamp-2" title={book.title}>{book.title}</p>
      {authors && <p className="text-xs text-slate-400 truncate">{authors}</p>}
    </Link>
  );
}
