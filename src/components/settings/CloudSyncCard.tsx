/*
 * ============================================================================
 * FILE: src/components/settings/CloudSyncCard.tsx — Frosted Cloud Sync Card
 * ============================================================================
 */
import { useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudOff,
  Loader2,
  LogOut,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { CloudSyncStatus } from '../../hooks/useCloudSync';
import type { User } from 'firebase/auth';
import { formatDateTime } from '../../utils/format';
import { Explainable, ExplainInfoButton } from '../common/Explain';

interface CloudSyncCardProps {
  user: User | null;
  status: CloudSyncStatus;
  lastSyncedAt: string | null;
  errorMsg: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncNow: () => void;
  onDeleteCloudCopy: () => void;
}

export function GoogleGLogo({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

export function CloudSyncCard({
  user,
  status,
  lastSyncedAt,
  errorMsg,
  onSignIn,
  onSignOut,
  onSyncNow,
  onDeleteCloudCopy,
}: CloudSyncCardProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  const badge = (() => {
    switch (status) {
      case 'synced':
        return { label: 'Synced', cls: 'bg-emerald-500/14 text-emerald-600 dark:text-emerald-300 border-emerald-500/25', icon: Cloud };
      case 'syncing':
      case 'connecting':
        return { label: status === 'connecting' ? 'Connecting…' : 'Syncing…', cls: 'bg-sky-500/14 text-sky-600 dark:text-sky-300 border-sky-500/25', icon: Loader2 };
      case 'offline':
        return { label: 'Offline', cls: 'bg-amber-500/14 text-amber-600 dark:text-amber-300 border-amber-500/25', icon: CloudOff };
      case 'error':
        return { label: 'Error', cls: 'bg-rose-500/14 text-rose-600 dark:text-rose-300 border-rose-500/25', icon: AlertTriangle };
      default:
        return { label: 'Not signed in', cls: 'bg-slate-500/10 text-[var(--text-muted)] border-[var(--border-hairline)]', icon: CloudOff };
    }
  })();

  const BadgeIcon = badge.icon;

  const statusExplanation = {
    synced: { title: 'Status: Synced', meaning: 'Your latest progress is safely backed up to your Google account and matches this device.', action: 'No action needed. Open the app on another device with the same account to continue there.' },
    syncing: { title: 'Status: Syncing', meaning: 'Your progress is being uploaded or downloaded right now.', action: 'Wait a few seconds and keep the app open. Do not sign out mid-sync.' },
    connecting: { title: 'Status: Connecting', meaning: 'The app is talking to Google to sign you in or reconnect your account.', action: 'Finish the Google sign-in popup if one appeared, then wait for Synced.' },
    offline: { title: 'Status: Offline', meaning: 'No internet connection, so changes are saved on this device only for now. Nothing is lost.', action: 'Reconnect to the internet and syncing resumes by itself, or tap Sync Now once you are back online.' },
    error: { title: 'Status: Error', meaning: 'The last sync attempt failed. Your progress on this device is still saved locally.', action: 'Read the red message below, check your connection, then tap Sync Now. Export a backup in Settings to be extra safe.' },
    signed_out: { title: 'Status: Not signed in', meaning: 'Progress lives only on this device. If you lose the phone or clear browser data, it cannot be recovered.', action: 'Tap Sign in with Google to back up automatically and use the tracker on other devices.' },
  }[status === 'synced' || status === 'syncing' || status === 'connecting' || status === 'offline' || status === 'error' ? status : 'signed_out'];

  return (
    <section className="glass-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-1">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-secondary-ink)]">
              <Cloud className="h-3.5 w-3.5" />
              Cloud Sync
            </div>
            <h3 className="mt-0.5 text-base font-bold tracking-tight">Google Account &amp; Sync</h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Automatically backs up your progress, notes, pins, and journal across all devices.
            </p>
          </div>
          <ExplainInfoButton className="-mt-2 shrink-0" explanation={{
            title: 'Google Account & Sync',
            meaning: 'Signing in with Google keeps one cloud copy of your progress, notes, pins and journal, so every device shows the same tracker and a lost phone does not mean lost progress.',
            action: 'Sign in once and syncing is automatic. You can sign out or delete the cloud copy any time below.',
          }} />
        </div>
        <Explainable className="shrink-0 rounded-full" explanation={statusExplanation}>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${badge.cls}`}>
            <BadgeIcon className={`h-3 w-3 ${status === 'syncing' || status === 'connecting' ? 'animate-spin' : ''}`} />
            {badge.label}
          </span>
        </Explainable>
      </div>

      {!user ? (
        <div className="glass-well flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl p-4">
          <Explainable className="text-xs text-[var(--text-secondary)] leading-relaxed" explanation={{
            title: 'Why sign in?',
            meaning: 'Without sign-in, progress exists only in this browser on this device. With Google sign-in it backs up automatically and follows you to iPhone, tablet and desktop.',
            action: 'Tap Sign in with Google and pick your account. Only your tracker data is stored — no ads, no selling data.',
          }}>
            Sign in with Google to sync your progress seamlessly between iPhone, tablet, and desktop.
          </Explainable>
          <span className="inline-flex items-center gap-1 shrink-0">
          <button
            onClick={onSignIn}
            disabled={status === 'connecting'}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-white text-slate-900 border border-slate-200/80 px-5 py-2.5 min-h-[44px] text-xs font-semibold shadow-sm hover:scale-[1.02] active:scale-95 transition shrink-0 disabled:opacity-60"
          >
            <GoogleGLogo className="h-4 w-4" />
            {status === 'connecting' ? 'Opening Google…' : 'Sign in with Google'}
          </button>
          <ExplainInfoButton explanation={{
            title: 'Sign in with Google',
            meaning: 'Opens Google sign-in so the tracker can back up to your account. The app never sees your Google password.',
            action: 'Tap it, choose your Google account, and wait for the Synced badge. Cancel in the popup if you change your mind.',
          }} />
          </span>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="glass-well flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl p-3.5">
            <Explainable className="flex items-center gap-3 min-w-0" explanation={{
              title: 'Signed-in account',
              meaning: `Progress syncs to ${user.email ?? 'this Google account'}${lastSyncedAt ? `, last synced ${formatDateTime(lastSyncedAt)}` : ''}. The name and photo come from your Google profile.`,
              action: 'Make sure this is the account you use on your other devices. Sign out below to switch accounts.',
            }}>
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 rounded-full border border-white/25 shrink-0"
                />
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-soft-secondary)] text-sm font-bold text-[var(--accent-secondary-ink)] shrink-0">
                  {((user.displayName || user.email || 'U').trim()[0] ?? 'U').toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{user.displayName || 'Google Account'}</div>
                <div className="truncate text-xs text-[var(--text-muted)]">
                  {user.email}
                  {lastSyncedAt ? ` · ${formatDateTime(lastSyncedAt)}` : ''}
                </div>
              </div>
            </Explainable>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="inline-flex items-center gap-1">
                <button
                  onClick={onSyncNow}
                  disabled={status === 'syncing'}
                  className="glass-pill inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs font-semibold"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${status === 'syncing' ? 'animate-spin' : ''}`} />
                  Sync Now
                </button>
                <ExplainInfoButton explanation={{
                  title: 'Sync Now',
                  meaning: 'Backs up to the cloud immediately instead of waiting for the automatic sync, and pulls down anything newer from your other devices.',
                  action: 'Tap it before switching devices or after coming back online. Wait for the Synced badge.',
                }} />
              </span>
              <span className="inline-flex items-center gap-1">
                <button
                  onClick={onSignOut}
                  className="glass-pill inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs font-medium text-[var(--text-secondary)]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
                <ExplainInfoButton explanation={{
                  title: 'Sign Out',
                  meaning: 'Stops syncing on this device and clears the signed-in session. Your cloud copy and local progress are not deleted.',
                  action: 'Tap Sign Out on a shared device or to switch Google accounts. Sign back in to resume syncing.',
                }} />
              </span>
            </div>
          </div>

          {confirmDelete ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-rose-500/12 border border-rose-500/25 px-4 py-3 text-xs">
              <span className="text-rose-700 dark:text-rose-200">
                Permanently delete your synced cloud save?
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    onDeleteCloudCopy();
                    setConfirmDelete(false);
                  }}
                  className="min-h-11 rounded-full bg-rose-500 px-3.5 text-xs font-semibold text-white"
                >
                  Delete
                </button>
                <button
                  onClick={() => setConfirmDelete(false)}
                  className="glass-pill min-h-11 px-3.5 text-xs font-semibold"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-end gap-1">
              <button
                onClick={() => setConfirmDelete(true)}
                className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-rose-500 hover:underline"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete cloud save
              </button>
              <ExplainInfoButton explanation={{
                title: 'Delete cloud save',
                meaning: 'Permanently removes the backed-up copy stored under your Google account. Progress on this device stays, but other devices lose their cloud copy.',
                action: 'Export a backup first. Tap Delete cloud save only if you truly want the cloud copy gone — you will be asked to confirm.',
              }} />
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <Explainable className="block w-full rounded-2xl bg-rose-500/12 border border-rose-500/25 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300" explanation={{
          title: 'Sync error message',
          meaning: 'Something stopped the last sync — usually no connection, a closed sign-in popup, or a temporary service problem. Local progress is still saved on this device.',
          action: 'Check your connection and tap Sync Now. If it keeps failing, export a JSON backup in Settings below.',
        }}>
          {errorMsg}
        </Explainable>
      )}
    </section>
  );
}
