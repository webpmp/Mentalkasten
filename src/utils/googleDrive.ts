const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const BACKUP_FOLDER_NAME = 'Mentalkasten';
export const NOTES_FOLDER_NAME = 'Notes';
export const ARCHIVE_FOLDER_NAME = 'archive';
export const MARKDOWN_FOLDER_NAME = 'Markdown';
export const BACKUP_FILE_NAME = 'mentalkasten-backup.json';
export const MANIFEST_FILE_NAME = 'mentalkasten.json';
export const MARKDOWN_ZIP_FILE_NAME = 'mentalkasten-markdown.zip';
const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';

export type DriveSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';

export interface DriveBackupFile {
  id: string;
  name: string;
  modifiedTime?: string;
  size?: string;
}

/**
 * Returns today's local date stamp in `YYYY-MM-DD` format (using the user's local timezone).
 */
export function getTodayDateStamp(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getNotesBackupFileName(dateStamp: string = getTodayDateStamp()): string {
  return `mentalkasten-notes-${dateStamp}.json`;
}

export function getMarkdownZipFileName(dateStamp: string = getTodayDateStamp()): string {
  return `mentalkasten-markdown-${dateStamp}.zip`;
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface TokenClientConfig {
  client_id: string;
  scope: string;
  callback: (response: TokenResponse) => void;
  error_callback?: (error: { type?: string; message?: string }) => void;
}

interface TokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: TokenClientConfig) => TokenClient;
        };
      };
    };
  }
}

// In-memory token cache (never persisted to localStorage)
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;

// Lazy-initialized token client and active request callbacks
let tokenClient: TokenClient | null = null;
let initializedClientId: string | null = null;
let pendingResolve: ((token: string) => void) | null = null;
let pendingReject: ((error: Error) => void) | null = null;

export function getGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();
}

export function isGoogleDriveConfigured(): boolean {
  return getGoogleClientId().length > 0;
}

/**
 * Returns true if a non-expired OAuth access token is currently cached in memory.
 */
export function hasValidAccessToken(): boolean {
  return Boolean(cachedAccessToken && Date.now() < cachedTokenExpiresAt);
}

function clearTokenCache(): void {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
}

function settlePending(
  handler: ((value: never) => void) | null,
  value: string | Error
): void {
  const resolve = pendingResolve;
  const reject = pendingReject;
  pendingResolve = null;
  pendingReject = null;
  if (handler === (resolve as ((value: never) => void) | null) && resolve) {
    resolve(value as string);
  } else if (handler === (reject as ((value: never) => void) | null) && reject) {
    reject(value as Error);
  }
}

function ensureTokenClient(clientId: string): TokenClient {
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error(
      'Google Identity Services failed to load. Check your connection or ad blocker and try again.'
    );
  }

  if (tokenClient && initializedClientId === clientId) {
    return tokenClient;
  }

  initializedClientId = clientId;
  tokenClient = oauth2.initTokenClient({
    client_id: clientId,
    scope: DRIVE_SCOPE,
    callback: (response) => {
      if (response.error) {
        clearTokenCache();
        settlePending(
          pendingReject as ((value: never) => void) | null,
          new Error(
            response.error === 'access_denied'
              ? 'Google Drive access was cancelled.'
              : response.error_description || `Google sign-in failed (${response.error}).`
          )
        );
        return;
      }

      if (!response.access_token) {
        clearTokenCache();
        settlePending(
          pendingReject as ((value: never) => void) | null,
          new Error('Google did not return an access token.')
        );
        return;
      }

      const expiresInSec = Number(response.expires_in) || 3600;
      cachedAccessToken = response.access_token;
      // Refresh 60 seconds early to avoid mid-request expiry
      cachedTokenExpiresAt = Date.now() + Math.max(expiresInSec - 60, 0) * 1000;

      settlePending(
        pendingResolve as ((value: never) => void) | null,
        response.access_token
      );
    },
    error_callback: (err) => {
      const message =
        err?.type === 'popup_closed'
          ? 'Google sign-in popup was closed before completing.'
          : err?.type === 'popup_failed_to_open'
            ? 'Popup blocked. Please allow popups for this site and try again.'
            : err?.message || 'Google sign-in could not be completed.';
      settlePending(
        pendingReject as ((value: never) => void) | null,
        new Error(message)
      );
    },
  });

  return tokenClient;
}

/**
 * Returns a valid in-memory Google OAuth access token, prompting via GIS if missing or expired.
 */
export async function getAccessToken(options?: { forcePrompt?: boolean }): Promise<string> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error('Google Drive is not configured (missing VITE_GOOGLE_CLIENT_ID).');
  }

  if (
    !options?.forcePrompt &&
    cachedAccessToken &&
    Date.now() < cachedTokenExpiresAt
  ) {
    return cachedAccessToken;
  }

  const client = ensureTokenClient(clientId);

  return new Promise<string>((resolve, reject) => {
    if (pendingReject) {
      pendingReject(new Error('A newer Google sign-in request replaced this one.'));
    }
    pendingResolve = resolve;
    pendingReject = reject;
    client.requestAccessToken({ prompt: options?.forcePrompt ? 'consent' : '' });
  });
}

async function readDriveError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    if (body?.error?.message) {
      return body.error.message;
    }
  } catch {
    // Ignore non-JSON error bodies
  }
  return `${fallback} (HTTP ${res.status})`;
}

/**
 * Finds or creates a non-trashed folder in Google Drive, optionally scoped under `parentId`.
 */
export async function getOrCreateFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<string> {
  const escapedName = name.replace(/'/g, "\\'");
  const parentClause = parentId ? `'${parentId}' in parents and ` : '';
  const query = `${parentClause}name='${escapedName}' and mimeType='${FOLDER_MIME_TYPE}' and trashed=false`;
  const searchUrl = `${DRIVE_FILES_URL}?q=${encodeURIComponent(query)}&fields=files(id,name)`;

  const searchRes = await fetch(searchUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (searchRes.status === 401) {
    clearTokenCache();
  }
  if (!searchRes.ok) {
    throw new Error(
      await readDriveError(searchRes, `Failed to search for ${name} folder`)
    );
  }

  const searchPayload = (await searchRes.json()) as {
    files?: Array<{ id: string; name: string }>;
  };
  const existingFolderId = searchPayload.files?.[0]?.id;
  if (existingFolderId) {
    return existingFolderId;
  }

  const metadata: Record<string, unknown> = {
    name,
    mimeType: FOLDER_MIME_TYPE,
  };
  if (parentId) {
    metadata.parents = [parentId];
  }

  const createRes = await fetch(`${DRIVE_FILES_URL}?fields=id,name`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(metadata),
  });

  if (createRes.status === 401) {
    clearTokenCache();
  }
  if (!createRes.ok) {
    throw new Error(
      await readDriveError(createRes, `Failed to create ${name} folder`)
    );
  }

  const created = (await createRes.json()) as { id: string };
  return created.id;
}

/**
 * Finds or creates the dedicated `Mentalkasten` root folder in Google Drive.
 */
export async function getOrCreateBackupFolder(
  accessToken: string
): Promise<string> {
  return getOrCreateFolder(accessToken, BACKUP_FOLDER_NAME);
}

/**
 * Ensures `Mentalkasten/Notes` exists and returns its folder ID.
 */
export async function getNotesFolderId(accessToken: string): Promise<string> {
  const rootFolderId = await getOrCreateBackupFolder(accessToken);
  return getOrCreateFolder(accessToken, NOTES_FOLDER_NAME, rootFolderId);
}

/**
 * Ensures `Mentalkasten/Markdown` exists and returns its folder ID.
 */
export async function getMarkdownFolderId(accessToken: string): Promise<string> {
  const rootFolderId = await getOrCreateBackupFolder(accessToken);
  return getOrCreateFolder(accessToken, MARKDOWN_FOLDER_NAME, rootFolderId);
}

/**
 * Locates a non-trashed file by exact name inside the given Drive folder.
 */
export async function findFileInFolder(
  accessToken: string,
  fileName: string,
  folderId: string
): Promise<DriveBackupFile | null> {
  const escapedName = fileName.replace(/'/g, "\\'");
  const query = `'${folderId}' in parents and name='${escapedName}' and trashed=false`;
  const url = `${DRIVE_FILES_URL}?q=${encodeURIComponent(query)}&fields=files(id,name,modifiedTime)`;

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    clearTokenCache();
  }
  if (!res.ok) {
    throw new Error(await readDriveError(res, 'Failed to search Google Drive'));
  }

  const payload = (await res.json()) as { files?: DriveBackupFile[] };
  return payload.files?.[0] ?? null;
}

/**
 * Locates an existing non-trashed `mentalkasten-backup.json` in `Mentalkasten/Notes`,
 * falling back to `Mentalkasten` or My Drive root so earlier backups are not lost.
 */
export async function findBackupFile(
  accessToken: string
): Promise<DriveBackupFile | null> {
  const rootFolderId = await getOrCreateBackupFolder(accessToken);
  const notesFolderId = await getOrCreateFolder(
    accessToken,
    NOTES_FOLDER_NAME,
    rootFolderId
  );

  const inNotes = await findFileInFolder(
    accessToken,
    BACKUP_FILE_NAME,
    notesFolderId
  );
  if (inNotes) return inNotes;

  const inParent = await findFileInFolder(
    accessToken,
    BACKUP_FILE_NAME,
    rootFolderId
  );
  if (inParent) return inParent;

  // Fallback check for an earlier root-level backup so users don't lose it
  const rootQuery = `name='${BACKUP_FILE_NAME}' and trashed=false`;
  const rootUrl = `${DRIVE_FILES_URL}?q=${encodeURIComponent(rootQuery)}&fields=files(id,name,modifiedTime)`;

  const rootRes = await fetch(rootUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (rootRes.status === 401) {
    clearTokenCache();
  }
  if (!rootRes.ok) {
    throw new Error(
      await readDriveError(rootRes, 'Failed to search Google Drive')
    );
  }

  const rootPayload = (await rootRes.json()) as { files?: DriveBackupFile[] };
  return rootPayload.files?.[0] ?? null;
}

/**
 * Lists the most recent backups in `Mentalkasten/Notes` (newest first), including
 * daily `mentalkasten-notes-YYYY-MM-DD.json` snapshots and legacy `mentalkasten-backup.json`.
 */
export async function listRecentBackups(
  accessToken: string,
  limit = 5
): Promise<DriveBackupFile[]> {
  const notesFolderId = await getNotesFolderId(accessToken);
  const query = `'${notesFolderId}' in parents and trashed=false and (name contains 'mentalkasten-notes-' or name = '${BACKUP_FILE_NAME}')`;
  const url = `${DRIVE_FILES_URL}?q=${encodeURIComponent(query)}&orderBy=modifiedTime%20desc&pageSize=${encodeURIComponent(String(limit))}&fields=files(id,name,modifiedTime,size)`;

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    clearTokenCache();
  }
  if (!res.ok) {
    throw new Error(await readDriveError(res, 'Failed to list Google Drive backups'));
  }

  const payload = (await res.json()) as { files?: DriveBackupFile[] };
  return payload.files ?? [];
}

/**
 * Creates or updates today's `mentalkasten-notes-YYYY-MM-DD.json` inside `Mentalkasten/Notes`
 * using multipart/related upload. Keeps one snapshot per local day.
 */
export async function uploadBackup(
  accessToken: string,
  data: string | Record<string, unknown>,
  existingFileId?: string | null
): Promise<DriveBackupFile> {
  const serialized = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  const fileName = getNotesBackupFileName();
  const notesFolderId = await getNotesFolderId(accessToken);
  const targetId =
    existingFileId ??
    (await findFileInFolder(accessToken, fileName, notesFolderId))?.id ??
    null;

  const metadata: Record<string, unknown> = {
    name: fileName,
    mimeType: 'application/json',
  };
  if (!targetId) {
    metadata.parents = [notesFolderId];
  }

  const boundary = `mentalkasten_${Math.random().toString(36).slice(2)}`;
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    serialized,
    `--${boundary}--`,
  ].join('\r\n');

  const url = targetId
    ? `${DRIVE_UPLOAD_URL}/${encodeURIComponent(targetId)}?uploadType=multipart&addParents=${encodeURIComponent(notesFolderId)}&fields=id,name,modifiedTime,size`
    : `${DRIVE_UPLOAD_URL}?uploadType=multipart&fields=id,name,modifiedTime,size`;

  const res = await fetch(url, {
    method: targetId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (res.status === 401) {
    clearTokenCache();
  }
  if (!res.ok) {
    throw new Error(await readDriveError(res, 'Failed to upload backup to Google Drive'));
  }

  return (await res.json()) as DriveBackupFile;
}

/**
 * Uploads or updates today's `mentalkasten-markdown-YYYY-MM-DD.zip` inside `Mentalkasten/Markdown`.
 */
export async function uploadZipBackup(
  accessToken: string,
  zipBlob: Blob,
  existingFileId?: string | null
): Promise<DriveBackupFile> {
  const fileName = getMarkdownZipFileName();
  const markdownFolderId = await getMarkdownFolderId(accessToken);
  const targetId =
    existingFileId ??
    (await findFileInFolder(accessToken, fileName, markdownFolderId))?.id ??
    null;

  const metadata: Record<string, unknown> = {
    name: fileName,
    mimeType: 'application/zip',
  };
  if (!targetId) {
    metadata.parents = [markdownFolderId];
  }

  const formData = new FormData();
  formData.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  formData.append('file', zipBlob, fileName);

  const url = targetId
    ? `${DRIVE_UPLOAD_URL}/${encodeURIComponent(targetId)}?uploadType=multipart&addParents=${encodeURIComponent(markdownFolderId)}&fields=id,name,modifiedTime,size`
    : `${DRIVE_UPLOAD_URL}?uploadType=multipart&fields=id,name,modifiedTime,size`;

  const res = await fetch(url, {
    method: targetId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: formData,
  });

  if (res.status === 401) {
    clearTokenCache();
  }
  if (!res.ok) {
    throw new Error(
      await readDriveError(res, 'Failed to upload Markdown zip to Google Drive')
    );
  }

  return (await res.json()) as DriveBackupFile;
}

/**
 * Downloads and parses the JSON backup content for the given Drive file ID.
 */
export async function downloadBackup(
  accessToken: string,
  fileId: string
): Promise<unknown> {
  const url = `${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?alt=media`;

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    clearTokenCache();
  }
  if (!res.ok) {
    throw new Error(
      await readDriveError(res, 'Failed to download backup from Google Drive')
    );
  }

  return res.json();
}

export interface MentalkastenManifest {
  version: number;
  updatedAt: string;
  notes: Array<{ id: string; path: string }>;
  drafts: Array<{ id: string; path: string; status: 'draft' | 'ready' | 'archived' }>;
}

/**
 * Derive a safe root-level Markdown filename for a Workbench draft (relative path only).
 */
export function getDraftFileName(draft: { id?: string; title?: string }): string {
  const base = (draft.title || draft.id || 'untitled-draft')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${base || draft.id || 'untitled-draft'}.md`;
}

/**
 * Serialize a Workbench draft as Markdown with YAML frontmatter for root-level Drive storage.
 */
export function formatDraftAsMarkdown(draft: {
  id?: string;
  title: string;
  content: string;
  status?: 'draft' | 'ready' | 'archived';
  updatedAt: number;
  linkedNoteIds?: string[];
}): string {
  const id = draft.id || 'draft-1';
  const status = draft.status || 'draft';
  const updatedIso = new Date(draft.updatedAt || Date.now()).toISOString();
  const lines = [
    '---',
    `id: ${JSON.stringify(id)}`,
    `title: ${JSON.stringify(draft.title || 'Untitled draft')}`,
    `status: ${status}`,
    `updatedAt: ${JSON.stringify(updatedIso)}`,
  ];
  if (draft.linkedNoteIds && draft.linkedNoteIds.length > 0) {
    lines.push('linkedNoteIds:');
    for (const noteId of draft.linkedNoteIds) {
      lines.push(`  - ${JSON.stringify(noteId)}`);
    }
  }
  lines.push('---', '');
  lines.push(draft.content || '');
  return lines.join('\n');
}

/**
 * Build the root `mentalkasten.json` manifest using relative paths only:
 * `notes/<id>.md` for atomic Slip Box cards and `<filename>.md` for Workbench drafts.
 */
export function buildMentalkastenManifest(
  notes: Array<{ id: string }>,
  drafts: Array<{ id?: string; title?: string; status?: 'draft' | 'ready' | 'archived' }>
): MentalkastenManifest {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    notes: notes.map((n) => ({
      id: n.id,
      path: `notes/${n.id}.md`,
    })),
    drafts: drafts.map((d, idx) => {
      const status = d.status || 'draft';
      const filename = getDraftFileName(d);
      return {
        id: d.id || `draft-${idx + 1}`,
        path: status === 'archived' ? `${ARCHIVE_FOLDER_NAME}/${filename}` : filename,
        status,
      };
    }),
  };
}

/**
 * Parse a root-level Markdown file into a WorkbenchDraft.
 * Untracked `.md` files without frontmatter default cleanly to `status: 'draft'`.
 */
export function parseDraftMarkdown(
  filename: string,
  raw: string
): {
  id: string;
  title: string;
  content: string;
  focalNoteId: string | null;
  status: 'draft' | 'ready' | 'archived';
  linkedNoteIds?: string[];
  updatedAt: number;
} {
  const stem = filename.replace(/\.md$/i, '');
  let id = stem;
  let title = stem;
  let status: 'draft' | 'ready' | 'archived' = 'draft';
  let updatedAt = Date.now();
  let linkedNoteIds: string[] | undefined;
  let content = raw;

  const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (fmMatch) {
    const fm = fmMatch[1];
    content = raw.slice(fmMatch[0].length);
    const idMatch = fm.match(/^id:\s*(.+)$/m);
    if (idMatch) id = idMatch[1].trim().replace(/^["']|["']$/g, '');
    const titleMatch = fm.match(/^title:\s*(.+)$/m);
    if (titleMatch) title = titleMatch[1].trim().replace(/^["']|["']$/g, '');
    const statusMatch = fm.match(/^status:\s*(draft|ready|archived)\s*$/m);
    if (statusMatch) status = statusMatch[1] as 'draft' | 'ready' | 'archived';
    const updatedMatch = fm.match(/^updatedAt:\s*(.+)$/m);
    if (updatedMatch) {
      const parsed = Date.parse(updatedMatch[1].trim().replace(/^["']|["']$/g, ''));
      if (Number.isFinite(parsed)) updatedAt = parsed;
    }
    const listMatch = fm.match(/^linkedNoteIds:\s*\r?\n((?:\s*-\s*.+\r?\n?)+)/m);
    if (listMatch) {
      linkedNoteIds = listMatch[1]
        .split(/\r?\n/)
        .map((line) => line.replace(/^\s*-\s*/, '').trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    }
  }

  return {
    id,
    title,
    content,
    focalNoteId: null,
    status,
    linkedNoteIds,
    updatedAt,
  };
}

/**
 * Scan the connected Google Drive root folder for root-level `.md` draft files,
 * ignoring subfolders (such as `notes/`) and `mentalkasten.json`.
 */
export async function listRootDraftMarkdownFiles(
  accessToken: string,
  rootFolderId: string
): Promise<DriveBackupFile[]> {
  const query = `'${rootFolderId}' in parents and trashed=false and mimeType!='${FOLDER_MIME_TYPE}' and name != '${MANIFEST_FILE_NAME}'`;
  const params = new URLSearchParams({
    q: query,
    pageSize: '100',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,modifiedTime,size)',
    spaces: 'drive',
  });

  const res = await fetch(`${DRIVE_FILES_URL}?${params.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    clearTokenCache();
  }
  if (!res.ok) {
    throw new Error(
      await readDriveError(res, 'Failed to list root Markdown drafts on Google Drive')
    );
  }

  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return (data.files ?? []).filter((f) => /\.md$/i.test(f.name));
}

/**
 * Move a Drive file between folders (e.g. root ↔ archive/).
 */
export async function moveDriveFileToFolder(
  accessToken: string,
  fileId: string,
  fromFolderId: string,
  toFolderId: string
): Promise<void> {
  const params = new URLSearchParams({
    addParents: toFolderId,
    removeParents: fromFolderId,
    fields: 'id,parents',
  });
  const res = await fetch(`${DRIVE_FILES_URL}/${fileId}?${params.toString()}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    clearTokenCache();
  }
  if (!res.ok) {
    throw new Error(
      await readDriveError(res, 'Failed to move draft file on Google Drive')
    );
  }
}

/**
 * List archived `.md` draft files inside the `archive/` subfolder.
 */
export async function listArchivedDraftMarkdownFiles(
  accessToken: string,
  archiveFolderId: string
): Promise<DriveBackupFile[]> {
  return listRootDraftMarkdownFiles(accessToken, archiveFolderId);
}
