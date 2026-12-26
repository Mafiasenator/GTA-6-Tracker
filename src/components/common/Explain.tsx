import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CircleHelp, X } from 'lucide-react';
import { triggerHaptic, useShellScaleEffect } from '../ui/LiquidGlass';

export interface Explanation {
  title: string;
  meaning: string;
  action: string;
}

export function ExplainSheet({ explanation, onClose }: { explanation: Explanation | null; onClose: () => void }) {
  useShellScaleEffect(Boolean(explanation));
  useEffect(() => {
    if (!explanation) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [explanation, onClose]);
  if (!explanation) return null;
  const node = (
    <div className="fixed inset-0 z-[960] flex items-end justify-center bg-slate-950/38 dark:bg-black/52 backdrop-blur-[3px] drawer-scrim-in" onClick={onClose}>
      <div
        role="dialog" aria-modal="true" aria-label={`Explain: ${explanation.title}`}
        className="liquid-glass-sheet safe-bottom glass-sheet-in w-full max-w-[430px] rounded-t-[28px] p-5 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CircleHelp className="h-5 w-5 shrink-0 text-[var(--accent-primary-ink)]" />
            <h3 className="text-base font-bold tracking-tight">{explanation.title}</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Close explanation"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full glass-well active:scale-95 transition">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">What it means</div>
          <p className="mt-1 text-sm leading-relaxed">{explanation.meaning}</p>
        </div>
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">What to do</div>
          <p className="mt-1 text-sm leading-relaxed">{explanation.action}</p>
        </div>
        <button type="button" onClick={onClose} className="glass-primary min-h-11 w-full px-4 text-sm font-bold">Got it</button>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}

/** Whole card/chip is tappable and opens a plain-language explanation. */
export function Explainable({
  explanation, className = '', children, ariaLabel,
}: {
  explanation: Explanation; className?: string; children: ReactNode; ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={ariaLabel ?? `Explain ${explanation.title}`}
        onClick={() => { triggerHaptic('light'); setOpen(true); }}
        className={`min-h-11 text-left active:scale-[0.99] transition ${className}`}
      >
        {children}
      </button>
      <ExplainSheet explanation={open ? explanation : null} onClose={() => setOpen(false)} />
    </>
  );
}

/** Small ? button for controls that already do something when tapped
 *  (Filters, Wake, selects) so explaining never breaks the control. */
export function ExplainInfoButton({
  explanation, className = '',
}: {
  explanation: Explanation; className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Explain ${explanation.title}`}
        title={`What is ${explanation.title}?`}
        onClick={(e) => { e.stopPropagation(); triggerHaptic('light'); setOpen(true); }}
        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] active:scale-95 transition ${className}`}
      >
        <CircleHelp className="h-4.5 w-4.5" />
      </button>
      <ExplainSheet explanation={open ? explanation : null} onClose={() => setOpen(false)} />
    </>
  );
}
