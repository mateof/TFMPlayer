import Dexie, { type Table } from 'dexie';
import { log } from '@/utils/logger';

// Database entity types
export interface ServerConfigEntity {
  id?: number;
  host: string;
  port: number;
  apiKey: string;
  useHttps: boolean;
  lastConnected?: Date;
}

export interface CachedTrackEntity {
  id: string;
  channelId?: string;
  channelName?: string;
  fileName: string;
  fileSize: number;
  duration?: number;
  title?: string;
  artist?: string;
  album?: string;
  streamUrl?: string;
  cachedAt: Date;
  lastPlayedAt?: Date;
  blob: Blob;
  coverArt?: string; // Base64 data URL for album art
  metadataExtracted?: boolean; // Flag to indicate metadata has been analyzed
  autoCached?: boolean; // Cached automatically while streaming (evictable), vs manual download
  // What the stored blob actually is, read back from the file itself rather
  // than from what we asked the server for (e.g. 'AAC', 'MP3') plus its
  // bitrate in kbps. Makes a failed transcode visible instead of silent.
  audioFormat?: string;
  audioBitrate?: number;
  // ReplayGain from the tags (dB, and the linear peak), for volume levelling
  replayGainDb?: number;
  replayGainPeak?: number;
}

export interface OfflinePlaylistEntity {
  id: string;
  name: string;
  description?: string;
  trackCount: number;
  tracksJson: string;
  savedAt: Date;
  autoSync: boolean;
  lastSyncedAt?: Date;
}

export interface DownloadQueueEntity {
  id?: number;
  trackId: string;
  streamUrl: string;
  fileName: string;
  // Path within the server's local directory (local files only); needed to
  // request a transcoded copy. Not indexed, so no schema bump required.
  filePath?: string;
  channelId: string;
  channelName: string;
  fileSize: number;
  status: 'pending' | 'downloading' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  errorMessage?: string;
  addedAt: Date;
  completedAt?: Date;
}

export interface PlayHistoryEntity {
  id?: number;
  trackId: string;
  channelId: string;
  fileName: string;
  playedAt: Date;
  // Whole track, so history can be replayed without the server (v5)
  trackJson?: string;
}

// Rule-based playlist evaluated on the device (v5)
export interface SmartPlaylistEntity {
  id: string;
  name: string;
  rulesJson: string;
  createdAt: Date;
  updatedAt: Date;
}

// Generic cache of API responses (playlist details, channel lists...) so every
// screen can render instantly from the last known data while offline
export interface ApiCacheEntity {
  key: string;
  json: string;
  cachedAt: Date;
}

// Cached playlists list (for offline access to all playlists)
export interface CachedPlaylistEntity {
  id: string;
  name: string;
  description?: string;
  trackCount: number;
  dateCreated: string;
  dateModified: string;
  cachedAt: Date;
}

// Listening progress of an audiobook as this device last knew it (v6).
// `dirty` = 1 until the server has it: the queue flushed when back online.
export interface AudiobookProgressEntity {
  bookId: string;
  positionMs: number;
  durationMs: number;
  speed?: number;
  finished?: boolean;
  /** Epoch ms of the change on this device. */
  updatedAt: number;
  dirty: 0 | 1;
}

class TFMAudioDatabase extends Dexie {
  serverConfig!: Table<ServerConfigEntity>;
  cachedTracks!: Table<CachedTrackEntity>;
  offlinePlaylists!: Table<OfflinePlaylistEntity>;
  downloadQueue!: Table<DownloadQueueEntity>;
  playHistory!: Table<PlayHistoryEntity>;
  cachedPlaylists!: Table<CachedPlaylistEntity>;
  apiCache!: Table<ApiCacheEntity>;
  smartPlaylists!: Table<SmartPlaylistEntity>;
  audiobookProgress!: Table<AudiobookProgressEntity>;

  constructor() {
    super('TFMAudioDB');

    this.version(1).stores({
      serverConfig: '++id',
      cachedTracks: 'id, channelId, cachedAt, lastPlayedAt',
      offlinePlaylists: 'id, autoSync',
      downloadQueue: '++id, trackId, status, addedAt',
      playHistory: '++id, trackId, playedAt'
    });

    // Version 2: Add cached playlists table
    this.version(2).stores({
      serverConfig: '++id',
      cachedTracks: 'id, channelId, cachedAt, lastPlayedAt',
      offlinePlaylists: 'id, autoSync',
      downloadQueue: '++id, trackId, status, addedAt',
      playHistory: '++id, trackId, playedAt',
      cachedPlaylists: 'id, cachedAt'
    });

    // Version 3: Add coverArt field to cachedTracks (no index change needed)
    this.version(3).stores({
      serverConfig: '++id',
      cachedTracks: 'id, channelId, cachedAt, lastPlayedAt',
      offlinePlaylists: 'id, autoSync',
      downloadQueue: '++id, trackId, status, addedAt',
      playHistory: '++id, trackId, playedAt',
      cachedPlaylists: 'id, cachedAt'
    });

    // Version 4: Generic API response cache for offline-first screens
    this.version(4).stores({
      serverConfig: '++id',
      cachedTracks: 'id, channelId, cachedAt, lastPlayedAt',
      offlinePlaylists: 'id, autoSync',
      downloadQueue: '++id, trackId, status, addedAt',
      playHistory: '++id, trackId, playedAt',
      cachedPlaylists: 'id, cachedAt',
      apiCache: 'key'
    });

    // Version 5: smart playlists (play history gains trackJson, no index change)
    this.version(5).stores({
      serverConfig: '++id',
      cachedTracks: 'id, channelId, cachedAt, lastPlayedAt',
      offlinePlaylists: 'id, autoSync',
      downloadQueue: '++id, trackId, status, addedAt',
      playHistory: '++id, trackId, playedAt',
      cachedPlaylists: 'id, cachedAt',
      apiCache: 'key',
      smartPlaylists: 'id, updatedAt'
    });

    // Version 6: audiobook progress kept on the device and queued for the server
    this.version(6).stores({
      serverConfig: '++id',
      cachedTracks: 'id, channelId, cachedAt, lastPlayedAt',
      offlinePlaylists: 'id, autoSync',
      downloadQueue: '++id, trackId, status, addedAt',
      playHistory: '++id, trackId, playedAt',
      cachedPlaylists: 'id, cachedAt',
      apiCache: 'key',
      smartPlaylists: 'id, updatedAt',
      audiobookProgress: 'bookId, dirty'
    });
  }
}

export const db = new TFMAudioDatabase();

// Helper functions
export async function getServerConfig(): Promise<ServerConfigEntity | undefined> {
  const configs = await db.serverConfig.toArray();
  return configs[0];
}

export async function saveServerConfig(config: Omit<ServerConfigEntity, 'id'>): Promise<void> {
  await db.serverConfig.clear();
  await db.serverConfig.add({
    ...config,
    lastConnected: new Date()
  });
}

export async function isServerConfigured(): Promise<boolean> {
  const count = await db.serverConfig.count();
  return count > 0;
}

export async function clearServerConfig(): Promise<void> {
  await db.serverConfig.clear();
}

// Offline playlist helpers
export async function saveOfflinePlaylist(
  id: string,
  name: string,
  description: string | undefined,
  tracks: unknown[],
  autoSync: boolean = true
): Promise<void> {
  await db.offlinePlaylists.put({
    id,
    name,
    description,
    trackCount: tracks.length,
    tracksJson: JSON.stringify(tracks),
    savedAt: new Date(),
    autoSync,
    lastSyncedAt: new Date()
  });
}

export async function getOfflinePlaylist(id: string): Promise<OfflinePlaylistEntity | undefined> {
  return db.offlinePlaylists.get(id);
}

export async function getAllOfflinePlaylists(): Promise<OfflinePlaylistEntity[]> {
  return db.offlinePlaylists.toArray();
}

export async function deleteOfflinePlaylist(id: string): Promise<void> {
  await db.offlinePlaylists.delete(id);
}

export async function isPlaylistOffline(id: string): Promise<boolean> {
  const playlist = await db.offlinePlaylists.get(id);
  return !!playlist;
}

// Cached playlists helpers (for offline list view)
export async function saveCachedPlaylists(playlists: Array<{
  id: string;
  name: string;
  description?: string;
  trackCount: number;
  dateCreated: string;
  dateModified: string;
}>): Promise<void> {
  const cachedAt = new Date();
  await db.cachedPlaylists.clear();
  await db.cachedPlaylists.bulkPut(
    playlists.map(p => ({ ...p, cachedAt }))
  );
}

export async function getCachedPlaylists(): Promise<CachedPlaylistEntity[]> {
  return db.cachedPlaylists.toArray();
}

export async function updateCachedPlaylist(playlist: {
  id: string;
  name: string;
  description?: string;
  trackCount: number;
  dateCreated: string;
  dateModified: string;
}): Promise<void> {
  await db.cachedPlaylists.put({ ...playlist, cachedAt: new Date() });
}

export async function deleteCachedPlaylist(id: string): Promise<void> {
  await db.cachedPlaylists.delete(id);
}

// Ask the browser to mark this origin's storage as persistent. Without it
// Android treats IndexedDB as "best effort" and may evict every downloaded
// track under storage pressure. Granted silently for installed PWAs.
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  try {
    if (await navigator.storage.persisted()) return true;
    const granted = await navigator.storage.persist();
    log.debug(`Persistent storage ${granted ? 'granted' : 'denied'}`);
    return granted;
  } catch {
    return false;
  }
}

// Bytes currently used and available for this origin (undefined if unknown)
export async function getStorageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (!navigator.storage?.estimate) return null;
  try {
    const { usage, quota } = await navigator.storage.estimate();
    return { usage: usage ?? 0, quota: quota ?? 0 };
  } catch {
    return null;
  }
}

// Generic API cache helpers
export async function setApiCache(key: string, data: unknown): Promise<void> {
  await db.apiCache.put({ key, json: JSON.stringify(data), cachedAt: new Date() });
}

export async function getApiCache<T>(key: string): Promise<T | undefined> {
  const entry = await db.apiCache.get(key);
  if (!entry) return undefined;
  try {
    return JSON.parse(entry.json) as T;
  } catch {
    return undefined;
  }
}

export async function deleteApiCache(key: string): Promise<void> {
  await db.apiCache.delete(key);
}

