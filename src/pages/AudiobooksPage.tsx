import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookAudio, Search, X, ChevronRight, WifiOff, Users, Library, CheckCheck, LayoutGrid } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { LoadingScreen, Spinner } from '@/components/common/Spinner';
import { AudiobookCard, AudiobookCover, BookProgressBar } from '@/components/audiobooks/AudiobookCover';
import {
  isAudiobooksDisabled, useAudiobookAuthors, useAudiobookList, useAudiobookSeries, useAudiobooksAvailable,
  useContinueListening
} from '@/hooks/audiobookQueries';
import { useDebounce } from '@/hooks/useDebounce';
import { pickProgress, useLocalProgressStore } from '@/services/audiobooks/progressSync';
import { authorsText } from '@/services/audiobooks/audiobookTracks';
import type { ApiAudiobookDto, ApiAudiobookGroupDto, AudiobookListQuery } from '@/services/api/v1';
import { t } from '@/i18n';

type View = 'all' | 'authors' | 'series' | 'finished';

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-4';

/** Audiobook library: continue listening, grid, authors, series, finished and search. */
export function AudiobooksPage() {
  const [params, setParams] = useSearchParams();
  const view = (['authors', 'series', 'finished'].includes(params.get('view') ?? '') ? params.get('view') : 'all') as View;
  const author = params.get('author') ?? undefined;
  const series = params.get('series') ?? undefined;
  const [searchText, setSearchText] = useState(params.get('q') ?? '');
  const search = useDebounce(searchText.trim(), 350);
  const { available, loaded } = useAudiobooksAvailable();

  // Keep the search in the URL (back button, reload)
  const paramsRef = useRef(params);
  useEffect(() => {
    paramsRef.current = params;
  }, [params]);
  useEffect(() => {
    const next = new URLSearchParams(paramsRef.current);
    if (search) next.set('q', search);
    else next.delete('q');
    if (next.toString() !== paramsRef.current.toString()) setParams(next, { replace: true });
  }, [search, setParams]);

  const setView = (v: View) => {
    const next = new URLSearchParams();
    if (v !== 'all') next.set('view', v);
    if (search) next.set('q', search);
    setParams(next, { replace: true });
  };

  const filtering = !!(author || series);
  const showGroups = (view === 'authors' || view === 'series') && !filtering && !search;

  const listQuery: Omit<AudiobookListQuery, 'page' | 'pageSize'> = useMemo(() => ({
    search: search || undefined,
    author,
    series,
    progress: view === 'finished' ? 'finished' : undefined,
    sortBy: series ? 'series' : author ? 'author' : view === 'finished' ? 'lastPlayed' : 'title',
    sortDescending: view === 'finished' && !series && !author ? true : undefined
  }), [search, author, series, view]);

  const list = useAudiobookList(listQuery, available && !showGroups);
  const authors = useAudiobookAuthors(available && view === 'authors');
  const seriesList = useAudiobookSeries(available && view === 'series');
  const continueQuery = useContinueListening(available && view === 'all' && !search && !filtering);
  const localProgress = useLocalProgressStore((s) => s.byBook);

  const books = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);

  // Infinite scroll
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
    }, { rootMargin: '600px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (loaded && !available) {
    return (
      <div className="flex flex-col h-full">
        <Header title={t('Audiobooks')} />
        <EmptyState icon={<BookAudio className="w-12 h-12 text-slate-600" aria-hidden />} text={t('This server has no audiobooks. Update TelegramFileManager to use them.')} />
      </div>
    );
  }

  const active = showGroups ? (view === 'authors' ? authors : seriesList) : list;
  const disabled = isAudiobooksDisabled(active.error);
  const offline = !!active.error && !disabled;
  const title = author ?? series ?? t('Audiobooks');

  const tabs: { key: View; label: string; icon: React.ReactNode }[] = [
    { key: 'all', label: t('All'), icon: <LayoutGrid className="w-4 h-4" aria-hidden /> },
    { key: 'authors', label: t('Authors'), icon: <Users className="w-4 h-4" aria-hidden /> },
    { key: 'series', label: t('Series'), icon: <Library className="w-4 h-4" aria-hidden /> },
    { key: 'finished', label: t('Finished books'), icon: <CheckCheck className="w-4 h-4" aria-hidden /> }
  ];

  return (
    <div className="flex flex-col min-h-full">
      <Header
        title={title}
        subtitle={author ? t('Author') : series ? t('Series') : undefined}
        showBack={filtering}
      />

      <div className="px-4 pt-3 space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" aria-hidden />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={t('Search title, author, narrator or series')}
            aria-label={t('Search audiobooks')}
            className="w-full pl-9 pr-9 py-2 rounded-lg bg-slate-800 text-white placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-emerald-400"
          />
          {searchText && (
            <button
              onClick={() => setSearchText('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
              aria-label={t('Clear search')}
            >
              <X className="w-4 h-4" aria-hidden />
            </button>
          )}
        </div>
        {!filtering && (
          <div role="tablist" aria-label={t('Audiobook filters')} className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                role="tab"
                aria-selected={view === tab.key}
                onClick={() => setView(tab.key)}
                className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm transition-colors ${
                  view === tab.key ? 'bg-emerald-500 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
        )}
        {offline && (
          <p className="flex items-center gap-2 text-xs text-amber-300" role="status">
            <WifiOff className="w-4 h-4" aria-hidden />
            {t('Server unreachable: showing the last saved list.')}
          </p>
        )}
      </div>

      {view === 'all' && !search && !filtering && (continueQuery.data?.length ?? 0) > 0 && (
        <section className="pt-4" aria-labelledby="continue-title">
          <h2 id="continue-title" className="px-4 mb-2 text-base font-semibold text-white">{t('Continue listening')}</h2>
          <div className="flex gap-3 overflow-x-auto px-4 pb-2 snap-x">
            {continueQuery.data!.map((book) => (
              <ContinueCard key={book.id} book={book} progress={pickProgress(book.progress, localProgress[book.id])} />
            ))}
          </div>
        </section>
      )}

      <div className="flex-1 p-4">
        {disabled ? (
          <EmptyState icon={<BookAudio className="w-12 h-12 text-slate-600" aria-hidden />} text={t('Audiobooks are disabled. Enable them in the server settings.')} />
        ) : showGroups ? (
          active.isPending ? (
            <LoadingScreen message={t('Loading...')} />
          ) : (
            <GroupList
              groups={(view === 'authors' ? authors.data : seriesList.data) ?? []}
              kind={view as 'authors' | 'series'}
            />
          )
        ) : list.isPending ? (
          <LoadingScreen message={t('Loading...')} />
        ) : books.length === 0 ? (
          <EmptyState
            icon={<BookAudio className="w-12 h-12 text-slate-600" aria-hidden />}
            text={search ? t('No audiobooks match the search.') : view === 'finished' ? t('No finished audiobooks yet.') : t('No audiobooks yet. Run an audiobook scan on the server.')}
          />
        ) : (
          <>
            {view === 'all' && !search && !filtering && (
              <h2 className="mb-3 text-base font-semibold text-white">{t('Library')}</h2>
            )}
            <div className={GRID}>
              {books.map((book) => (
                <AudiobookCard key={book.id} book={book} progress={pickProgress(book.progress, localProgress[book.id])} />
              ))}
            </div>
            <div ref={sentinel} className="h-8 flex items-center justify-center mt-4">
              {isFetchingNextPage && <Spinner size="sm" />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ContinueCard({ book, progress }: { book: ApiAudiobookDto; progress: ReturnType<typeof pickProgress> }) {
  const ratio = progress && progress.durationMs > 0 ? progress.positionMs / progress.durationMs : 0;
  return (
    <Link
      to={`/audiobooks/${encodeURIComponent(book.id)}`}
      className="snap-start shrink-0 w-36 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
    >
      <AudiobookCover url={book.coverUrl} title={book.title} className="rounded-xl shadow-lg" />
      <BookProgressBar value={ratio} className="mt-1.5" />
      <p className="mt-1.5 text-sm text-white line-clamp-2">{book.title}</p>
      <p className="text-xs text-slate-400 truncate">{authorsText(book)}</p>
    </Link>
  );
}

function GroupList({ groups, kind }: { groups: ApiAudiobookGroupDto[]; kind: 'authors' | 'series' }) {
  if (groups.length === 0) {
    return <EmptyState icon={<Users className="w-12 h-12 text-slate-600" aria-hidden />} text={kind === 'authors' ? t('No authors yet.') : t('No series yet.')} />;
  }
  return (
    <ul className="divide-y divide-slate-800">
      {groups.map((group) => (
        <li key={group.name}>
          <Link
            to={`/audiobooks?${new URLSearchParams({ [kind === 'authors' ? 'author' : 'series']: group.name }).toString()}`}
            className="flex items-center gap-3 py-2.5 hover:bg-slate-800/60 rounded-lg px-1"
          >
            <AudiobookCover url={group.coverUrl} title={group.name} className="w-14 shrink-0 rounded-lg" />
            <div className="flex-1 min-w-0">
              <p className="text-white truncate">{group.name}</p>
              <p className="text-xs text-slate-400">{t('{count} books', { count: group.count })}</p>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-500" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function EmptyState({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 px-6 text-center">
      {icon}
      <p className="text-slate-400 max-w-sm">{text}</p>
    </div>
  );
}
