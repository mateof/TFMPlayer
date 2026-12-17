// Telegram message history of a chat (`messages.browse`), read straight from
// Telegram: works for channels that were never indexed.
import type { HttpClient } from '../http';

export interface ApiChannelMessageDto {
  id: number;
  /** ISO date. */
  date: string;
  text?: string | null;
  hasMedia: boolean;
  mediaType?: 'photo' | 'video' | 'audio' | 'document' | null;
  fileName?: string | null;
  fileSize?: number | null;
  mimeType?: string | null;
  from?: string | null;
  /** Seconds (audio and video). */
  duration?: number | null;
  /** Song tags, when Telegram has them. */
  title?: string | null;
  performer?: string | null;
}

export interface ApiMessageSearchDto {
  items: ApiChannelMessageDto[];
  total: number;
  /** Pass as `offsetId` for the next (older) page; null at the end. */
  nextOffsetId: number | null;
}

/** A topic of a group with topics (forum), `messages.topics`. */
export interface ApiChatTopicDto {
  /** What `topicId` takes. "General" is 1. */
  id: number;
  title: string;
  /** Colour of its icon, `#rrggbb`. */
  color: string;
  /** ISO date of its latest message. */
  lastMessageDate: string;
  isPinned: boolean;
  /** Only the administrators of the group may write. */
  isClosed: boolean;
}

/** The id of the "General" topic of every group with topics. */
export const GENERAL_TOPIC_ID = 1;

export type MessageKind = 'media' | 'photos' | 'videos' | 'documents' | 'audio' | 'voice' | 'gifs' | 'links';

const enc = encodeURIComponent;

export function createMessagesApi(http: HttpClient) {
  return {
    /** GET /api/v1/channels/{id}/messages/search (newest first). */
    /** In a group with topics, `topicId` reads only that topic (the whole group without it). */
    search: (
      channelId: string,
      query: { q?: string; kind?: MessageKind; offsetId?: number; limit?: number; topicId?: number },
      signal?: AbortSignal
    ) => http.get<ApiMessageSearchDto>(`/api/v1/channels/${enc(channelId)}/messages/search`, { query: { ...query }, signal }),
    /** GET /api/v1/channels/{id}/messages/counts (only `topicId` when given). */
    counts: (channelId: string, topicId?: number, signal?: AbortSignal) =>
      http.get<Partial<Record<MessageKind, number>>>(`/api/v1/channels/${enc(channelId)}/messages/counts`, {
        query: { topicId },
        signal
      }),
    /**
     * GET /api/v1/channels/{id}/topics (`messages.topics`): the topics of a
     * group with topics, pinned first, then by latest message. Empty for any
     * other chat.
     */
    topics: (channelId: string, signal?: AbortSignal) =>
      http.get<ApiChatTopicDto[]>(`/api/v1/channels/${enc(channelId)}/topics`, { signal })
  };
}
