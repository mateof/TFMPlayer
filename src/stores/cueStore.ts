import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const HOT_CUES = 8;
/** Tracks remembered: the oldest ones are forgotten. */
const MAX_TRACKS = 300;

export interface TrackCues {
  /** Where the CUE key goes back to, in seconds. */
  main: number;
  hot: (number | null)[];
}

const NO_CUES: TrackCues = { main: 0, hot: Array(HOT_CUES).fill(null) };

interface CueState {
  /** By file id, the last one changed at the end. */
  tracks: Record<string, TrackCues>;
  setMain: (fileId: string, seconds: number) => void;
  setHot: (fileId: string, pad: number, seconds: number | null) => void;
}

function withCues(tracks: Record<string, TrackCues>, fileId: string, cues: TrackCues) {
  const others = Object.entries(tracks).filter(([id]) => id !== fileId).slice(-(MAX_TRACKS - 1));
  return { tracks: Object.fromEntries([...others, [fileId, cues]]) };
}

/** Cue points of the DJ decks, kept on this device. */
export const useCueStore = create<CueState>()(
  persist(
    (set) => ({
      tracks: {},
      setMain: (fileId, seconds) => set((s) => withCues(s.tracks, fileId, { ...cuesOf(s, fileId), main: seconds })),
      setHot: (fileId, pad, seconds) => set((s) => {
        const cues = cuesOf(s, fileId);
        return withCues(s.tracks, fileId, { ...cues, hot: cues.hot.map((c, i) => (i === pad ? seconds : c)) });
      })
    }),
    { name: 'tfm-dj-cues' }
  )
);

export function cuesOf(state: Pick<CueState, 'tracks'>, fileId: string): TrackCues {
  return state.tracks[fileId] ?? NO_CUES;
}
