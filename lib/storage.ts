import type { ProjectWorkspaceState } from './types';

// Keeps the current brief in this browser only, so a refresh or a closed tab does
// not wipe the work. Nothing is sent to a server.
const KEY = 'briefready:workspace:v1';

export type SavedSession = {
  requestInput: string;
  workspace: ProjectWorkspaceState;
  activeTab: string;
  isSavedExample: boolean;
  savedAt: string;
};

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null; // Private mode or storage blocked.
  }
}

export function saveSession(session: Omit<SavedSession, 'savedAt'>): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(KEY, JSON.stringify({ ...session, savedAt: new Date().toISOString() }));
  } catch {
    // Storage full or blocked: the app still works, it just will not restore.
  }
}

export function loadSession(): SavedSession | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<SavedSession>;
    const ws = data.workspace as Partial<ProjectWorkspaceState> | undefined;
    // Only restore something that looks like a complete workspace from this version.
    if (
      !ws ||
      !Array.isArray(ws.messages) ||
      !Array.isArray(ws.requirements) ||
      !Array.isArray(ws.revisions) ||
      !ws.readiness ||
      !ws.review ||
      !ws.trace ||
      typeof data.requestInput !== 'string'
    ) {
      store.removeItem(KEY);
      return null;
    }
    return {
      requestInput: data.requestInput,
      workspace: ws as ProjectWorkspaceState,
      activeTab: typeof data.activeTab === 'string' ? data.activeTab : 'overview',
      isSavedExample: data.isSavedExample === true,
      savedAt: typeof data.savedAt === 'string' ? data.savedAt : '',
    };
  } catch {
    store.removeItem(KEY);
    return null;
  }
}

export function clearSession(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(KEY);
  } catch {
    // Ignore.
  }
}
