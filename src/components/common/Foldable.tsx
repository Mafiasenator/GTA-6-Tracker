import { useCallback, useEffect, useState, type ReactNode } from 'react';

/**
 * Open/closed state for a foldable section, remembered in localStorage.
 * `forceOpen` (e.g. arriving from a Home card) opens it and remembers that.
 */
export function useRememberedOpen(storageKey: string, defaultOpen = false, forceOpen = false) {
  const [open, setOpenState] = useState<boolean>(() => {
    if (forceOpen) return true;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw === '1') return true;
      if (raw === '0') return false;
    } catch { /* private mode */ }
    return defaultOpen;
  });

  const setOpen = useCallback((next: boolean | ((v: boolean) => boolean)) => {
    setOpenState((prev) => {
      const value = typeof next === 'function' ? next(prev) : next;
      try { window.localStorage.setItem(storageKey, value ? '1' : '0'); } catch { /* ignore */ }
      return value;
    });
  }, [storageKey]);

  useEffect(() => {
    if (forceOpen) setOpen(true);
  }, [forceOpen, setOpen]);

  return [open, setOpen] as const;
}

/** Smooth height animation via grid-template-rows 0fr -> 1fr. */
export function FoldableBody({ open, id, children }: { open: boolean; id: string; children: ReactNode }) {
  return (
    <div
      id={id}
      role="region"
      aria-hidden={!open}
      inert={!open}
      className="grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none"
      style={{
        gridTemplateRows: open ? '1fr' : '0fr',
        opacity: open ? 1 : 0,
        visibility: open ? 'visible' : 'hidden',
        transitionProperty: 'grid-template-rows, opacity, visibility',
      }}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="space-y-4 pt-4">{children}</div>
      </div>
    </div>
  );
}
