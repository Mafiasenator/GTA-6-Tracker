/*
 * ============================================================================
 * FILE: src/components/legal/LegalView.tsx — Liquid Glass Legal & Privacy
 * ============================================================================
 */
import { FileText, ShieldCheck, Trash2, Accessibility, Scale, HeartHandshake } from 'lucide-react';
import { GlassCard } from '../ui/LiquidGlass';
import { ExplainInfoButton, type Explanation } from '../common/Explain';

/** Section heading with an adjacent ? — cards may contain links, so never wrap them in a button. */
function SectionHead({ explanation, children }: { explanation: Explanation; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">{children}</h3>
      <ExplainInfoButton className="-my-2 -mr-2 shrink-0" explanation={explanation} />
    </div>
  );
}

const LEGAL_VERSION = '2026-12-25 (v1.0)';

export function LegalView() {
  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <GlassCard className="p-5 sm:p-6 space-y-1.5">
        <div className="flex items-center gap-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-primary-ink)]">
            <Scale className="h-3.5 w-3.5" />
            Version {LEGAL_VERSION}
          </span>
          <ExplainInfoButton className="-my-2" explanation={{
            title: 'Legal version & date',
            meaning: 'Which edition of these policies you are reading and when it last changed, so you can tell if anything is new since your last visit.',
            action: 'No action needed. If the date changes, re-skim the Privacy and Terms cards.',
          }} />
        </div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Policies, Disclaimers &amp; Attributions</h2>
            <p className="text-xs text-[var(--text-muted)]">Last updated December 25, 2026</p>
          </div>
          <ExplainInfoButton className="-mr-2 -mt-2 shrink-0" explanation={{
            title: 'Policies, Disclaimers & Attributions',
            meaning: `The fine print in plain sight: who made this app, whose map and research it credits, what data is stored, how to delete it, and the rules for using it. This is version ${LEGAL_VERSION}.`,
            action: 'Skim each card below, or tap its ? for a one-paragraph plain-language version.',
          }} />
        </div>
      </GlassCard>

      <GlassCard className="p-5 space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
        <SectionHead explanation={{ title: 'Unofficial Fan Disclaimer', meaning: 'This is a free fan-made helper, not an official Rockstar or Take-Two product. Game names like GTA VI, Leonida and Vice City belong to their owners.', action: 'Use it as a companion only. For official news, always check Rockstar directly.' }}>
          <FileText className="h-4 w-4 text-[var(--accent-primary-ink)]" />
          Unofficial Fan Disclaimer
        </SectionHead>
        <p>
          GTA VI Tracker is an independent, free, unofficial fan-made completion companion. It is{' '}
          <strong>not affiliated with, endorsed by, sponsored by, or connected to Rockstar Games or Take-Two Interactive</strong>.
          Grand Theft Auto, GTA VI, Leonida, Vice City, and all related names and marks are trademarks of their respective owners.
        </p>
      </GlassCard>

      <GlassCard className="p-5 space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
        <SectionHead explanation={{ title: 'Attributions & Licences', meaning: 'Credit where it is due: map tiles come from gtadb.org contributors under a CC BY 4.0 licence (free to use with credit), research is credited to the listed guide sites and community, and the app is built with open-source libraries, each under its own licence.', action: 'Tap the gtadb.org link to see the map source. If you reuse anything, keep the credits and follow the licence shown.' }}>
          <HeartHandshake className="h-4 w-4 text-[var(--accent-secondary-ink)]" />
          Attributions &amp; Licences
        </SectionHead>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Interactive Map Tiles:</strong>{' '}
            <a href="https://map.gtadb.org/" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline text-[var(--accent-secondary-ink)]">
              gtadb.org &amp; contributors
            </a>{' '}
            — licensed under CC BY 4.0.
          </li>
          <li>
            <strong>Research Credits:</strong> PowerPyx, PlayStationTrophies, TrueTrophies, GTA Base, IGN, Mobalytics, Eurogamer, Rock Paper Shotgun, RadioTimes, Beebom, and r/GTA6.
          </li>
          <li>
            <strong>Open-Source Libraries:</strong> React (MIT), TypeScript (Apache-2.0), Vite (MIT), Tailwind CSS (MIT), Leaflet (BSD-2-Clause), Lucide Icons (ISC), Firebase JS SDK (Apache-2.0).
          </li>
        </ul>
      </GlassCard>

      <GlassCard className="p-5 space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
        <SectionHead explanation={{ title: 'Privacy Policy', meaning: 'Signed out, everything stays in your browser on your device. Signed in, only your tracker progress, name and avatar are stored under your account ID. Nothing is sold and there are no ad trackers.', action: 'Stay signed out for device-only storage, or sign in for backup and multi-device sync. See Data Deletion below to remove it all.' }}>
          <ShieldCheck className="h-4 w-4 text-emerald-500" />
          Privacy Policy
        </SectionHead>
        <p>
          When signed out, all progress stays strictly on your device in browser storage. When signed in with Google, we store only your progress data keyed to your Firebase Auth UID, plus basic display name and avatar shown in the UI. We do not sell, rent, or share personal data, and run zero ad trackers.
        </p>
      </GlassCard>

      <GlassCard className="p-5 space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
        <SectionHead explanation={{ title: 'Data Deletion', meaning: 'You can erase everything yourself: delete the cloud copy, clear the map cache, reset the tracker, and sign out. Each step removes a different copy, so do all of them for a full wipe.', action: 'Follow the three steps in order. Export a backup first if you might want your progress back.' }}>
          <Trash2 className="h-4 w-4 text-rose-500" />
          Data Deletion
        </SectionHead>
        <ol className="list-decimal pl-5 space-y-1">
          <li>Open <strong>Settings → Delete cloud save</strong> to remove your cloud document immediately.</li>
          <li>Use <strong>Clear Map Cache</strong> and <strong>Reset Everything</strong> in Settings to wipe local storage.</li>
          <li>Sign out to clear your active session and cached mirror.</li>
        </ol>
      </GlassCard>

      <GlassCard className="p-5 space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
        <SectionHead explanation={{ title: 'Terms of Use', meaning: 'The app is free and provided as-is, with no warranty. Use it lawfully, do not touch other users data or abuse sync, and remember it could change or shut down — your progress data stays yours.', action: 'Export a backup regularly so a shutdown never costs you your progress.' }}>
          <Scale className="h-4 w-4 text-amber-500" />
          Terms of Use
        </SectionHead>
        <p>
          This is a free, unofficial fan tool provided "as is" without warranty. Use it
          lawfully and do not attempt to access other users' data, abuse the sync
          service, or submit unlawful content in custom pins or journal entries. Your
          progress data remains yours; you grant only the licence needed to store and
          sync it for you. The service may change or be discontinued at any time;
          export a backup regularly. Liability is limited to the maximum extent
          permitted by law. Last updated: 25 December 2026.
        </p>
      </GlassCard>

      <GlassCard className="p-5 space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
        <SectionHead explanation={{ title: 'Accessibility & Security', meaning: 'The app aims for WCAG 2.2 AA contrast and supports keyboard use, focus rings, reduced motion and transparency, high contrast and text sizing. The security.txt link tells researchers how to report flaws safely.', action: 'Adjust comfort options in Settings. Tap the security.txt link only if you are reporting a security issue.' }}>
          <Accessibility className="h-4 w-4 text-sky-500" />
          Accessibility &amp; Security
        </SectionHead>
        <p>
          Supports WCAG 2.2 AA contrast, keyboard shortcuts, visible focus rings, reduced motion, reduced transparency, high contrast, and S/M/L text sizing. Security disclosures are published at{' '}
          <a href="/.well-known/security.txt" className="inline-flex min-h-11 items-center underline text-[var(--accent-secondary-ink)]">
            /.well-known/security.txt
          </a>.
        </p>
      </GlassCard>
    </div>
  );
}
