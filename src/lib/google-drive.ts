import { auth } from '@/lib/firebase';
import {
  GoogleAuthProvider,
  linkWithPopup,
  reauthenticateWithPopup,
} from 'firebase/auth';
import type { User } from '@/context/user-context';
import { exportUserData } from '@/lib/backup';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const BACKUP_FOLDER_NAME = 'Schmoopie Backups';

export interface DriveBackupFile {
  id: string;
  name: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

let cachedDriveToken: { token: string; expiresAt: number } | null = null;

function getCachedToken(): string | null {
  if (cachedDriveToken && Date.now() < cachedDriveToken.expiresAt) {
    return cachedDriveToken.token;
  }
  cachedDriveToken = null;
  return null;
}

function setCachedToken(token: string, expiresInSeconds = 3000) {
  cachedDriveToken = {
    token,
    expiresAt: Date.now() + expiresInSeconds * 1000,
  };
}

export function clearGoogleDriveToken() {
  cachedDriveToken = null;
}

function loadGisScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Drive auth requires a browser environment.'));
  }
  const w = window as unknown as { google?: { accounts?: { oauth2?: unknown } } };
  if (w.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In script.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Sign-In script.'));
    document.head.appendChild(script);
  });
}

async function requestTokenViaGis(clientId: string): Promise<string> {
  await loadGisScript();
  const w = window as unknown as {
    google: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: { access_token?: string; expires_in?: number; error?: string; error_description?: string }) => void;
            error_callback?: (err: { message?: string; type?: string }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  };

  return new Promise<string>((resolve, reject) => {
    const tokenClient = w.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google Drive authorization was cancelled.'));
          return;
        }
        setCachedToken(resp.access_token, (resp.expires_in ?? 3600) - 300);
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(new Error(err?.message || 'Google Drive popup closed before authorization completed.'));
      },
    });
    tokenClient.requestAccessToken({ prompt: '' });
  });
}

async function requestTokenViaFirebaseAuth(): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('You must be signed in to connect Google Drive.');
  }

  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_SCOPE);
  provider.setCustomParameters({ prompt: 'consent' });

  const hasGoogleProvider = currentUser.providerData.some((p) => p.providerId === 'google.com');

  try {
    const result = hasGoogleProvider
      ? await reauthenticateWithPopup(currentUser, provider)
      : await linkWithPopup(currentUser, provider);

    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;
    if (!accessToken) {
      throw new Error('Google did not return a Drive access token. Please try again.');
    }
    setCachedToken(accessToken, 3000);
    return accessToken;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Google Drive authorization was cancelled.');
    }
    if (code === 'auth/credential-already-in-use' || code === 'auth/provider-already-linked') {
      throw new Error(
        'That Google account is already linked to another Schmoopie login. Sign in with Google directly (or configure NEXT_PUBLIC_GOOGLE_CLIENT_ID) to use Google Drive backup.'
      );
    }
    throw err;
  }
}

/**
 * Obtains a least-privilege (`drive.file`) Google Drive OAuth access token.
 * Uses GIS when NEXT_PUBLIC_GOOGLE_CLIENT_ID is set, otherwise uses Firebase Auth's Google popup.
 */
export async function getGoogleDriveAccessToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh) {
    const cached = getCachedToken();
    if (cached) return cached;
  }

  const gisClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  if (gisClientId && gisClientId.trim()) {
    return requestTokenViaGis(gisClientId.trim());
  }
  return requestTokenViaFirebaseAuth();
}

async function driveFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });
  if (res.status === 401) {
    clearGoogleDriveToken();
    throw new Error('Google Drive session expired. Please try again to re-authorize.');
  }
  return res;
}

async function findOrCreateBackupFolder(token: string): Promise<string> {
  const q = `mimeType='application/vnd.google-apps.folder' and name='${BACKUP_FOLDER_NAME}' and trashed=false`;
  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&spaces=drive`;
  const searchRes = await driveFetch(searchUrl, token);

  if (!searchRes.ok) {
    const text = await searchRes.text();
    throw new Error(`Could not access Google Drive (${searchRes.status}): ${text.slice(0, 200)}`);
  }

  const searchData = await searchRes.json();
  if (Array.isArray(searchData.files) && searchData.files.length > 0) {
    return searchData.files[0].id as string;
  }

  const createRes = await driveFetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: BACKUP_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }
  );

  if (!createRes.ok) {
    const text = await createRes.text();
    throw new Error(`Could not create "${BACKUP_FOLDER_NAME}" folder (${createRes.status}): ${text.slice(0, 200)}`);
  }

  const created = await createRes.json();
  return created.id as string;
}

/**
 * Exports all Schmoopie data and uploads it into the user's "Schmoopie Backups" Google Drive folder.
 */
export async function backupDataToGoogleDrive(user: User): Promise<DriveBackupFile> {
  const token = await getGoogleDriveAccessToken();
  const folderId = await findOrCreateBackupFolder(token);
  const backupJson = await exportUserData(user);

  const timestamp = new Date().toISOString().replace(/:/g, '-').slice(0, 19);
  const filename = `schmoopie-backup-${timestamp}.json`;

  const metadata = {
    name: filename,
    mimeType: 'application/json',
    parents: [folderId],
    description: 'Schmoopie: Shared Moments data backup',
  };

  const boundary = `schmoopie_backup_${Date.now()}`;
  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${backupJson}\r\n` +
    `--${boundary}--`;

  const uploadRes = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,modifiedTime,webViewLink',
    token,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (!uploadRes.ok) {
    const text = await uploadRes.text();
    throw new Error(`Google Drive upload failed (${uploadRes.status}): ${text.slice(0, 200)}`);
  }

  return (await uploadRes.json()) as DriveBackupFile;
}

/**
 * Lists saved backup files inside the user's "Schmoopie Backups" Google Drive folder.
 */
export async function listGoogleDriveBackups(): Promise<DriveBackupFile[]> {
  const token = await getGoogleDriveAccessToken();
  const folderId = await findOrCreateBackupFolder(token);

  const q = `'${folderId}' in parents and mimeType='application/json' and trashed=false`;
  const url =
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}` +
    `&orderBy=modifiedTime desc&pageSize=20&fields=files(id,name,size,modifiedTime,webViewLink)`;

  const res = await driveFetch(url, token);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Could not list Google Drive backups (${res.status}): ${text.slice(0, 200)}`);
  }

  const data = await res.json();
  return Array.isArray(data.files) ? (data.files as DriveBackupFile[]) : [];
}

/**
 * Downloads a backup JSON string from Google Drive by file ID.
 */
export async function downloadGoogleDriveBackup(fileId: string): Promise<string> {
  const token = await getGoogleDriveAccessToken();
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await driveFetch(url, token);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Could not download backup from Google Drive (${res.status}): ${text.slice(0, 200)}`);
  }
  return res.text();
}
