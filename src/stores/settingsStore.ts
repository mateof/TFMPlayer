import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { AccentId, BackgroundId } from '@/theme/themes';
import { DEFAULT_SKIN, type SkinId } from '@/components/player/skins/skins';

// Web Audio DSP chain settings ("sound enhancement")
export interface SoundEnhancementSettings {
  enabled: boolean;
  preset: string; // preset key or 'custom'
  eqGains: number[]; // 10 bands, dB (-12..12)
  bassBoost: number; // extra low-shelf gain, dB (0..10)
  stereoWidth: number; // extra stereo width, % (0..100)
  loudness: boolean; // compressor-based volume leveling
}

export const DEFAULT_SOUND_SETTINGS: SoundEnhancementSettings = {
  enabled: false,
  preset: 'flat',
  eqGains: Array(10).fill(0),
  bassBoost: 0,
  stereoWidth: 0,
  loudness: false
};

interface SettingsState {
  isConfigured: boolean;
  serverHost: string;
  serverPort: number;
  useHttps: boolean;
  autoCacheEnabled: boolean; // Cache streamed tracks in the background
  maxCacheSizeMB: number; // 0 = unlimited
  sound: SoundEnhancementSettings;
  downloadFormat: 'original' | 'mp3' | 'aac'; // Format for offline downloads
  downloadBitrate: number; // kbps, used when downloadFormat != original
  skipButtonsEnabled: boolean; // Show ±N seconds skip buttons in the player
  skipBackSeconds: number;
  skipForwardSeconds: number;
  crossfadeSeconds: number; // 0 = gapless changeover without fade
  autoCleanDays: number; // Remove downloads not played for N days (0 = never)
  debugLogging: boolean; // Verbose console output (support/debugging)
  accent: AccentId; // Accent colour theme
  background: BackgroundId; // Background theme (dark variants or light)
  dynamicColor: boolean; // Accent follows the playing track's cover
  ambientBackground: boolean; // Blurred cover behind the player
  playerSkin: SkinId; // Look of the artwork in the full player
  showRemaining: boolean; // The clock of the portable CD player counts down
  reduceMotion: boolean; // Turn off animations and transitions
  serverNotifications: boolean; // Show the server's notifications as toasts (events hub)
  playbackRate: number; // 0.5..3, applied to every track
  resumeLongTracks: boolean; // Remember where long audio (podcasts, audiobooks) was left
  replayGain: boolean; // Level the volume of tracks with ReplayGain tags
  syncPlayerData: boolean; // Favourite tracks, history and resume points on the server (player.sync)

  setConfigured: (configured: boolean) => void;
  setServerInfo: (host: string, port: number, useHttps: boolean) => void;
  setAutoCacheEnabled: (enabled: boolean) => void;
  setMaxCacheSizeMB: (sizeMB: number) => void;
  setSound: (partial: Partial<SoundEnhancementSettings>) => void;
  setDownloadFormat: (format: 'original' | 'mp3' | 'aac') => void;
  setDownloadBitrate: (bitrate: number) => void;
  setSkipButtonsEnabled: (enabled: boolean) => void;
  setSkipBackSeconds: (seconds: number) => void;
  setSkipForwardSeconds: (seconds: number) => void;
  setCrossfadeSeconds: (seconds: number) => void;
  setAutoCleanDays: (days: number) => void;
  setDebugLogging: (enabled: boolean) => void;
  setPlayback: (partial: Partial<Pick<SettingsState, 'serverNotifications' | 'playbackRate' | 'resumeLongTracks' | 'replayGain' | 'syncPlayerData'>>) => void;
  setAppearance: (partial: Partial<Pick<SettingsState, 'accent' | 'background' | 'dynamicColor' | 'ambientBackground' | 'reduceMotion' | 'playerSkin' | 'showRemaining'>>) => void;
  clearSettings: () => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      isConfigured: false,
      serverHost: '',
      serverPort: 5000,
      useHttps: false,
      autoCacheEnabled: true,
      maxCacheSizeMB: 2048,
      sound: DEFAULT_SOUND_SETTINGS,
      downloadFormat: 'original',
      downloadBitrate: 192,
      skipButtonsEnabled: false,
      skipBackSeconds: 10,
      skipForwardSeconds: 30,
      crossfadeSeconds: 0,
      autoCleanDays: 0,
      debugLogging: false,
      accent: 'emerald',
      background: 'slate',
      dynamicColor: false,
      ambientBackground: true,
      reduceMotion: false,
      playerSkin: DEFAULT_SKIN,
      showRemaining: false,
      serverNotifications: true,
      playbackRate: 1,
      resumeLongTracks: true,
      replayGain: false,
      syncPlayerData: true,

      setConfigured: (configured) => set({ isConfigured: configured }),
      setServerInfo: (host, port, useHttps) =>
        set({ serverHost: host, serverPort: port, useHttps, isConfigured: true }),
      setAutoCacheEnabled: (enabled) => set({ autoCacheEnabled: enabled }),
      setMaxCacheSizeMB: (sizeMB) => set({ maxCacheSizeMB: sizeMB }),
      setSound: (partial) => set((s) => ({ sound: { ...s.sound, ...partial } })),
      setDownloadFormat: (format) => set({ downloadFormat: format }),
      setDownloadBitrate: (bitrate) => set({ downloadBitrate: bitrate }),
      setSkipButtonsEnabled: (enabled) => set({ skipButtonsEnabled: enabled }),
      setSkipBackSeconds: (seconds) => set({ skipBackSeconds: seconds }),
      setSkipForwardSeconds: (seconds) => set({ skipForwardSeconds: seconds }),
      setCrossfadeSeconds: (seconds) => set({ crossfadeSeconds: Math.max(0, Math.min(12, seconds)) }),
      setAutoCleanDays: (days) => set({ autoCleanDays: Math.max(0, days) }),
      setDebugLogging: (enabled) => set({ debugLogging: enabled }),
      setPlayback: (partial) =>
        set(partial.playbackRate !== undefined
          ? { ...partial, playbackRate: Math.max(0.5, Math.min(3, partial.playbackRate)) }
          : partial),
      setAppearance: (partial) => set(partial),
      clearSettings: () =>
        set({ isConfigured: false, serverHost: '', serverPort: 5000, useHttps: false })
    }),
    {
      name: 'tfm-settings-storage',
      storage: createJSONStorage(() => localStorage)
    }
  )
);
