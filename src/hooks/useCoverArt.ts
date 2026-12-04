import { useEffect, useState } from 'react';
import { cacheService } from '@/services/cache/CacheService';
import { audioMetadataService } from '@/services/audio/AudioMetadataService';
import { audioPlayer } from '@/services/audio/AudioPlayerService';
import { usePlayerStore } from '@/stores/playerStore';
import { thumbnailCover, urlCover } from '@/services/cover/thumbnailCover';

/**
 * Cover art of a track (null while unknown or when there is none): the one
 * stored with the download, else, for the track playing, the one embedded in
 * the head of the stream, else the thumbnail Telegram keeps for its message
 * (`files.thumbnails`). A cover the server announced with the track
 * (`coverUrl`, from `files.audioInfo`) shows at once while the stream is
 * read. The answer is tied to the id it was asked for, so a
 * slow read for the previous track never shows up on the next one.
 */
export function useCoverArt(fileId: string | undefined): string | null {
  const [cover, setCover] = useState<{ id: string; art: string | null } | null>(null);

  useEffect(() => {
    if (!fileId) return;
    let cancelled = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let fromStreamDone = false;

    const fromStream = async () => {
      const track = usePlayerStore.getState().currentTrack;
      if (cancelled || !track || track.fileId !== fileId) return;
      const meta = await audioMetadataService.getMetadata(track.fileId, track.streamUrl, track.fileSize);
      if (cancelled) return;
      // No embedded picture (or tags not readable): Telegram's thumbnail
      const art = meta?.coverArt ?? (await thumbnailCover(track));
      if (cancelled || !art) return;
      fromStreamDone = true;
      setCover({ id: fileId, art });
      audioPlayer.updateCoverArt(art);
    };

    // With the screen off the service doesn't parse files: retry once visible
    const onVisible = () => {
      if (!document.hidden) fromStream().catch(() => {});
    };

    // Telegram's cover of the playing track, known before reading the file
    const fromUrl = async () => {
      const track = usePlayerStore.getState().currentTrack;
      if (cancelled || !track || track.fileId !== fileId || !track.coverUrl) return;
      const art = await urlCover(track);
      // The embedded picture wins if it arrived first
      if (cancelled || !art || fromStreamDone) return;
      setCover({ id: fileId, art });
      audioPlayer.updateCoverArt(art);
    };

    cacheService.getCoverArt(fileId)
      .then((art) => {
        if (cancelled) return;
        setCover({ id: fileId, art: art || null });
        if (art) return;
        fromUrl().catch(() => {});
        // Let playback start first
        timeout = setTimeout(() => fromStream().catch(() => {}), 500);
        document.addEventListener('visibilitychange', onVisible);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [fileId]);

  return cover && cover.id === fileId ? cover.art : null;
}
