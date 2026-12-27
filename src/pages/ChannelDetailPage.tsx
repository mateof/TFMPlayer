import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, MessageSquareText, RefreshCw } from 'lucide-react';
import { FileBrowser, FILE_PAGE_SIZE, type FileSource, type QueueStartContext } from '@/components/files/FileBrowser';
import { RefreshChannelDialog } from '@/components/channels/RefreshChannelDialog';
import { ChannelInfoPanel } from '@/components/channels/ChannelInfoPanel';
import { RefreshProgressView } from '@/components/channels/RefreshProgressView';
import { channelsApi } from '@/services/api/channels.api';
import { channelRefreshService, useChannelRefreshStore } from '@/services/channelRefresh/ChannelRefreshService';
import { useChannelInfoQuery, useChannelStatsQuery } from '@/hooks/queries';
import { useServerFeatures } from '@/hooks/useServerFeatures';
import { createChannelTarget } from '@/services/files/fileManager';
import { usePlayerStore } from '@/stores/playerStore';
import { queryKeys } from '@/services/query/queryClient';
import { fileToTrack } from '@/utils/channelTracks';
import { withAudioDetails } from '@/services/audio/audioInfo';
import { collectChannelFolderTracks } from '@/utils/collectTracks';
import { t } from '@/i18n';

interface FolderBreadcrumb {
  id: string;
  name: string;
}

function parseBreadcrumbs(raw: string | null): FolderBreadcrumb[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(decodeURIComponent(raw));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function ChannelDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [showRefreshDialog, setShowRefreshDialog] = useState(false);

  const infoQuery = useChannelInfoQuery(id);
  const statsQuery = useChannelStatsQuery(id);
  const channel = infoQuery.data ?? null;
  const stats = statsQuery.data ?? null;
  const channelName = channel?.name ?? stats?.name ?? '';
  const refreshJob = useChannelRefreshStore((s) => (id ? s.jobs[id] : undefined));
  const { features } = useServerFeatures();
  // Manage mode needs the v1 file endpoints with media URLs
  const manager = useMemo(
    () => (id && features.has('files.content') ? createChannelTarget(id, features) : null),
    [id, features]
  );

  const currentFolderId = searchParams.get('folder') || '';
  const pathParam = searchParams.get('path');
  const folderPath = useMemo(() => parseBreadcrumbs(pathParam), [pathParam]);

  // A scan started elsewhere (web UI, another device): follow it too
  useEffect(() => {
    if (id && stats?.isRefreshing) channelRefreshService.track(id, channelName || stats.name);
  }, [id, stats?.isRefreshing, stats?.name, channelName]);

  // When a refresh of this channel finishes, reload what it may have added
  const refreshPhase = refreshJob?.phase;
  const prevPhaseRef = useRef(refreshPhase);
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = refreshPhase;
    if (id && prev === 'running' && refreshPhase && refreshPhase !== 'running') {
      queryClient.invalidateQueries({ queryKey: ['files', `channel:${id}`] });
      queryClient.invalidateQueries({ queryKey: queryKeys.channels.stats(id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.channels.info(id) });
    }
  }, [refreshPhase, id, queryClient]);

  const source = useMemo<FileSource>(() => ({
    key: `channel:${id}`,
    location: currentFolderId,
    fetchPage: (page, params) =>
      channelsApi.getFiles(parseInt(id!), currentFolderId || undefined, { page, ...params }),
    // Telegram's audio details (when already fetched for the rows) are the
    // starting title/artist/duration/cover of the queued track
    toTrack: (file) => withAudioDetails(fileToTrack(file, id!, channelName)),
    collectFolder: (file, onProgress) => collectChannelFolderTracks(id!, channelName, file.id, onProgress),
    folderDragItem: (file) => ({
      kind: 'channel-folder',
      channelId: id!,
      channelName,
      folderId: file.id,
      name: file.name
    }),
    cue: features.has('files.cue') ? { kind: 'channel', channelId: id!, channelName } : null,
    audioInfo: features.has('files.audioInfo') ? { channelId: id! } : null
  }), [id, currentFolderId, channelName, features]);

  const openFolder = (folder: FolderBreadcrumb) => {
    const params = new URLSearchParams(searchParams);
    params.set('folder', folder.id);
    // A folder found by a search opens with all its files, not filtered by the same text
    params.delete('search');
    params.set('path', encodeURIComponent(JSON.stringify([...folderPath, folder])));
    setSearchParams(params);
  };

  const navigateBreadcrumb = (index: number) => {
    const params = new URLSearchParams(searchParams);
    if (index === -1) {
      params.delete('folder');
      params.delete('path');
    } else {
      const newPath = folderPath.slice(0, index + 1);
      params.set('folder', newPath[newPath.length - 1].id);
      params.set('path', encodeURIComponent(JSON.stringify(newPath)));
    }
    setSearchParams(params);
  };

  // Register where the queue came from so the player can page in more tracks
  const registerQueueSource = ({ filters, nextPage, hasMore }: QueueStartContext) => {
    usePlayerStore.getState().setQueueSource({
      type: 'channel',
      channelId: id!,
      channelName,
      folderId: currentFolderId || undefined,
      filterMode: filters.filterMode,
      search: filters.debouncedSearch || undefined,
      sortBy: filters.sortBy,
      sortDesc: filters.sortDesc,
      nextPage,
      pageSize: FILE_PAGE_SIZE,
      hasMore
    });
  };

  const refreshRunning = refreshJob?.phase === 'running' || (!refreshJob && !!stats?.isRefreshing);

  return (
    <>
      <FileBrowser
        source={source}
        title={channelName || t('Channel')}
        subtitle={(total) => t('{count} files', { count: total }) + (stats ? ` · ${t('{size} indexed', { size: stats.totalSizeText })}` : '')}
        backPath="/channels"
        breadcrumbs={folderPath.map((f) => f.name)}
        onNavigateBreadcrumb={navigateBreadcrumb}
        onOpenFolder={(file) => openFolder({ id: file.id, name: file.name })}
        onQueueStarted={registerQueueSource}
        emptyHint={t('Try changing the filter or refreshing the channel')}
        manager={manager}
        headerActions={
          <>
          {/* Audio of the Telegram history, also what the index doesn't have */}
          {features.has('messages.browse') && features.has('messages.content') && (
            <Link
              to={`/channels/${id}/messages`}
              className="p-2 text-slate-400 hover:text-white transition-colors"
              aria-label={t('Chat audio')}
              title={t('Chat audio: straight from Telegram')}
            >
              <MessageSquareText className="w-5 h-5" aria-hidden />
            </Link>
          )}
          {/* Servers advertise the refresh; older ones only through the v1 stats */}
          {(features.has('channels.refresh') || stats?.canRefresh) && <button
            onClick={() => setShowRefreshDialog(true)}
            disabled={refreshRunning || !channelName}
            className="p-2 text-slate-400 hover:text-white transition-colors disabled:opacity-60"
            aria-label={refreshRunning ? t('Refreshing channel') : t('Refresh channel from Telegram')}
            title={refreshRunning ? t('Refreshing channel...') : t('Refresh channel from Telegram')}
          >
            <RefreshCw className={`w-5 h-5 ${refreshRunning ? 'animate-spin text-emerald-400' : ''}`} aria-hidden />
          </button>}
          </>
        }
        banner={
          refreshRunning ? (
            refreshJob?.progress !== undefined ? (
              <div className="lg:hidden px-4 py-2 bg-emerald-500/10 border-b border-slate-700">
                <RefreshProgressView job={refreshJob!} compact />
              </div>
            ) : (
              <div role="status" className="lg:hidden flex items-center gap-2 px-4 py-2 text-xs text-emerald-300 bg-emerald-500/10 border-b border-slate-700">
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                {t('Refreshing channel on the server. The list reloads when it finishes.')}
              </div>
            )
          ) : undefined
        }
        sidePanel={(filterControls) => (
          <ChannelInfoPanel
            channelId={id!}
            channel={channel}
            stats={stats}
            job={refreshJob}
            onRefresh={() => setShowRefreshDialog(true)}
          >
            {filterControls}
          </ChannelInfoPanel>
        )}
      />

      {showRefreshDialog && channelName && (
        <RefreshChannelDialog
          channelId={id!}
          channelName={channelName}
          stats={stats}
          onClose={() => setShowRefreshDialog(false)}
        />
      )}
    </>
  );
}
