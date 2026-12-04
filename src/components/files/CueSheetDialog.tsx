import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Disc3, ListEnd, Play, X } from 'lucide-react';
import { Spinner } from '@/components/common/Spinner';
import { useDialog } from '@/hooks/useDialog';
import { useAudioPlayer } from '@/hooks/useAudioPlayer';
import { useUiStore } from '@/stores/uiStore';
import { trackUid } from '@/services/player/playerTrack';
import {
  cueAlbumTitle, cueToTracks, cueTrackDuration, cueTrackTitle, loadCueSheet, type CueSource
} from '@/services/cue/cueSheets';
import { formatDuration } from '@/utils/format';
import type { ChannelFile, Track } from '@/types/models';
import { t } from '@/i18n';

interface CueSheetDialogProps {
  file: ChannelFile;
  source: CueSource;
  onClose: () => void;
}

const sourceKey = (source: CueSource) =>
  source.kind === 'local' ? 'local' : `${source.channelId}:${source.collectionId ?? ''}`;

/**
 * A cue sheet shown as an album: its tracks (slices of one or more audio
 * files) with play all, play from a track and add to the queue. Tracks whose
 * audio file is not next to the sheet are listed but cannot be played.
 * (Playlists keep whole files, so cue tracks are not offered for them.)
 */
export function CueSheetDialog({ file, source, onClose }: CueSheetDialogProps) {
  const dialogProps = useDialog(onClose, 'cue-sheet-title');
  const { play, addToQueue, addMultipleToQueue, currentTrack } = useAudioPlayer();
  const addToast = useUiStore((s) => s.addToast);

  const query = useQuery({
    queryKey: ['cue-sheet', sourceKey(source), file.id],
    queryFn: ({ signal }) => loadCueSheet(source, file, signal),
    staleTime: 5 * 60_000,
    retry: false
  });
  const sheet = query.data;
  const tracks = useMemo<(Track | null)[]>(() => (sheet ? cueToTracks(sheet, source) : []), [sheet, source]);
  const playable = useMemo(() => tracks.filter((tr): tr is Track => tr !== null), [tracks]);
  const currentUid = currentTrack ? trackUid(currentTrack) : null;

  const playFrom = (track: Track) => {
    const index = playable.indexOf(track);
    if (index < 0) return;
    void play(track, playable, index);
    onClose();
  };

  const queueAll = () => {
    void addMultipleToQueue(playable);
    addToast(t('{count} track(s) added to the queue', { count: playable.length }), 'success');
  };

  const meta = sheet ? [sheet.performer, sheet.date, sheet.genre].filter(Boolean).join(' · ') : '';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      <div
        {...dialogProps}
        className="relative w-full max-w-lg bg-slate-800 rounded-t-2xl sm:rounded-2xl max-h-[85vh] flex flex-col overflow-hidden outline-none"
      >
        <div className="flex items-start gap-3 p-4 border-b border-slate-700">
          <div className="w-12 h-12 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0" aria-hidden>
            <Disc3 className="w-6 h-6" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 id="cue-sheet-title" className="text-lg font-bold text-white truncate" title={file.name}>
              {sheet ? cueAlbumTitle(sheet) : file.name.replace(/\.cue$/i, '')}
            </h2>
            <p className="text-xs text-slate-400 truncate">
              {meta || t('Cue sheet')}
              {sheet ? ` · ${t('{count} tracks', { count: sheet.tracks.length })}` : ''}
            </p>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-white transition-colors" aria-label={t('Close')}>
            <X className="w-5 h-5" aria-hidden />
          </button>
        </div>

        {query.isPending ? (
          <div className="flex items-center justify-center py-10">
            <Spinner />
          </div>
        ) : query.isError || !sheet ? (
          <p className="px-6 py-10 text-center text-red-400" role="alert">{t('Could not read the cue sheet')}</p>
        ) : (
          <>
            <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-700">
              <button
                onClick={() => playable[0] && playFrom(playable[0])}
                disabled={playable.length === 0}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-500 text-white rounded-lg text-sm font-medium disabled:opacity-50"
              >
                <Play className="w-4 h-4" fill="currentColor" aria-hidden />
                {t('Play All')}
              </button>
              <button
                onClick={queueAll}
                disabled={playable.length === 0}
                className="flex items-center gap-2 px-3 py-2 bg-slate-700 text-slate-200 rounded-lg text-sm hover:bg-slate-600 disabled:opacity-50"
              >
                <ListEnd className="w-4 h-4" aria-hidden />
                {t('Add to queue')}
              </button>
            </div>

            {sheet.missingFiles.length > 0 && (
              <div className="mx-4 mt-3 flex gap-2 p-3 rounded-lg bg-amber-500/10 text-xs text-amber-300" role="status">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
                <span>{t('Audio files not found next to the cue sheet: {files}', { files: sheet.missingFiles.join(', ') })}</span>
              </div>
            )}

            <ul className="flex-1 overflow-y-auto py-2" aria-label={t('Tracks of {name}', { name: cueAlbumTitle(sheet) })}>
              {sheet.tracks.map((cue, index) => {
                const track = tracks[index];
                const duration = cueTrackDuration(cue);
                const isCurrent = !!track && trackUid(track) === currentUid;
                return (
                  <li key={`${cue.number}-${index}`} className="flex items-center">
                    <button
                      onClick={() => track && playFrom(track)}
                      disabled={!track}
                      title={track ? undefined : t('Audio file not found: {name}', { name: cue.fileName })}
                      aria-current={isCurrent ? 'true' : undefined}
                      className={`flex-1 min-w-0 flex items-center gap-3 pl-4 pr-2 py-2.5 text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                        isCurrent ? 'bg-emerald-500/15' : 'hover:bg-slate-700/60'
                      }`}
                    >
                      <span className={`w-6 shrink-0 text-right text-sm tabular-nums ${isCurrent ? 'text-emerald-400' : 'text-slate-500'}`}>
                        {cue.number}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className={`block text-sm truncate ${isCurrent ? 'text-emerald-400' : 'text-white'}`}>{cueTrackTitle(cue)}</span>
                        {(cue.performer || sheet.performer) && (
                          <span className="block text-xs text-slate-400 truncate">{cue.performer || sheet.performer}</span>
                        )}
                      </span>
                      {duration !== undefined && (
                        <span className="text-xs text-slate-400 tabular-nums shrink-0">{formatDuration(duration)}</span>
                      )}
                    </button>
                    <button
                      onClick={() => {
                        if (!track) return;
                        void addToQueue(track);
                        addToast(t('Added to queue'), 'success');
                      }}
                      disabled={!track}
                      className="p-2 mr-2 text-slate-500 hover:text-emerald-400 transition-colors disabled:opacity-40"
                      aria-label={t('Add {name} to the queue', { name: cueTrackTitle(cue) })}
                      title={t('Add to queue')}
                    >
                      <ListEnd className="w-5 h-5" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
