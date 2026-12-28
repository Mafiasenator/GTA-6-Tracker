import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Home, Map as MapIcon, X, Zap } from 'lucide-react';
import type { NavSection } from '../../types';

export const TOUR_SEEN_KEY = 'gta6-tour-seen-v1';

const STEPS: { section: NavSection; icon: typeof Home; title: string; body: string }[] = [
  {
    section: 'dashboard', icon: Home, title: 'Home — where you stand',
    body: 'Your 100% and Platinum progress, Coach advice, and a “What do I do now?” button. No sign-in needed — progress saves on this device.',
  },
  {
    section: 'fast', icon: Zap, title: 'Fast — one task at a time',
    body: 'Fast gives you ONE small chunk, mixes task types so you do not burn out, then assigns the next. Tap Done, Partial, or Skip.',
  },
  {
    section: 'map', icon: MapIcon, title: 'Map — find anything',
    body: 'Filters chooses what pins you see. View changes how found pins look. Tap any pin to mark it found.',
  },
];

export function OnboardingTour({
  open, onClose, onNavigate,
}: {
  open: boolean; onClose: () => void; onNavigate: (section: NavSection) => void;
}) {
  const [step, setStep] = useState(0);
  // Reset to step 0 during the reopen render itself, so the navigate effect
  // below only ever sees step 0 on reopen — never the stale last step.
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setStep(0);
  }
  useEffect(() => {
    if (open) onNavigate(STEPS[step].section);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step]);
  const finish = () => {
    try { window.localStorage.setItem(TOUR_SEEN_KEY, '1'); } catch { /* private mode */ }
    onClose();
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, onClose]);
  if (!open) return null;
  const current = STEPS[step];
  const Icon = current.icon;
  const node = (
    <div className="fixed inset-x-0 bottom-0 z-[970] flex justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pointer-events-none">
      <div role="dialog" aria-modal="false" aria-label="App tour"
        className="liquid-glass-sheet pointer-events-auto w-full max-w-[430px] rounded-[28px] p-5 space-y-3 glass-sheet-in">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-soft-primary)]">
              <Icon className="h-5 w-5 text-[var(--accent-primary-ink)]" />
            </span>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Quick tour · {step + 1} of {STEPS.length}
              </div>
              <h3 className="font-bold tracking-tight leading-snug">{current.title}</h3>
            </div>
          </div>
          <button type="button" onClick={finish} aria-label="Skip tour"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full glass-well active:scale-95 transition">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{current.body}</p>
        <div className="flex items-center gap-1.5" aria-hidden>
          {STEPS.map((s, i) => (
            <span key={s.section} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-6 bg-[var(--accent-primary)]' : 'w-1.5 bg-slate-400/40'}`} />
          ))}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={finish} className="glass-pill min-h-11 px-4 text-sm font-bold">Skip</button>
          {step > 0 && (
            <button type="button" onClick={() => setStep(step - 1)} className="glass-pill min-h-11 px-4 text-sm font-bold">Back</button>
          )}
          <button type="button"
            onClick={() => (step === STEPS.length - 1 ? finish() : setStep(step + 1))}
            className="glass-primary min-h-11 min-w-0 flex-1 whitespace-nowrap px-4 text-sm font-bold">
            {step === STEPS.length - 1 ? 'Start playing' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}
