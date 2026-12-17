// Server configuration
export interface ServerConfig {
  id?: number;
  host: string;
  port: number;
  apiKey: string;
  useHttps: boolean;
  lastConnected?: Date;
}

// Channel models
export interface Channel {
  id: number;
  name: string;
  imageUrl: string;
  isOwner: boolean;
  canPost: boolean;
  isFavorite: boolean;
  type: 'channel' | 'group' | 'chat';
  fileCount: number;
  /** A group with topics (forum); missing on older servers. */
  isForum?: boolean;
}

export interface ChannelDetail extends Channel {
  totalSize: number;
  lastRefreshed?: Date;
  audioCount: number;
  videoCount: number;
  documentCount: number;
}

export interface ChannelFolder {
  id: number;
  title: string;
  iconEmoji: string;
  channelCount: number;
  channels: Channel[];
}

// File models
export interface ChannelFile {
  id: string;
  name: string;
  path: string;
  parentId: string;
  size: number;
  type: string;
  category: FileCategory;
  dateCreated: string;
  dateModified: string;
  messageId?: number;
  isFile: boolean;
  hasChildren: boolean;
  streamUrl?: string;
  downloadUrl?: string;
  thumbnailUrl?: string;
  // Only on entries listed through the v1 API (Manage mode)
  sizeText?: string;
  isSplit?: boolean;
  md5Hash?: string | null;
  xxHash?: string | null;
  /** v1 URL of the bytes for inline viewing (needs `?apiKey=`). */
  contentUrl?: string;
  /** Same bytes as a download (needs `?apiKey=`). */
  contentDownloadUrl?: string;
  /** Audio/video: what to give a media element (needs `?apiKey=`). */
  playbackUrl?: string;
  /** Folder path the entry lives in (v1 `path`, ends with `/`). */
  folderPath?: string;
}

/** Categories reported by the server; the v1 API adds Archive/Application/Other. */
export type FileCategory = 'Audio' | 'Video' | 'Document' | 'Photo' | 'Folder' | 'Archive' | 'Application' | 'Other';

// Track model
export interface Track {
  fileId: string;
  messageId?: number;
  channelId: string;
  channelName: string;
  fileName: string;
  filePath: string;
  fileType: string;
  fileSize: number;
  order: number;
  dateAdded: string;
  isLocalFile: boolean;
  directUrl?: string;
  streamUrl: string;
  duration?: number;
  title?: string;
  artist?: string;
  album?: string;
  /**
   * Cover served by the server without reading the file (the Telegram
   * thumbnail of the audio message, from `files.audioInfo`). Needs the API key.
   */
  coverUrl?: string;
  /**
   * Cue sheet track: only this slice of the file is the track. The file
   * fields (fileId, streamUrl, size...) still describe the whole file, so the
   * cache and downloads are shared by every track of it.
   */
  clip?: TrackClip;
  /**
   * Audio file of an audiobook: the queue holds the book's files in order
   * and the audiobook session maps the player position to the book timeline.
   * Those tracks stay out of resume points, history and favourites (the
   * book keeps its own progress on the server).
   */
  audiobook?: TrackAudiobook;
}

export interface TrackAudiobook {
  bookId: string;
  /** Index of this file in the book. */
  index: number;
  /** Where this file starts on the book timeline (ms). */
  startMs: number;
}

/** A slice of an audio file described by a cue sheet. */
export interface TrackClip {
  /** Seconds into the file where the track starts. */
  start: number;
  /** Seconds where it ends; null plays to the end of the file. */
  end: number | null;
  /** Id of the cue sheet (entry id, or local path). */
  cueId: string;
  /** Track number in the sheet. */
  number: number;
}

// Playlist models
export interface Playlist {
  id: string;
  name: string;
  description?: string;
  trackCount: number;
  dateCreated: string;
  dateModified: string;
}

export interface PlaylistDetail extends Playlist {
  tracks: Track[];
}

// Audio info
export interface AudioInfo {
  fileName: string;
  fileSize: number;
  mimeType: string;
  duration?: number;
  bitrate?: number;
  title?: string;
  artist?: string;
  album?: string;
  supportsStreaming: boolean;
}

// Player types
export type RepeatMode = 'none' | 'all' | 'one';

export type PlaybackState =
  | 'stopped'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'error';

// Download types
export type DownloadStatus = 'pending' | 'downloading' | 'completed' | 'failed' | 'cancelled';

export interface DownloadItem {
  id?: number;
  trackId: string;
  fileName: string;
  channelId: string;
  channelName: string;
  streamUrl: string;
  fileSize: number;
  status: DownloadStatus;
  progress: number;
  errorMessage?: string;
  addedAt: Date;
  completedAt?: Date;
}

// Cached track
export interface CachedTrack {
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
  autoCached?: boolean;
}

// Offline playlist
export interface OfflinePlaylist {
  id: string;
  name: string;
  description?: string;
  trackCount: number;
  tracksJson: string;
  savedAt: Date;
  autoSync: boolean;
  lastSyncedAt?: Date;
}

// API response wrapper
export interface ApiResult<T> {
  success: boolean;
  data: T;
  message?: string;
  totalCount?: number;
  page?: number;
  pageSize?: number;
}

// Request types
export interface CreatePlaylistRequest {
  name: string;
  description?: string;
}

export interface UpdatePlaylistRequest {
  name: string;
  description?: string;
}

export interface AddTrackRequest {
  fileId: string;
  channelId: string;
  channelName?: string;
  fileName: string;
  fileType?: string;
  directUrl?: string;
  fileSize: number;
  streamUrl: string;
  isLocalFile?: boolean;
  filePath?: string;
}

// Channel statistics from the v1 API (GET /api/v1/channels/{id})
export interface ChannelStats {
  id: number;
  name: string;
  type: 'channel' | 'group' | 'chat';
  isOwner: boolean;
  isFavorite: boolean;
  hasDatabase: boolean;
  fileCount: number;
  folderCount: number;
  totalSize: number;
  totalSizeText: string;
  audioCount: number;
  videoCount: number;
  photoCount: number;
  documentCount: number;
  isRefreshing: boolean;
  canRefresh: boolean;
}

// Media types the channel index refresh can pick up. Audio is always
// included from this app, the rest are opt-in.
export interface ChannelRefreshOptions {
  includeVideo: boolean;
  includeDocuments: boolean;
  includePhotos: boolean;
  force: boolean;
}

// What the last finished refresh indexed (GET /api/v1/channels/{id}/refresh/result)
export interface ChannelRefreshResult {
  channelId: string;
  startedAt: string;
  finishedAt: string;
  failed: boolean;
  photos: number;
  videos: number;
  audios: number;
  documents: number;
  total: number;
  /** The scan was cancelled; the counts are what got indexed before stopping. */
  canceled?: boolean;
}

// Live progress of a running refresh (GET /api/v1/channels/{id}/refresh/progress)
export interface ChannelRefreshProgress {
  running: boolean;
  phase: 'searching' | 'indexing' | 'done';
  startedAt: string;
  filters: { type: 'documents' | 'audio' | 'video' | 'photos'; fetched: number; total: number | null; done: boolean }[];
  newFiles: number;
  indexed: number;
  cancelRequested: boolean;
}
