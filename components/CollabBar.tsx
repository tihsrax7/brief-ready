'use client';

import { useEffect, useState } from 'react';
import {
  getCurrentIdToken,
  isFirebaseClientConfigured,
  signInGuestOwner,
  signInWithGooglePopup,
  signOutOwner,
  subscribeAuthState,
} from '@/lib/firebase/client';
import type { CollaborationProjectStatus, ProjectWorkspaceState } from '@/lib/types';

export type ConnectedSummary = {
  id: string;
  title: string;
  status: CollaborationProjectStatus;
  currentRevisionId: string;
  clarityConfirmed: number;
  readinessState: string;
  updatedAt: string;
};

type CollabBarProps = {
  workspace: ProjectWorkspaceState | null;
  projectTitle: string;
  connectedProjectId: string | null;
  connectedStatus: CollaborationProjectStatus | null;
  lastSyncedAt: string | null;
  onEnableConnected: (projectId: string) => void;
  onLoadConnectedProject: (projectId: string) => void;
  onDisconnectOrDeleted: () => void;
};

export function CollabBar({
  workspace,
  projectTitle,
  connectedProjectId,
  connectedStatus,
  lastSyncedAt,
  onEnableConnected,
  onLoadConnectedProject,
  onDisconnectOrDeleted,
}: CollabBarProps) {
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [uid, setUid] = useState<string | null>(null);
  const [projects, setProjects] = useState<ConnectedSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const clientConfigured = isFirebaseClientConfigured();

  useEffect(() => {
    const unsub = subscribeAuthState((user) => {
      setUid(user?.uid ?? null);
      setUserEmail(user?.email ?? (user?.isAnonymous ? 'Guest session' : null));
    });
    return unsub;
  }, []);

  async function refreshProjects() {
    const token = await getCurrentIdToken();
    if (!token) return;
    try {
      const res = await fetch('/api/projects', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();
      setProjects((data.projects ?? []) as ConnectedSummary[]);
    } catch {
      // Ignore transient list errors.
    }
  }

  useEffect(() => {
    if (uid) {
      refreshProjects();
    } else {
      setProjects([]);
    }
  }, [uid]);

  async function handleEnableCloud() {
    if (!workspace) return;
    const token = await getCurrentIdToken();
    if (!token) {
      setMsg('Sign in first to enable cloud collaboration.');
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: projectTitle || 'Client project',
          workspace,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error ?? 'Could not enable cloud collaboration.');
        return;
      }
      onEnableConnected(data.project.id);
      await refreshProjects();
      setMsg('Connected project created. Client answers can now sync automatically.');
    } catch {
      setMsg('Network error while enabling cloud collaboration.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteCloudProject() {
    if (!connectedProjectId) return;
    const token = await getCurrentIdToken();
    if (!token) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(connectedProjectId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json();
        setMsg(data.error ?? 'Could not delete connected project.');
        return;
      }
      onDisconnectOrDeleted();
      await refreshProjects();
      setMsg('Cloud project deleted. Local browser copy remains intact.');
    } catch {
      setMsg('Network error while deleting project.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Persistence and collaboration mode"
      className="no-print border border-[var(--line)] bg-white p-4 text-[13px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="font-semibold text-[var(--ink)]">
            {connectedProjectId ? (
              <>
                Mode: <span className="text-[var(--g)]">Connected Collaboration</span> (
                {connectedStatus ?? 'ACTIVE'})
              </>
            ) : (
              <>
                Mode: <span>Local Browser Only</span>
              </>
            )}
          </p>
          <p className="text-[12px] text-[var(--mute)]">
            {connectedProjectId
              ? `Synced under ${userEmail ?? 'signed-in account'}${lastSyncedAt ? ` · last checked ${new Date(lastSyncedAt).toLocaleTimeString()}` : ''}`
              : 'Nothing is stored on a server unless you explicitly sign in and enable Connected Mode.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!clientConfigured ? (
            <span className="border border-dashed border-[var(--line)] px-2.5 py-1 text-[12px] text-[var(--mute)]">
              Cloud collaboration unconfigured (add Firebase keys to enable)
            </span>
          ) : !uid ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setMsg(null);
                  try {
                    await signInWithGooglePopup();
                  } catch (e) {
                    setMsg(e instanceof Error ? e.message : 'Google sign-in failed.');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="br-btn-ghost px-3 py-1.5 text-[12px]"
              >
                Sign in with Google
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setMsg(null);
                  try {
                    await signInGuestOwner();
                  } catch (e) {
                    setMsg(e instanceof Error ? e.message : 'Session sign-in failed.');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="br-btn-ghost px-3 py-1.5 text-[12px]"
              >
                Quick owner session
              </button>
            </>
          ) : (
            <>
              {workspace && !connectedProjectId && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleEnableCloud}
                  className="br-btn px-3 py-1.5 text-[12px]"
                >
                  {busy ? 'Connecting…' : 'Enable cloud collaboration'}
                </button>
              )}
              {projects.length > 0 && (
                <select
                  aria-label="Open connected project"
                  value={connectedProjectId ?? ''}
                  onChange={(e) => {
                    if (e.target.value) onLoadConnectedProject(e.target.value);
                  }}
                  className="br-input py-1 text-[12px]"
                >
                  <option value="">Switch connected project ({projects.length})</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.clarityConfirmed}/8 · {p.status})
                    </option>
                  ))}
                </select>
              )}
              {connectedProjectId && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDeleteCloudProject}
                  className="br-btn-ghost px-3 py-1.5 text-[12px]"
                >
                  Delete cloud project
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  signOutOwner();
                  onDisconnectOrDeleted();
                }}
                className="br-btn-ghost px-3 py-1.5 text-[12px]"
              >
                Sign out
              </button>
            </>
          )}
        </div>
      </div>
      {msg && (
        <p role="status" className="mt-2 text-[12px] text-[var(--g)]">
          {msg}
        </p>
      )}
    </section>
  );
}
