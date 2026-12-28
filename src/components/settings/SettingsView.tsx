/*
 * ============================================================================
 * FILE: src/components/settings/SettingsView.tsx — Liquid Glass Settings
 * ============================================================================
 */
import { useEffect, useRef, useState } from 'react';
import {
  Download,
  HardDrive,
  Monitor,
  Moon,
  Printer,
  RefreshCw,
  RotateCcw,
  Scale,
  Sun,
  Trash2,
  Undo2,
  Upload,
  Volume2,
} from 'lucide-react';
import type { NavSection, ThemeMode, TrackerState } from '../../types';
import { APP_VERSION, SW_CACHE_NAME } from '../../constants/version';
import { playSfx } from '../../utils/sfx';
import { CHECKLIST_ITEMS } from '../../data/checklist';
import { TROPHIES } from '../../data/trophies';
import { formatDateTime, formatNumber } from '../../utils/format';
import { exportStateAsJson, validateBackupJson } from '../../utils/storage';
import { ConfirmModal } from '../common/ConfirmModal';
import { Explainable, ExplainInfoButton, type Explanation } from '../common/Explain';
import { GlassBadge } from '../common/GlassBadge';
import {
  GlassSegmentedControl,
  GlassToggle,
} from '../ui/LiquidGlass';
import { CloudSyncCard } from './CloudSyncCard';
import { feedbackIssueUrl, CHANGELOG_URL } from '../../utils/feedback';
import { decodeTransferCode, encodeTransferCode } from '../../utils/playPlus';
import { compareWithFriend, type FriendRace } from '../../utils/nextPack';
import { DEFAULT_VISUAL_THEME, VISUAL_THEMES } from '../../constants/themes';
import type { CloudSyncStatus } from '../../hooks/useCloudSync';
import type { User } from 'firebase/auth';

interface SettingsViewProps {
  state: TrackerState;
  canUndo: boolean;
  onUndo: () => void;
  onUpdateSettings: (patch: Partial<TrackerState['settings']>) => void;
  onRunAutoSync: () => void;
  onMarkExported: () => void;
  onImportState: (incoming: TrackerState) => void;
  onResetSection: (section: 'checklist' | 'trophies' | 'journal' | 'all') => void;
  onNotify: (title: string, detail?: string, tone?: 'info' | 'success' | 'warning') => void;
  cloudUser: User | null;
  cloudStatus: CloudSyncStatus;
  cloudLastSyncedAt: string | null;
  cloudError: string | null;
  onCloudSignIn: () => void;
  onCloudSignOut: () => void;
  onCloudSyncNow: () => void;
  onCloudDeleteCopy: () => void;
  onNavigate?: (section: NavSection) => void;
  onReplayTour?: () => void;
}

/** Toggle that acts on tap, so its explanation lives on an adjacent ? button. */
function ExplainedToggle({ explanation, ...toggle }: {
  explanation: Explanation;
  label: string; description?: string; checked: boolean; onChange: (val: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <div className="min-w-0 flex-1"><GlassToggle {...toggle} /></div>
      <ExplainInfoButton className="-mr-2 shrink-0" explanation={explanation} />
    </div>
  );
}

export function SettingsView({
  state,
  canUndo,
  onUndo,
  onUpdateSettings,
  onRunAutoSync,
  onMarkExported,
  onImportState,
  onResetSection,
  onNotify,
  cloudUser,
  cloudStatus,
  cloudLastSyncedAt,
  cloudError,
  onCloudSignIn,
  onCloudSignOut,
  onCloudSyncNow,
  onCloudDeleteCopy,
  onNavigate,
  onReplayTour,
}: SettingsViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [transferCode, setTransferCode] = useState('');
  const [friendRace, setFriendRace] = useState<FriendRace | null>(null);
  const [tileCacheStats, setTileCacheStats] = useState<{ count: number; max: number } | null>(null);
  const [resetTarget, setResetTarget] = useState<'checklist' | 'trophies' | 'journal' | 'all' | null>(null);
  // Local draft so Hours-per-day can be cleared while typing a new value;
  // null means "show the saved setting". Cleared whenever the saved value
  // changes (including our own clamped update) and on blur.
  const [hoursDraft, setHoursDraft] = useState<string | null>(null);
  useEffect(() => { setHoursDraft(null); }, [state.settings.deadlineHoursPerDay]);
  const [pendingImport, setPendingImport] = useState<{
    state: TrackerState;
    summary: { trophies: number; checklist: number; journal: number; savedAt: string };
  } | null>(null);

  useEffect(() => {
    const sw = navigator.serviceWorker?.controller;
    if (!sw) return;
    const ch = new MessageChannel();
    ch.port1.onmessage = (e) => {
      if (e.data?.ok && typeof e.data.count === 'number') {
        setTileCacheStats({ count: e.data.count, max: e.data.max ?? 2500 });
      }
    };
    sw.postMessage({ type: 'GET_TILE_CACHE_STATS' }, [ch.port2]);
  }, []);

  const handleClearTileCache = async () => {
    try {
      const sw = navigator.serviceWorker?.controller;
      if (sw) {
        await new Promise<void>((resolve) => {
          const ch = new MessageChannel();
          ch.port1.onmessage = () => resolve();
          sw.postMessage({ type: 'CLEAR_TILE_CACHE' }, [ch.port2]);
          window.setTimeout(resolve, 600);
        });
      }
      if ('caches' in window) await caches.delete('gta6-tiles-v1');
      setTileCacheStats({ count: 0, max: tileCacheStats?.max ?? 2500 });
      onNotify('Map cache cleared', 'Cached map tiles were removed safely.', 'info');
    } catch {
      onNotify('Could not clear cache', 'Please try again.', 'warning');
    }
  };


  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onNotify('File too large', 'Backup JSON must be 2 MB or smaller.', 'warning');
      e.target.value = '';
      return;
    }
    try {
      const text = await file.text();
      const result = validateBackupJson(text);
      if (!result.valid || !result.state || !result.summary) {
        onNotify('Invalid backup file', result.error ?? 'JSON validation failed.', 'warning');
      } else {
        setPendingImport({ state: result.state, summary: result.summary });
      }
    } catch {
      onNotify('Failed to read file', 'Please choose a valid JSON backup.', 'warning');
    } finally {
      e.target.value = '';
    }
  };

  const escapeHtml = (str: string) =>
    str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const handlePrintRemaining = () => {
    const remainingChecklist = [...CHECKLIST_ITEMS]
      .sort((a, b) => a.officialOrder - b.officialOrder)
      .filter((c) => !state.checklist[c.id]?.completed);
    const remainingTrophies = TROPHIES.filter((t) => !state.trophies[t.id]?.unlocked);

    const html = `<!doctype html><html><head><title>GTA VI — Remaining Checklist</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; color: #0f172a; padding: 28px; max-width: 820px; margin: 0 auto; }
  h1 { font-size: 20px; margin-bottom: 4px; }
  .meta { font-size: 12px; color: #64748b; margin-bottom: 18px; }
  h2 { font-size: 14px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-top: 22px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #e2e8f0; }
  .box { display:inline-block; width:12px; height:12px; border:1px solid #64748b; border-radius:3px; vertical-align:middle; }
</style></head><body>
<h1>GTA VI — Remaining Completion Checklist</h1>
<div class="meta">Generated ${new Date().toLocaleString()} · ${remainingChecklist.length} Story 100% items remaining · ${remainingTrophies.length} Trophies remaining</div>
<h2>Remaining Story 100% (${remainingChecklist.length})</h2>
<table><thead><tr><th></th><th>#</th><th>Requirement</th><th>Progress</th><th>Weight</th></tr></thead><tbody>
${remainingChecklist.map((c) => `<tr><td><span class="box"></span></td><td>${c.officialOrder}</td><td>${escapeHtml(c.name)}</td><td>${formatNumber(state.checklist[c.id]?.current ?? 0, c.isCurrency)} / ${formatNumber(c.requiredCount, c.isCurrency)}</td><td>${c.weightPercent}%</td></tr>`).join('')}
</tbody></table>
<h2>Remaining PS5 Trophies (${remainingTrophies.length})</h2>
<table><thead><tr><th></th><th>Grade</th><th>Trophy</th><th>How to Unlock</th></tr></thead><tbody>
${remainingTrophies.map((t) => `<tr><td><span class="box"></span></td><td style="text-transform:uppercase;font-weight:600">${escapeHtml(t.grade)}</td><td><strong>${escapeHtml(t.name)}</strong></td><td>${escapeHtml(t.unlockExplanation)}</td></tr>`).join('')}
</tbody></table>
</body></html>`;

    const win = window.open('', '_blank', 'width=900,height=720');
    if (!win) {
      onNotify('Popup blocked', 'Allow popups to open the printable summary.', 'warning');
      return;
    }
    win.opener = null;
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    window.setTimeout(() => win.print(), 250);
  };

  const handleExport = () => {
    try {
      exportStateAsJson(state);
    } catch {
      onNotify('Could not export backup', 'The backup file could not be created — please try again.', 'warning');
      return;
    }
    onMarkExported();
    onNotify('Backup exported', 'Saved JSON snapshot to downloads.', 'success');
  };

  const unsavedChangesSinceExport =
    !state.settings.lastExportedAt ||
    new Date(state.lastSavedAt).getTime() - new Date(state.settings.lastExportedAt).getTime() > 5000;

  return (
    <div className="space-y-4">
      <CloudSyncCard
        user={cloudUser}
        status={cloudStatus}
        lastSyncedAt={cloudLastSyncedAt}
        errorMsg={cloudError}
        onSignIn={onCloudSignIn}
        onSignOut={onCloudSignOut}
        onSyncNow={onCloudSyncNow}
        onDeleteCloudCopy={onCloudDeleteCopy}
      />

      {/* Focus: 100% Completion vs Platinum Trophy — one toggle, shared progress */}
      <section className="glass-card p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold tracking-tight">Focus</h2>
            <p className="text-xs text-[var(--text-muted)]">
              One switch reprioritises the whole app. Progress is shared either way — nothing is lost switching.
            </p>
          </div>
          <ExplainInfoButton className="-mr-2 -mt-2 shrink-0" explanation={{
            title: 'Focus',
            meaning: 'This picks your main goal: finishing the story to 100%, or earning every trophy for the Platinum. The app then puts the most useful tasks for that goal first.',
            action: 'Use the switch below to change goal any time. Your ticks and progress are shared, so switching never loses anything.',
          }} />
        </div>
        <div className="divide-y divide-[var(--border-hairline)]">
          <ExplainedToggle
            explanation={{
              title: 'Platinum Trophy focus',
              meaning: 'On means Home, Fast, Map and Trophies point you at trophy progress first. Off means they point you at 100% story completion first.',
              action: 'Tap the switch to flip your main goal. Nothing is deleted either way — only the order of suggestions changes.',
            }}
            label="Platinum Trophy focus"
            description={
              state.settings.focusMode === 'platinum'
                ? 'On: Home, Fast, Map & Trophies guide you to the Platinum first.'
                : 'Off: app focuses on 100% completion. Turn on to chase trophies first.'
            }
            checked={state.settings.focusMode === 'platinum'}
            onChange={(val) => {
              onUpdateSettings({ focusMode: val ? 'platinum' : 'completion' });
              onNotify(
                val ? 'Platinum focus on' : '100% completion focus on',
                val
                  ? 'Fast, Map and Trophies now prioritise trophy progress.'
                  : 'Back to full 100% completion prioritisation.',
                'info',
              );
            }}
          />
        </div>
      </section>

      <section className="glass-card p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold tracking-tight">Coach</h2>
            <p className="text-xs text-[var(--text-muted)]">
              On-device analysis only — no AI service, no API, works offline. Watches your chunk mix,
              watches burnout risk and reprioritises Fast and Map as you tick or skip.
            </p>
          </div>
          <ExplainInfoButton className="-mr-2 -mt-2 shrink-0" explanation={{
            title: 'Coach',
            meaning: 'A helper that runs only on this device — no AI service and nothing sent online. It watches your recent chunk mix, warns if you may be burning out, and reorders suggestions.',
            action: 'Leave it on for smarter suggestions, or turn it off below if you prefer a fixed order. It works offline either way.',
          }} />
        </div>
        <div className="divide-y divide-[var(--border-hairline)]">
          <ExplainedToggle
            explanation={{
              title: 'Coach engine',
              meaning: 'On shows the Coach card, alerts and session plan, and lets Coach reorder Fast and Map as you tick or skip tasks. Off hides all of that.',
              action: 'Tap the switch to turn Coach on or off. Your progress itself is never changed by this.',
            }}
            label="Coach engine"
            description={state.settings.coachEnabled !== false
              ? 'On: Coach card, alerts, session plan and burnout protection active.'
              : 'Off: no Coach analysis or automatic reprioritising.'}
            checked={state.settings.coachEnabled !== false}
            onChange={(val) => {
              onUpdateSettings({ coachEnabled: val });
              onNotify(val ? 'Coach on' : 'Coach off', val ? 'Live on-device analysis resumed.' : 'Coach card and alerts hidden.', 'info');
            }}
          />
        </div>
      </section>

      <section className="glass-card p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold tracking-tight">Deadline Plan</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Daily targets for Platinum + 100% by your date. Quotas recalculate from your
              real progress every day — behind today means a bigger target tomorrow.
            </p>
          </div>
          <ExplainInfoButton className="-mr-2 -mt-2 shrink-0" explanation={{
            title: 'Deadline Plan',
            meaning: 'Splits what is left — story %, trophies, pins and Fast chunks — over the playing days to your deadline, and shows today\'s target on Home and Fast. Fast mixes task types and puts missable and trophy-critical chunks first.',
            action: 'Set your date and hours per day below. Turn it off to hide the plan everywhere.',
          }} />
        </div>
        <div className="divide-y divide-[var(--border-hairline)]">
          <ExplainedToggle
            explanation={{
              title: 'Deadline Plan on/off',
              meaning: 'On shows daily targets and today list on Home and Fast, deadline banners and ordering in Trophies and Missables, and chapter pace. Off completely restores the older UI everywhere — Fast keeps its anti-burnout shuffle and chunk caps, just without deadline boosts. Your saved date and hours are kept.',
              action: 'Tap the switch to turn the plan on or off. Progress is never changed.',
            }}
            label="Deadline Plan"
            description={state.settings.deadlinePlanEnabled !== false
              ? 'On: daily targets, today list and deadline ordering everywhere.'
              : 'Off: older UI restored — no targets, banners or deadline ordering. Your date is saved.'}
            checked={state.settings.deadlinePlanEnabled !== false}
            onChange={(val) => {
              onUpdateSettings({ deadlinePlanEnabled: val });
              onNotify(val ? 'Deadline Plan on' : 'Deadline Plan off',
                val ? 'Daily targets and deadline ordering restored.' : 'Older UI restored everywhere. Date and hours kept for when you turn it back on.', 'info');
            }}
          />
        </div>
        {state.settings.deadlinePlanEnabled !== false && (
        <div className="mt-3 grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-3">
          <label className="block min-w-0">
            <span className="text-xs font-semibold text-[var(--text-muted)]">Deadline date</span>
            <input type="date" aria-label="Deadline date"
              value={state.settings.deadlineDate ?? '2027-01-03'}
              onChange={(e) => { if (e.target.value) onUpdateSettings({ deadlineDate: e.target.value }); }}
              className="mt-1 min-h-11 w-full min-w-0 rounded-2xl glass-well px-2 text-base font-semibold outline-none" />
          </label>
          <label className="block min-w-0">
            <span className="text-xs font-semibold text-[var(--text-muted)]">Hours per day</span>
            <input type="number" aria-label="Hours per day" min={1} max={16} step={1} inputMode="numeric"
              value={hoursDraft ?? String(state.settings.deadlineHoursPerDay ?? 7)}
              onBlur={() => setHoursDraft(null)}
              onChange={(e) => {
                setHoursDraft(e.target.value);
                if (e.target.value.trim() === '') return; // clearing to retype; keep saved value
                const v = Math.min(16, Math.max(1, Math.round(Number(e.target.value) || 7)));
                onUpdateSettings({ deadlineHoursPerDay: v });
              }}
              className="mt-1 min-h-11 w-full min-w-0 rounded-2xl glass-well px-2 text-base font-semibold outline-none" />
          </label>
        </div>
        )}
      </section>

      <section className="glass-card p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold tracking-tight">Help</h2>
            <p className="text-xs text-[var(--text-muted)]">
              30-second tour of Home, Fast and Map. Tip: tap any stat or the ? icons anywhere to see what it means.
            </p>
          </div>
          <ExplainInfoButton className="-mr-2 -mt-2 shrink-0" explanation={{
            title: 'Help',
            meaning: 'A short guided tour of the main tabs, plus these ? explanations all over the app for anything that is not obvious.',
            action: 'Tap Replay app tour to see the tour again, or tap any ? or stat anywhere for a plain-language explanation.',
          }} />
        </div>
        <div className="mt-3 flex items-center gap-1">
          <button type="button" onClick={onReplayTour} className="glass-pill min-h-11 px-4 text-sm font-bold">
            Replay app tour
          </button>
          <ExplainInfoButton explanation={{
            title: 'Replay app tour',
            meaning: 'Starts the 30-second walkthrough of Home, Fast and Map again, just like the first time you opened the app.',
            action: 'Tap it if you want a refresher. It does not change any progress or settings.',
          }} />
        </div>
      </section>

      {/* Appearance */}
      <section className="glass-card p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-1">
            <div>
              <h2 className="text-base font-bold tracking-tight">Appearance</h2>
              <p className="text-xs text-[var(--text-muted)]">
                First-class light &amp; dark frosted glass across every screen.
              </p>
            </div>
            <ExplainInfoButton className="-mt-2 shrink-0" explanation={{
              title: 'Appearance',
              meaning: 'How the app looks and feels: light or dark, how tight the spacing is, text size, sound, and comfort options like high contrast.',
              action: 'Change anything here freely — it only affects this app on this device, never your game progress.',
            }} />
          </div>
          {canUndo && (
            <span className="inline-flex items-center gap-1">
              <button onClick={onUndo} className="glass-pill inline-flex min-h-11 items-center gap-1.5 px-3 text-xs font-semibold text-[var(--accent-primary-ink)]">
                <Undo2 className="h-3.5 w-3.5" /> Undo
              </button>
              <ExplainInfoButton explanation={{
                title: 'Undo',
                meaning: 'Takes back your last change in the tracker, such as a tick, a reset or an import. It only appears when there is something to undo.',
                action: 'Tap Undo right after a mistake. Once you make another change, the older one can no longer be undone.',
              }} />
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
        <GlassSegmentedControl<ThemeMode>
          fullWidth
          ariaLabel="Color scheme"
          value={state.settings.theme}
          onChange={(mode) => onUpdateSettings({ theme: mode })}
          options={[
            { value: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5" /> },
            { value: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5" /> },
            { value: 'system', label: 'System', icon: <Monitor className="h-3.5 w-3.5" /> },
          ]}
        />
          </div>
          <ExplainInfoButton className="-mr-2 shrink-0" explanation={{
            title: 'Theme: Light, Dark or System',
            meaning: 'Light is bright, Dark is easier at night, and System automatically follows your phone or computer setting.',
            action: 'Tap Light, Dark or System to preview it instantly. Pick whichever is easiest on your eyes.',
          }} />
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[14px] font-medium">Accent colours</div>
              <div className="text-xs text-[var(--text-muted)]">Works with Light, Dark and System above.</div>
            </div>
            <ExplainInfoButton className="-mr-2" explanation={{
              title: 'Accent colours',
              meaning: 'Nine colour themes for buttons, rings and highlights. They combine with Light, Dark or System — pick a colour, then pick how bright the app is.',
              action: 'Tap a colour to preview it instantly. It only changes looks, never progress.',
            }} />
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Accent colours">
            {VISUAL_THEMES.map((theme) => {
              const active = (state.settings.visualTheme ?? DEFAULT_VISUAL_THEME) === theme.id;
              return (
                <button key={theme.id} type="button" role="radio" aria-checked={active}
                  onClick={() => onUpdateSettings({ visualTheme: theme.id })}
                  className={`min-h-11 rounded-2xl border px-2 py-2 text-left transition active:scale-95 ${active ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/40' : 'border-[var(--border-hairline)]'}`}>
                  <span className="flex gap-1" aria-hidden>
                    {[theme.preview.primary, theme.preview.secondary, theme.preview.accent].map((c) => (
                      <span key={c} className="h-3.5 w-3.5 rounded-full border border-white/50" style={{ background: c }} />
                    ))}
                  </span>
                  <span className="mt-1 block text-xs font-bold">{theme.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Preferences Toggles */}
        <div className="divide-y divide-[var(--border-hairline)] pt-1 border-t border-[var(--border-hairline)]">
          <ExplainedToggle
            explanation={{ title: 'Checklist and Trophy Auto-Sync', meaning: 'Some checklist goals and trophies are linked. With this on, meeting a checklist target also marks the linked trophy for you, so you do not have to tick both places.', action: 'Leave it on to save double-ticking. Turn it off only if you want to mark trophies yourself.' }}
            label="Checklist ↔ Trophy Auto-Sync"
            description="Automatically updates linked trophies when checklist targets are met."
            checked={state.settings.autoSyncEnabled}
            onChange={(val) => onUpdateSettings({ autoSyncEnabled: val })}
          />
          <ExplainedToggle
            explanation={{ title: 'Spoiler-Free Mode', meaning: 'Hidden trophy names and details stay blurred so the story is not spoiled. You reveal one only when you choose to tap it.', action: 'Keep it on while playing the story. Turn it off when you want to see every trophy detail at once.' }}
            label="Spoiler-Free Mode"
            description="Blurs hidden trophy details until you tap to reveal."
            checked={state.settings.spoilerFree}
            onChange={(val) => onUpdateSettings({ spoilerFree: val })}
          />
          <ExplainedToggle
            explanation={{ title: 'Compact Mode', meaning: 'Rows and cards sit closer together, so more fits on screen and one-handed ticking is faster.', action: 'Turn it on if you like dense lists, off if you prefer bigger, airier spacing.' }}
            label="Compact Mode"
            description="Tighter spacing for fast one-handed updates."
            checked={state.settings.compactMode}
            onChange={(val) => onUpdateSettings({ compactMode: val })}
          />
          <ExplainedToggle
            explanation={{ title: 'Celebrations', meaning: 'A confetti celebration pops up when you reach 100% completion or earn the Platinum trophy.', action: 'Leave it on for the big moment, or turn it off for a calmer app.' }}
            label="Celebrations"
            description="Confetti modal when completing 100% or earning Platinum."
            checked={state.settings.celebrationsEnabled}
            onChange={(val) => onUpdateSettings({ celebrationsEnabled: val })}
          />
          <ExplainedToggle
            explanation={{ title: 'Sound Effects', meaning: 'Small synthesized sounds play when you tap, tick and complete things. They are made by the app itself — no audio files are downloaded.', action: 'Turn it off for silence. Use Test Sound below to hear an example first.' }}
            label="Sound Effects"
            description="Subtle synthesized UI audio feedback."
            checked={state.settings.soundEnabled !== false}
            onChange={(val) => {
              onUpdateSettings({ soundEnabled: val });
              if (val) playSfx('toggleOn', true);
            }}
          />
          <ExplainedToggle
            explanation={{ title: 'Vibration', meaning: 'A short buzz when you tap Done and other buttons, on phones that support it. iPhone Safari does not allow web vibration, so nothing happens there.', action: 'Turn it off if the buzzing annoys you. Sound Effects above is separate.' }}
            label="Vibration"
            description="Buzz on Done and taps, where the phone allows it."
            checked={state.settings.vibrationEnabled !== false}
            onChange={(val) => onUpdateSettings({ vibrationEnabled: val })}
          />
          <ExplainedToggle
            explanation={{ title: 'Backup reminder', meaning: 'Once a week, Home reminds you to export a backup if your progress is only on this device and your last export is old. Signing in for cloud sync also stops the reminder.', action: 'Leave it on for safety, or turn it off if you back up another way.' }}
            label="Backup Reminder"
            description="Weekly nudge on Home when a backup export is due."
            checked={state.settings.backupReminderEnabled !== false}
            onChange={(val) => onUpdateSettings({ backupReminderEnabled: val })}
          />
          <ExplainedToggle
            explanation={{ title: 'High Contrast', meaning: 'Borders and labels get stronger and darker or lighter, making text easier to read against the frosted glass.', action: 'Turn it on if text looks washed out, especially outdoors or in bright light.' }}
            label="High Contrast"
            description="Strengthens borders and label contrast across all presets."
            checked={Boolean(state.settings.highContrast)}
            onChange={(val) => onUpdateSettings({ highContrast: val })}
          />
          <ExplainedToggle
            explanation={{ title: 'Reduced Transparency', meaning: 'Cards become solid instead of see-through blurred glass, which can be easier to read and gentler on older phones.', action: 'Turn it on if the blur bothers your eyes or the app feels slow.' }}
            label="Reduced Transparency"
            description="Uses solid frosted surfaces instead of backdrop blur."
            checked={Boolean(state.settings.reducedTransparency)}
            onChange={(val) => onUpdateSettings({ reducedTransparency: val })}
          />
          <div className="py-3.5 flex items-center justify-between gap-4">
            <div>
              <div className="text-[14px] font-medium">Text Size</div>
              <div className="text-xs text-[var(--text-muted)]">Scales typography cleanly.</div>
            </div>
            <span className="inline-flex items-center gap-1">
            <GlassSegmentedControl<'sm' | 'md' | 'lg' | 'xl'>
              ariaLabel="Text size"
              value={state.settings.fontSize ?? 'md'}
              onChange={(sz) => onUpdateSettings({ fontSize: sz })}
              options={[
                { value: 'sm', label: 'S' },
                { value: 'md', label: 'M' },
                { value: 'lg', label: 'L' },
                { value: 'xl', label: 'XL' },
              ]}
            />
            <ExplainInfoButton className="-mr-2 shrink-0" explanation={{
              title: 'Text Size',
              meaning: 'S is small text, M is the normal size, L is bigger, and XL is the biggest — an accessibility mode for easier reading.',
              action: 'Tap S, M, L or XL and check readability. XL helps most if small labels are hard to read.',
            }} />
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          {onNavigate && (
            <>
              <span className="inline-flex items-center gap-1">
                <button onClick={() => onNavigate('legal')} className="glass-pill inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs font-semibold">
                  <Scale className="h-3.5 w-3.5" /> Legal &amp; Privacy
                </button>
                <ExplainInfoButton explanation={{
                  title: 'Legal & Privacy',
                  meaning: 'Opens the page explaining that this is an unofficial fan app, what data is stored, how to delete it, and who made the map and libraries it uses.',
                  action: 'Tap Legal & Privacy to read it. Nothing changes just by opening it.',
                }} />
              </span>
            </>
          )}
          <span className="inline-flex items-center gap-1">
            <button onClick={() => playSfx('complete', true)} className="glass-pill inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs font-semibold">
              <Volume2 className="h-3.5 w-3.5" /> Test Sound
            </button>
            <ExplainInfoButton explanation={{
              title: 'Test Sound',
              meaning: 'Plays one example of the app sound effects so you can hear the volume and style.',
              action: 'Tap it to listen. If it is too much, turn Sound Effects off above.',
            }} />
          </span>
          <span className="inline-flex items-center gap-1">
            <button onClick={onRunAutoSync} className="glass-pill inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs font-semibold text-[var(--accent-secondary-ink)]">
              <RefreshCw className="h-3.5 w-3.5" /> Sync Trophies
            </button>
            <ExplainInfoButton explanation={{
              title: 'Sync Trophies',
              meaning: 'Runs the checklist-to-trophy link check right now: any trophy whose checklist target you already met gets marked as earned.',
              action: 'Tap it if trophies look out of step with your checklist. It never un-earns a trophy.',
            }} />
          </span>
        </div>
      </section>

      <section className="glass-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-bold tracking-tight">Feedback</h2>
          <ExplainInfoButton className="-my-2" explanation={{ title: 'Feedback', meaning: 'Opens a prefilled GitHub issue so bugs and wrong pins can be fixed. No tracker account or backend is involved; you review the text before submitting on GitHub.', action: 'Pick bug, wrong pin or feature. For a pin, reporting from the pin card itself pre-fills its exact details.' }} />
        </div>
        <p className="text-xs text-[var(--text-muted)]">Found a bug or a wrong pin? Report it — prefilled, takes a minute.</p>
        <div className="flex flex-wrap gap-2">
          <a href={feedbackIssueUrl('bug')} target="_blank" rel="noopener noreferrer" className="glass-pill inline-flex min-h-11 items-center px-4 text-xs font-semibold">Report a bug</a>
          <a href={feedbackIssueUrl('wrong-pin')} target="_blank" rel="noopener noreferrer" className="glass-pill inline-flex min-h-11 items-center px-4 text-xs font-semibold">Report a wrong pin</a>
          <a href={feedbackIssueUrl('feature')} target="_blank" rel="noopener noreferrer" className="glass-pill inline-flex min-h-11 items-center px-4 text-xs font-semibold">Suggest a feature</a>
          <a href={CHANGELOG_URL} target="_blank" rel="noopener noreferrer" className="glass-pill inline-flex min-h-11 items-center px-4 text-xs font-semibold">What's new · v{APP_VERSION}</a>
        </div>
      </section>

      {/* Backups, Print & Reset */}
      <section className="glass-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <HardDrive className="h-5 w-5 text-[var(--accent-secondary-ink)]" />
            <div>
              <h2 className="text-base font-bold tracking-tight">Backups &amp; Data</h2>
              <p className="text-xs text-[var(--text-muted)]">Export JSON snapshots, print remaining items, or reset.</p>
            </div>
            <ExplainInfoButton className="-mt-2 shrink-0" explanation={{
              title: 'Backups & Data',
              meaning: 'Your safety net: save a copy of all progress to a file, restore one, print what is left, clear the map cache, or reset sections.',
              action: 'Export a backup before big changes or switching phones. Reset options are at the bottom of this card.',
            }} />
          </div>
          <Explainable className="shrink-0 rounded-full" explanation={{
            title: cloudError ? 'Sync issue' : 'Saved time',
            meaning: cloudError
              ? 'The last cloud sync ran into a problem, so your newest changes may only be on this device right now.'
              : 'The time your progress was last saved on this device. Saving happens automatically as you tick things.',
            action: cloudError
              ? 'Check your connection, then use Sync Now in the Cloud Sync card above. Export a backup below to be safe.'
              : 'No action needed. Export a backup below if you want a copy outside the app.',
          }}>
            <GlassBadge tone={cloudError ? 'danger' : 'success'}>
              {cloudError ? 'Sync issue' : `Saved ${formatDateTime(state.lastSavedAt)}`}
            </GlassBadge>
          </Explainable>
        </div>

        {unsavedChangesSinceExport && state.history.length > 0 && (
          <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1">
              New changes since your last JSON export.
              <ExplainInfoButton className="-my-2" explanation={{
                title: 'New changes since last export',
                meaning: 'You have ticked or changed things after your last backup file was made, so that file no longer matches your current progress.',
                action: 'Tap Export now to save a fresh backup file, or ignore it if cloud sync is on.',
              }} />
            </span>
            <button
              onClick={handleExport}
              className="inline-flex min-h-11 items-center font-semibold underline"
            >
              Export now
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1">
            <button
              onClick={handleExport}
              className="glass-primary inline-flex min-h-11 items-center gap-2 px-4 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" /> Export JSON
            </button>
            <ExplainInfoButton explanation={{
              title: 'Export JSON',
              meaning: 'Downloads one backup file containing all your progress, notes, pins and journal. JSON is just a plain text format the app can read back.',
              action: 'Tap Export JSON and keep the file somewhere safe. Use Import JSON to restore it later or on another device.',
            }} />
          </span>
          <span className="inline-flex items-center gap-1">
            <button onClick={() => fileRef.current?.click()} className="glass-pill inline-flex min-h-11 items-center gap-2 px-4 text-xs font-semibold">
              <Upload className="h-3.5 w-3.5" /> Import JSON
            </button>
            <ExplainInfoButton explanation={{
              title: 'Import JSON',
              meaning: 'Restores progress from a backup file you exported earlier. The app checks the file first and shows what is inside before anything changes.',
              action: 'Tap Import JSON, pick your backup file, review the summary, then confirm. Export your current progress first if unsure.',
            }} />
          </span>
          <input ref={fileRef} type="file" accept="application/json,.json" onChange={handleFileChange} className="hidden" />
          <span className="inline-flex items-center gap-1">
            <button onClick={handlePrintRemaining} className="glass-pill inline-flex min-h-11 items-center gap-2 px-4 text-xs font-semibold">
              <Printer className="h-3.5 w-3.5" /> Print PDF
            </button>
            <ExplainInfoButton explanation={{
              title: 'Print PDF',
              meaning: 'Opens a clean printable list of everything you still have left: remaining 100% items and trophies, with tick boxes.',
              action: 'Tap Print PDF, then print it or save it as a PDF from the print window. Allow popups if nothing opens.',
            }} />
          </span>
          <span className="inline-flex items-center gap-1">
            <button onClick={() => void handleClearTileCache()} className="glass-pill inline-flex min-h-11 items-center gap-2 px-4 text-xs font-semibold text-[var(--text-secondary)]">
              <Trash2 className="h-3.5 w-3.5" /> Clear Map Cache{tileCacheStats ? ` (${tileCacheStats.count})` : ''}
            </button>
            <ExplainInfoButton explanation={{
              title: 'Clear Map Cache',
              meaning: `Map pictures are stored on this device so the map loads fast and offline${tileCacheStats ? ` — currently ${tileCacheStats.count} stored pieces` : ''}. Clearing deletes only those pictures, never your progress or pins.`,
              action: 'Tap it to free space or fix a broken-looking map. Tiles download again next time you open the map.',
            }} />
          </span>
        </div>

        <div className="space-y-2 rounded-2xl glass-well p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold">Transfer code (phone ↔ iPad, offline)</span>
            <ExplainInfoButton className="-my-2" explanation={{
              title: 'Transfer code',
              meaning: 'A compact code with checklist counts, unlocked trophies and found pins. Copy it here, paste it on the other device, tap Apply. Applying only ever raises counts and adds ticks — it never removes progress. Journal/photos/settings are not in the code; use Export JSON for a full backup. A QR was skipped because real progress quickly exceeds QR capacity.',
              action: 'Tap Copy my code, paste it on the other device, then Apply code there.',
            }} />
          </div>
          <textarea value={transferCode} onChange={(e) => setTransferCode(e.target.value)}
            aria-label="Transfer code" rows={3} placeholder="Paste a transfer code here, or copy yours below"
            className="w-full rounded-2xl bg-slate-900/5 p-3 text-base outline-none dark:bg-white/10" />
          <div className="flex gap-2">
            <button type="button" className="glass-primary min-h-11 min-w-0 flex-1 whitespace-nowrap px-3 text-xs font-bold"
              onClick={async () => {
                const code = encodeTransferCode(state);
                setTransferCode(code);
                try { await navigator.clipboard.writeText(code); onNotify('Transfer code copied', 'Paste it on your other device.', 'success'); }
                catch { onNotify('Transfer code ready', 'Copy it from the box above.', 'info'); }
              }}>
              Copy my code
            </button>
            <button type="button" className="glass-pill min-h-11 min-w-0 flex-1 whitespace-nowrap px-3 text-xs font-bold"
              onClick={() => {
                const decoded = decodeTransferCode(transferCode);
                if (!decoded) { onNotify('Code not recognised', 'Check you pasted the whole GTA6- code.', 'warning'); return; }
                const checklist = { ...state.checklist };
                for (const [id, count] of Object.entries(decoded.checklist)) {
                  const item = CHECKLIST_ITEMS.find((i) => i.id === id);
                  if (!item || typeof count !== 'number') continue;
                  const cur = checklist[id]?.current ?? 0;
                  const next = Math.max(cur, Math.min(item.requiredCount, Math.round(count)));
                  checklist[id] = {
                    current: next,
                    completed: next >= item.requiredCount,
                    subChecked: checklist[id]?.subChecked ?? [],
                    note: checklist[id]?.note ?? '',
                    customStatus: checklist[id]?.customStatus,
                  };
                }
                const trophies = { ...state.trophies };
                for (const id of decoded.trophies) {
                  if (trophies[id]) trophies[id] = { ...trophies[id], unlocked: true, status: 'completed' };
                }
                onImportState({
                  ...state,
                  checklist,
                  trophies,
                  hiddenPinIds: [...new Set([...state.hiddenPinIds, ...decoded.pins])],
                  settings: { ...state.settings, currentChapter: Math.max(state.settings.currentChapter, Math.min(6, decoded.chapter)) as TrackerState['settings']['currentChapter'] },
                });
                onNotify('Transfer applied', 'Counts only went up — nothing was removed. Undo is available.', 'success');
              }}>
              Apply code
            </button>
          </div>
          <div className="flex items-center gap-1 pt-1">
            <button type="button" className="glass-pill min-h-11 min-w-0 flex-1 whitespace-nowrap px-3 text-xs font-bold"
              onClick={() => {
                const decoded = decodeTransferCode(transferCode);
                if (!decoded) { setFriendRace(null); onNotify('Code not recognised', 'Paste your friend’s whole GTA6- code, then tap Compare.', 'warning'); return; }
                setFriendRace(compareWithFriend(state, decoded));
              }}>
              Compare with friend (race %)
            </button>
            <ExplainInfoButton className="-mr-2" explanation={{
              title: 'Compare with friend',
              meaning: 'Paste a friend’s transfer code and tap Compare to race: Story 100%, trophies and pins found, side by side. Comparing never changes your progress — only Apply code does that.',
              action: 'Ask your friend to tap Copy my code and send it to you, paste it above, then Compare.',
            }} />
          </div>
          {friendRace && (
            <Explainable className="block w-full space-y-2 rounded-2xl glass-well p-3" explanation={{
              title: 'Friend race',
              meaning: `You are at ${friendRace.mine.percent.toFixed(1)}%, your friend at ${friendRace.friend.percent.toFixed(1)}%. ${friendRace.leader === 'tied' ? 'Dead tied.' : friendRace.leader === 'you' ? `You lead by ${Math.abs(friendRace.percentLead).toFixed(1)}%.` : `Your friend leads by ${Math.abs(friendRace.percentLead).toFixed(1)}%.`} Trophies and pins found are shown too.`,
              action: 'Nothing to tap — this is just the scoreboard. Your progress was not changed.',
            }}>
              <span className="block text-xs font-bold">
                {friendRace.leader === 'tied' ? '🏁 Dead tied!' : friendRace.leader === 'you' ? `🏆 You lead by ${Math.abs(friendRace.percentLead).toFixed(1)}%` : `😤 Friend leads by ${Math.abs(friendRace.percentLead).toFixed(1)}%`}
              </span>
              {([['You', friendRace.mine], ['Friend', friendRace.friend]] as const).map(([label, side]) => (
                <span key={label} className="block">
                  <span className="flex justify-between text-xs font-semibold tabular-nums">
                    <span>{label}</span>
                    <span>{side.percent.toFixed(1)}% · {side.trophies}/55 trophies · {side.pinsFound.toLocaleString()} pins</span>
                  </span>
                  <span className="mt-1 block h-2 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                    <span className="block h-full rounded-full bg-[var(--accent-primary)]" style={{ width: `${Math.min(100, side.percent)}%` }} />
                  </span>
                </span>
              ))}
            </Explainable>
          )}
        </div>

        <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
          <div className="flex items-center gap-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">Reset</div>
            <ExplainInfoButton className="-my-2" explanation={{
              title: 'Reset options',
              meaning: 'Each button clears one part of your tracker: Story 100% ticks, Trophy unlocks, Journal entries, or absolutely everything. Settings and your game save are not touched.',
              action: 'Export a backup first. After a reset you can tap Undo right away if it was a mistake.',
            }} />
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1">
              <button onClick={() => setResetTarget('checklist')} className="glass-pill inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs font-medium hover:text-rose-500">
                <RotateCcw className="h-3.5 w-3.5" /> Story 100%
              </button>
              <ExplainInfoButton explanation={{ title: 'Reset Story 100%', meaning: 'Clears every Story 100% checklist tick and count, back to zero. Trophies, journal and map pins stay as they are.', action: 'Tap Story 100% only if you are starting the checklist over. You will be asked to confirm, and Undo works right after.' }} />
            </span>
            <span className="inline-flex items-center gap-1">
              <button onClick={() => setResetTarget('trophies')} className="glass-pill inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs font-medium hover:text-rose-500">
                <RotateCcw className="h-3.5 w-3.5" /> Trophies
              </button>
              <ExplainInfoButton explanation={{ title: 'Reset Trophies', meaning: 'Marks every trophy as not earned again. Your checklist, journal and map pins stay as they are.', action: 'Tap Trophies only if you are starting the trophy hunt over. You will be asked to confirm, and Undo works right after.' }} />
            </span>
            <span className="inline-flex items-center gap-1">
              <button onClick={() => setResetTarget('journal')} className="glass-pill inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs font-medium hover:text-rose-500">
                <RotateCcw className="h-3.5 w-3.5" /> Journal
              </button>
              <ExplainInfoButton explanation={{ title: 'Reset Journal', meaning: 'Deletes all your journal entries and notes. Checklist, trophies and map pins stay as they are.', action: 'Tap Journal only if you want a clean notebook. You will be asked to confirm, and Undo works right after.' }} />
            </span>
            <span className="inline-flex items-center gap-1">
              <button
                onClick={() => setResetTarget('all')}
                className="min-h-11 rounded-full border border-rose-500/30 bg-rose-500/12 px-4 text-xs font-semibold text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 transition"
              >
                Reset Everything
              </button>
              <ExplainInfoButton explanation={{
                title: 'Reset Everything',
                meaning: 'Clears the whole tracker: Story 100% progress, trophy unlocks, notes, bookmarks, history and journal entries. Your actual game save is not affected.',
                action: 'Export a backup first. Tap it only for a completely fresh start — you will be asked to confirm, and Undo works right after.',
              }} />
            </span>
          </div>
        </div>
      </section>

      <div className="text-center space-y-1 py-2 text-xs text-[var(--text-muted)]">
        <Explainable className="rounded-full px-2" explanation={{
          title: 'App version',
          meaning: `You are running version ${APP_VERSION} of GTA VI Tracker. The last part is the offline cache name — it changes when the app updates so your phone picks up the newest files.`,
          action: 'Quote this version if you report a bug. No action needed otherwise.',
        }}>GTA VI Tracker · v{APP_VERSION} · {SW_CACHE_NAME}</Explainable>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <span>Created by <strong className="text-[var(--text-primary)] font-semibold">Nikunj</strong></span>
          <a href="https://www.instagram.com/nikunj.saraf.22/" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-[var(--accent-primary-ink)] hover:underline">Instagram</a>
          <a href="https://github.com/Mafiasenator/GTA-6-Tracker" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-[var(--accent-primary-ink)] hover:underline">GitHub</a>
          <ExplainInfoButton className="-my-2" explanation={{
            title: 'Creator links',
            meaning: 'This free fan app was made by Nikunj. Instagram is his gaming page; GitHub is where the app code lives and bugs can be reported.',
            action: 'Tap a link to open it in a new tab. Following or starring is optional and free.',
          }} />
        </div>
      </div>

      <ConfirmModal
        open={resetTarget !== null}
        title={resetTarget === 'all' ? 'Reset entire tracker?' : `Reset ${resetTarget ?? ''}?`}
        message={
          resetTarget === 'all'
            ? 'This clears all Story 100% progress, Trophy unlocks, notes, bookmarks, history, and journal entries. You can click Undo right after.'
            : `This clears all progress in your ${resetTarget} section. You can click Undo right after.`
        }
        confirmLabel="Yes, Reset"
        onConfirm={() => {
          if (resetTarget) onResetSection(resetTarget);
          setResetTarget(null);
        }}
        onCancel={() => setResetTarget(null)}
      />

      <ConfirmModal
        open={pendingImport !== null}
        title="Restore backup?"
        message={
          pendingImport
            ? `Backup from ${formatDateTime(pendingImport.summary.savedAt)} contains ${pendingImport.summary.trophies}/55 trophies, ${pendingImport.summary.checklist}/35 Story 100% goals, and ${pendingImport.summary.journal} journal entries.`
            : ''
        }
        confirmLabel="Restore"
        destructive={false}
        onConfirm={() => {
          if (pendingImport) onImportState(pendingImport.state);
          setPendingImport(null);
        }}
        onCancel={() => setPendingImport(null)}
      />
    </div>
  );
}
