import { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ChevronRight, Loader2, Lock, MessagesSquare, MessageSquareText, Pin, Play, Search } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { LoadingScreen } from '@/components/common/Spinner';
import { TrackList } from '@/components/tracks/TrackList';
import { useAudioPlayer } from '@/hooks/useAudioPlayer';
import { useDebounce } from '@/hooks/useDebounce';
import { useServerFeatures } from '@/hooks/useServerFeatures';
import { useChannelInfoQuery } from '@/hooks/queries';
import { getV1Api, GENERAL_TOPIC_ID, type ApiChatTopicDto } from '@/services/api/v1';
import { messageToTrack } from '@/utils/messageTracks';
import { formatDate, formatDuration, formatRelativeTime } from '@/utils/format';
import { t } from '@/i18n';

const PAGE_SIZE = 50;

/** `?topic=` of the whole group of a group with topics. */
const WHOLE_GROUP = 'all';

/** Positive topic id of `?topic=7`; undefined for anything else. */
function parseTopicId(value: string | null): number | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const id = Number(value);
  return id > 0 ? id : undefined;
}

/**
 * Audio of the channel's Telegram history, straight from Telegram: also the
 * messages the index doesn't have (never refreshed, or posted since). They
 * play without indexing them (`messages.browse` + `messages.content`).
 *
 * Groups with topics (`messages.topics`) list their topics first: one topic
 * (`?topic=7`) or the whole group (`?topic=all`) opens the same audio list.
 */
export function ChannelMessagesPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { features, loaded } = useServerFeatures();
  const supported = features.has('messages.browse') && features.has('messages.content');
  const info = useChannelInfoQuery(id).data;
  const channelName = info?.name ?? '';

  // Servers that know about topics; a chat the server says isn't a forum
  // skips the request. Otherwise its topics tell: none means not a forum.
  const topicsSupported = supported && features.has('messages.topics') && info?.isForum !== false;
  const topicsQuery = useQuery({
    queryKey: ['messages', id, 'topics'],
    queryFn: async ({ signal }) => (await getV1Api()).messages.topics(id, signal),
    enabled: topicsSupported && !!id,
    retry: false
  });
  const topics = useMemo(() => topicsQuery.data ?? [], [topicsQuery.data]);
  const isForum = topicsSupported && topics.length > 0;

  const topicParam = searchParams.get('topic');
  const topicId = topicsSupported ? parseTopicId(topicParam) : undefined;
  const wholeGroup = topicsSupported && topicParam === WHOLE_GROUP;
  const topic = topicId ? topics.find((tp) => tp.id === topicId) : undefined;
  const topicListPath = `/channels/${id}/messages`;

  const openTopic = (value: number | typeof WHOLE_GROUP) => {
    const next = new URLSearchParams(searchParams);
    next.set('topic', String(value));
    setSearchParams(next);
  };

  if (!loaded || !supported) {
    return (
      <div className="flex flex-col h-full">
        <Header title={t('Chat audio')} subtitle={channelName || undefined} showBack backPath={`/channels/${id}`} />
        {!loaded ? (
          <LoadingScreen message={t('Loading...')} />
        ) : (
          <div className="flex flex-col items-center py-12 px-6 text-center text-slate-400">
            <MessageSquareText className="w-12 h-12 mb-4 opacity-50" aria-hidden />
            <p>{t('This server cannot play the chat history yet')}</p>
            <p className="text-sm mt-2">{t('Update TelegramFileManager to use this section.')}</p>
          </div>
        )}
      </div>
    );
  }

  // One topic: its title on top, back to the topic list
  if (topicId) {
    return (
      <ChatAudio
        key={`topic-${topicId}`}
        channelId={id}
        channelName={channelName}
        topicId={topicId}
        title={topic?.title ?? (topicsQuery.isPending ? '' : t('Topic'))}
        backPath={topicListPath}
      />
    );
  }

  if (wholeGroup) {
    return (
      <ChatAudio
        key="whole-group"
        channelId={id}
        channelName={channelName}
        title={t('All messages of the group')}
        backPath={topicListPath}
      />
    );
  }

  if (topicsSupported && topicsQuery.isPending) {
    return (
      <div className="flex flex-col h-full">
        <Header title={t('Chat audio')} subtitle={channelName || undefined} showBack backPath={`/channels/${id}`} />
        <LoadingScreen message={t('Loading...')} />
      </div>
    );
  }

  if (isForum) {
    return (
      <div className="flex flex-col h-full">
        <Header
          title={t('Chat audio')}
          subtitle={[channelName, t('{count} topics', { count: topics.length })].filter(Boolean).join(' · ')}
          showBack
          backPath={`/channels/${id}`}
        />
        <TopicList topics={topics} onOpen={openTopic} />
      </div>
    );
  }

  // Any other chat (or a server without topics): the whole history, as before
  return <ChatAudio key="chat" channelId={id} channelName={channelName} title={t('Chat audio')} backPath={`/channels/${id}`} />;
}

/** Year 1 (no message yet) and the like aren't worth showing. */
function hasDate(iso: string): boolean {
  const date = new Date(iso);
  return !Number.isNaN(date.getTime()) && date.getFullYear() > 1970;
}

/** First letter of a title (emoji included), "#" for "General". */
function topicInitial(topic: ApiChatTopicDto): string {
  if (topic.id === GENERAL_TOPIC_ID) return '#';
  return Array.from(topic.title.trim())[0]?.toUpperCase() ?? '#';
}

function TopicList({ topics, onOpen }: { topics: ApiChatTopicDto[]; onOpen: (topic: number | typeof WHOLE_GROUP) => void }) {
  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <p className="px-4 pt-3 pb-1 text-xs text-slate-500">{t('This group has topics: choose one to see its audio.')}</p>
      <ul aria-label={t('Topics')}>
        {topics.map((topic) => (
          <li key={topic.id}>
            <button
              onClick={() => onOpen(topic.id)}
              className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-800/60 transition-colors"
            >
              <span
                className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-white font-semibold"
                style={{ backgroundColor: topic.color }}
                aria-hidden
              >
                {topicInitial(topic)}
              </span>
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-white">{topic.title}</span>
                  {topic.isPinned && (
                    <span className="shrink-0 text-slate-400" title={t('Pinned topic')}>
                      <Pin className="w-3.5 h-3.5" aria-hidden />
                      <span className="sr-only">{t('Pinned topic')}</span>
                    </span>
                  )}
                  {topic.isClosed && (
                    <span className="shrink-0 text-slate-400" title={t('Closed topic')}>
                      <Lock className="w-3.5 h-3.5" aria-hidden />
                      <span className="sr-only">{t('Closed topic')}</span>
                    </span>
                  )}
                </span>
                {hasDate(topic.lastMessageDate) && (
                  <span className="block text-xs text-slate-400 truncate">
                    {t('Last activity: {when}', { when: formatRelativeTime(topic.lastMessageDate) })}
                  </span>
                )}
              </span>
              <ChevronRight className="w-4 h-4 shrink-0 text-slate-500" aria-hidden />
            </button>
          </li>
        ))}
        <li className="border-t border-slate-800">
          <button
            onClick={() => onOpen(WHOLE_GROUP)}
            className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-800/60 transition-colors"
          >
            <span className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center bg-slate-700 text-slate-200" aria-hidden>
              <MessagesSquare className="w-5 h-5" />
            </span>
            <span className="flex-1 min-w-0 truncate text-white">{t('All messages of the group')}</span>
            <ChevronRight className="w-4 h-4 shrink-0 text-slate-500" aria-hidden />
          </button>
        </li>
      </ul>
    </div>
  );
}

interface ChatAudioProps {
  channelId: string;
  channelName: string;
  /** Only this topic of a group with topics; the whole chat without it. */
  topicId?: number;
  title: string;
  backPath: string;
}

function ChatAudio({ channelId: id, channelName, topicId, title, backPath }: ChatAudioProps) {
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search.trim(), 500);
  const { play } = useAudioPlayer();

  const query = useInfiniteQuery({
    queryKey: ['messages', id, 'audio', topicId ?? WHOLE_GROUP, debounced],
    queryFn: async ({ pageParam, signal }) =>
      (await getV1Api()).messages.search(
        id,
        { kind: 'audio', q: debounced || undefined, offsetId: pageParam, limit: PAGE_SIZE, topicId },
        signal
      ),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last?.nextOffsetId ?? undefined,
    enabled: !!id
  });

  const messages = useMemo(
    () => (query.data?.pages ?? []).flatMap((p) => p?.items ?? []).filter((m) => m.hasMedia),
    [query.data]
  );
  const tracks = useMemo(() => messages.map((m) => messageToTrack(m, id, channelName)), [messages, id, channelName]);
  const total = query.data?.pages[0]?.total ?? 0;

  const playFrom = (index: number) => {
    if (tracks[index]) play(tracks[index], tracks, index);
  };

  return (
    <div className="flex flex-col h-full">
      <Header
        title={title}
        subtitle={channelName ? `${channelName}${total ? ` · ${t('{count} tracks', { count: total })}` : ''}` : undefined}
        showBack
        backPath={backPath}
      />

      <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-800">
        <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-800 border border-slate-700">
          <Search className="w-4 h-4 text-slate-400" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Search the chat...')}
            aria-label={t('Search the chat audio')}
            className="flex-1 bg-transparent text-white placeholder-slate-400 outline-none text-sm"
          />
        </div>
        {tracks.length > 0 && (
          <button onClick={() => playFrom(0)} className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-emerald-500 text-white text-sm">
            <Play className="w-4 h-4" fill="currentColor" aria-hidden />
            {t('Play all')}
          </button>
        )}
      </div>
      <p className="px-4 pt-2 text-xs text-slate-500">{t('Straight from Telegram, including what the index does not have yet.')}</p>

      {query.isPending ? (
        <LoadingScreen message={t('Loading...')} />
      ) : query.isError ? (
        <p className="px-4 py-12 text-center text-red-400" role="alert">{t('Could not read the chat history')}</p>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          <TrackList
            tracks={tracks}
            label={title || t('Chat audio')}
            onPlay={playFrom}
            emptyText={
              debounced
                ? t('No audio matches "{query}".', { query: debounced })
                : topicId
                  ? t('No audio in this topic')
                  : t('No audio in this chat')
            }
            renderMeta={(track, i) => {
              const m = messages[i];
              return [track.artist, m?.duration ? formatDuration(m.duration) : null, m ? formatDate(m.date) : null].filter(Boolean).join(' · ');
            }}
          />
          {query.hasNextPage && (
            <div className="shrink-0 flex justify-center py-3 border-t border-slate-800">
              <button
                onClick={() => query.fetchNextPage()}
                disabled={query.isFetchingNextPage}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-700 text-slate-200 text-sm disabled:opacity-60"
              >
                {query.isFetchingNextPage && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
                {t('Load more')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
