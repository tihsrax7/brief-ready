'use client';

import { useEffect, useState } from 'react';
import {
  getCurrentIdToken,
  isFirebaseClientConfigured,
  registerEmailOwner,
  signInEmailOwner,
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
  const [showEmail, setShowEmail] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const clientConfigured = isFirebaseClientConfigured();

  useEffect(() => {
    const unsub = subscribeAuthState((user) => {
      setUid(user?.uid ?? null);
      setUserEmail(user?.email ?? (user?.isAnonymous ? 'Guest' : null));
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
      setMsg('Please sign in first.');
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
      const data = await res.json().catch(() => ({}) as { error?: string; project?: { id: string } });
      if (!res.ok || !data.project) {
        setMsg(data.error ?? 'Online saving is not working right now. Your work is still safe on this device.');
        return;
      }
      onEnableConnected(data.project.id);
      await refreshProjects();
      setMsg('Done. Client answers will now come in here by themselves.');
    } catch {
      setMsg('Could not connect. Check your internet and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleEmail(mode: 'signin' | 'register') {
    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setMsg('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setMsg('Password needs at least 6 characters.');
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      if (mode === 'signin') await signInEmailOwner(cleanEmail, password);
      else await registerEmailOwner(cleanEmail, password);
      setPassword('');
      setShowEmail(false);
    } catch (e) {
      setMsg(friendlyAuthError(e));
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
        setMsg(data.error ?? 'Could not delete the online copy.');
        return;
      }
      onDisconnectOrDeleted();
      await refreshProjects();
      setMsg('Online copy deleted. Your copy on this device is still here.');
    } catch {
      setMsg('Could not delete the cloud copy. Check your internet and try again.');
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
                <span className="text-[var(--g)]">Signed in · client answers come in here</span>
                <span className="sr-only"> ({connectedStatus ?? 'ACTIVE'})</span>
              </>
            ) : (
              <>
                <span>Sign in (optional)</span>
              </>
            )}
          </p>
          <p className="text-[12px] text-[var(--mute)]">
            {connectedProjectId
              ? `Saved online under ${userEmail ?? 'your account'}${lastSyncedAt ? ` · last checked ${new Date(lastSyncedAt).toLocaleTimeString()}` : ''}`
              : 'Sign in to open your work on any device, and to let clients send their answers and pictures straight here.'}
          </p>
          {clientConfigured && !uid && (
            <p className="text-[12px] text-[var(--g)]">
              Just trying it out? Press <strong>Try as guest</strong>. No email or password needed.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!clientConfigured ? (
            <span className="border border-dashed border-[var(--line)] px-2.5 py-1 text-[12px] text-[var(--mute)]">
              Online saving is not set up. Your work stays on this device.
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
                Try as guest (no sign-up)
              </button>
              <button
                type="button"
                disabled={busy}
                aria-expanded={showEmail}
                onClick={() => {
                  setShowEmail((v) => !v);
                  setMsg(null);
                }}
                className="br-btn-ghost px-3 py-1.5 text-[12px]"
              >
                {showEmail ? 'Close email sign-in' : 'Sign in with email'}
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
                  {busy ? 'Connecting…' : 'Let client answers come in here'}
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
                  <option value="">Open another saved project ({projects.length})</option>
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
                  Delete online copy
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
      {clientConfigured && !uid && showEmail && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            handleEmail('signin');
          }}
          noValidate
        >
          <label className="flex flex-col gap-1 text-[12px]">
            Email
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="br-input py-1 text-[13px]"
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px]">
            Password
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="br-input py-1 text-[13px]"
              minLength={6}
              required
            />
          </label>
          <button type="submit" disabled={busy} className="br-btn px-3 py-1.5 text-[12px]">
            {busy ? 'Please wait…' : 'Sign in'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleEmail('register')}
            className="br-btn-ghost px-3 py-1.5 text-[12px]"
          >
            Create account
          </button>
        </form>
      )}
      {msg && (
        <p role="status" className="mt-2 text-[12px] text-[var(--g)]">
          {msg}
        </p>
      )}
    </section>
  );
}

/** Plain words for the common Firebase sign-in errors. */
export function friendlyAuthError(e: unknown): string {
  const code = typeof e === 'object' && e && 'code' in e ? String((e as { code: unknown }).code) : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email or password is wrong. If you are new, press Create account.';
    case 'auth/email-already-in-use':
      return 'This email already has an account. Press Sign in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many tries. Please wait a minute and try again.';
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
    case 'auth/invalid-api-key':
    case 'auth/configuration-not-found':
      return 'Sign-in is not set up correctly yet. The Firebase keys on the site need checking.';
    case 'auth/operation-not-allowed':
      return 'Email sign-in is not switched on in Firebase yet.';
    case 'auth/network-request-failed':
      return 'No internet connection. Please try again.';
    default:
      return 'Sign-in failed. Please try again.';
  }
}
