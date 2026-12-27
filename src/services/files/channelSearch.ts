import type { ApiClient } from '@/services/api/v1';
import type { Paged } from '@/services/api/v1/http';
import type { ApiFileDto, BrowseQuery } from '@/services/api/v1/types/files';

// The search endpoint takes the path of the folder, the app knows its id.
// Folder ids are unique in MongoDB and searching again is common, so keep them
const folderPaths = new Map<string, string>();

async function folderPath(client: ApiClient, channelId: string, folderId: string, collectionId?: string, signal?: AbortSignal): Promise<string> {
  const key = `${channelId}|${collectionId ?? ''}|${folderId}`;
  const known = folderPaths.get(key);
  if (known) return known;
  const { contents } = await client.files.list(channelId, { folderId, collectionId, page: 1, pageSize: 1 }, signal);
  const path = contents?.currentPath;
  // Without the path the whole channel would be searched by mistake
  if (!path) throw new Error('The server did not return the path of the folder');
  folderPaths.set(key, path);
  return path;
}

/**
 * Text search in a channel folder and everything below it, as the server's own
 * web app does. The `search` parameter of the listing only looks at the direct
 * children of the folder. `path` is the folder searched.
 */
export async function searchChannelTree(
  client: ApiClient,
  channelId: string,
  folderId: string | undefined,
  q: string,
  query: Omit<BrowseQuery, 'path' | 'folderId' | 'search'>,
  signal?: AbortSignal
): Promise<Paged<ApiFileDto> & { path: string }> {
  const path = folderId ? await folderPath(client, channelId, folderId, query.collectionId, signal) : '/';
  return { ...(await client.files.search(channelId, { ...query, q, path }, signal)), path };
}

/** Folder paths change when folders are renamed or moved. */
export function forgetFolderPaths(): void {
  folderPaths.clear();
}
