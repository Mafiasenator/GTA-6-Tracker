import { useState } from 'react';
import { Image as ImageIcon, Share2, TextQuote } from 'lucide-react';
import type { TrackerState } from '../../types';
import type { TrackerAnalytics } from '../../utils/progress';
import { shareOrDownloadProgressCard } from '../../utils/shareCard';
import { dailyGoalState, loadDailyActivity } from '../../utils/dailyGoal';
import { GlassBottomSheet } from '../ui/LiquidGlass';
import { ExplainInfoButton } from './Explain';
import { readFastCoachFields } from '../../utils/persistedValue';

/** The one share surface: progress card image or session recap text. */
export function ShareSheet({
  open, onClose, state, analytics, handleName, county, session, onNotify,
}: {
  open: boolean;
  onClose: () => void;
  state: TrackerState;
  analytics: TrackerAnalytics;
  handleName?: string;
  county?: string;
  session?: { chunks: number; gain: number };
  onNotify?: (title: string, detail?: string, tone?: 'info' | 'success' | 'warning') => void;
}) {
  const [busy, setBusy] = useState<'card' | 'recap' | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const shareCard = async () => {
    setBusy('card');
    try {
      const result = await shareOrDownloadProgressCard({
        analytics,
        regionsSwept: state.completedRegions.length,
        totalRegions: 7,
        handle: handleName,
        streak: dailyGoalState(loadDailyActivity()).streak,
        county,
      });
      const ok = result !== 'failed';
      setNote(ok ? 'Progress card ready — 1080×1920 image saved for sharing.' : 'Could not create card — please try again.');
      onNotify?.(ok ? 'Progress card ready' : 'Could not create card',
        ok ? '1080×1920 image saved for sharing.' : 'Please try again.', ok ? 'success' : 'warning');
    } catch {
      setNote('Could not create card — please try again.');
      onNotify?.('Could not create card', 'Please try again.', 'warning');
    } finally { setBusy(null); }
  };

  const shareRecap = async () => {
    setBusy('recap');
    const s = session ?? (() => {
      const parsed = readFastCoachFields(['sessionChunks', 'sessionGain']);
      return {
        chunks: typeof parsed.sessionChunks === 'number' ? parsed.sessionChunks : 0,
        gain: typeof parsed.sessionGain === 'number' ? parsed.sessionGain : 0,
      };
    })();
    const text = `GTA 6 Tracker session: ${s.chunks} chunks, +${s.gain.toFixed(2)}% · now ${analytics.story100WeightedPercent.toFixed(1)}%`;
    try {
      if (navigator.share) await navigator.share({ title: 'GTA 6 session recap', text });
      else await navigator.clipboard.writeText(text);
      setNote('Session recap ready to share.');
    } catch (err) {
      if ((err as { name?: string } | null)?.name !== 'AbortError') {
        setNote('Could not share recap — try again.');
      }
    } finally { setBusy(null); }
  };

  return (
    <GlassBottomSheet open={open} onClose={onClose} title="Share" subtitle="Progress card or session recap">
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <button type="button" disabled={busy !== null} onClick={() => void shareCard()}
            className="glass-primary flex min-h-[52px] min-w-0 flex-1 items-center justify-center gap-2 px-4 text-sm font-bold disabled:opacity-60">
            <ImageIcon className="h-4 w-4 shrink-0" /> {busy === 'card' ? 'Saving…' : 'Share progress card'}
          </button>
          <ExplainInfoButton explanation={{
            title: 'Share progress card',
            meaning: 'Makes a 1080×1920 image of your completion, trophies and streak to post or send.',
            action: 'Tap it, then share or save the image.',
          }} />
        </div>
        <div className="flex items-center gap-2">
          <button type="button" disabled={busy !== null} onClick={() => void shareRecap()}
            className="glass-pill flex min-h-[52px] min-w-0 flex-1 items-center justify-center gap-2 px-4 text-sm font-bold disabled:opacity-60">
            <TextQuote className="h-4 w-4 shrink-0" /> {busy === 'recap' ? 'Sharing…' : 'Share session recap'}
          </button>
          <ExplainInfoButton explanation={{
            title: 'Share session recap',
            meaning: 'Shares a short text recap: chunks finished this session, completion gained, and your current percentage.',
            action: 'Tap it and pick where to send it, or it copies to your clipboard.',
          }} />
        </div>
        {note && <p className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]" role="status"><Share2 className="h-3.5 w-3.5" />{note}</p>}
      </div>
    </GlassBottomSheet>
  );
}
