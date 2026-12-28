/*
 * ============================================================================
 * FILE: src/components/journal/JournalView.tsx — Liquid Glass Journal
 * ============================================================================
 */
import { useEffect, useState } from 'react';
import {
  CheckSquare,
  Plus,
  Trash2,
  Trophy,
} from 'lucide-react';
import { CHAPTERS } from '../../data/chapters';
import { CHECKLIST_ITEMS } from '../../data/checklist';
import { PLATINUM_GUIDE, STORY_100_GUIDE } from '../../data/guides';
import { TROPHY_MAP } from '../../data/trophies';
import type { ChapterId, JournalEntry, TrackerState } from '../../types';
import { formatDateTime } from '../../utils/format';
import { GlassBadge } from '../common/GlassBadge';
import { Explainable, ExplainInfoButton } from '../common/Explain';
import { GlassSegmentedControl, triggerHaptic } from '../ui/LiquidGlass';
import { fileToProofDataUrl } from '../../utils/photo';

interface JournalViewProps {
  state: TrackerState;
  onAddJournal: (entry: Omit<JournalEntry, 'id' | 'createdAt'>) => void;
  onDeleteJournal: (id: string) => void;
  onJumpToChecklist: (id: string) => void;
  onJumpToTrophy: (id: string) => void;
  onJumpToGuide: (guideId: string, track: 'story_100' | 'platinum') => void;
}

export function JournalView({
  state,
  onAddJournal,
  onDeleteJournal,
  onJumpToChecklist,
  onJumpToTrophy,
  onJumpToGuide,
}: JournalViewProps) {
  const [subTab, setSubTab] = useState<'journal' | 'history' | 'dual' | 'bookmarks'>('journal');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [chapter, setChapter] = useState<ChapterId>(state.settings.currentChapter);
  // Default new entries to the chapter the user is currently on; if they
  // change chapter elsewhere (e.g. Home), follow it. Picking a chapter in
  // this form still wins until settings.currentChapter itself changes.
  useEffect(() => {
    setChapter(state.settings.currentChapter);
  }, [state.settings.currentChapter]);
  const [tagInput, setTagInput] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    const tags = tagInput.split(',').map((t) => t.trim()).filter(Boolean);
    triggerHaptic('success');
    onAddJournal({ title: title.trim(), body: body.trim(), chapter, tags, imageDataUrl: photo ?? undefined });
    setTitle('');
    setBody('');
    setTagInput('');
    setPhoto(null);
  };

  const dualItems = CHECKLIST_ITEMS.filter((c) =>
    c.relatedTrophyIds.some((id) => id !== 'a-long-road')
  );
  const bookmarkedGuides = [...STORY_100_GUIDE, ...PLATINUM_GUIDE].filter((g) =>
    state.bookmarkedGuideIds.includes(g.id)
  );

  return (
    <div className="space-y-4">
      <div className="glass-card p-3 sm:p-4 flex items-center gap-1">
        <div className="min-w-0 flex-1">
        <GlassSegmentedControl
          fullWidth
          ariaLabel="Journal sections"
          value={subTab}
          onChange={setSubTab}
          options={[
            { value: 'journal', label: 'Journal' },
            { value: 'history', label: 'History' },
            { value: 'dual', label: 'Dual' },
            { value: 'bookmarks', label: 'Saved' },
          ]}
        />
        </div>
        <ExplainInfoButton className="-mr-2 shrink-0" explanation={{
          title: 'Journal tabs',
          meaning: 'Journal is your own notes. History is an automatic log of unlocks and ticks. Dual lists checklist items that also earn trophies. Saved is guide chapters you bookmarked.',
          action: 'Tap a tab to switch. Write notes in Journal; check Dual before a session to earn two things at once.',
        }} />
      </div>

      {subTab === 'journal' && (
        <div className="grid grid-cols-1 gap-4">
          <form onSubmit={handleSubmit} className="glass-card lg:col-span-2 p-5 space-y-3 h-fit">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold tracking-tight flex items-center gap-2">
                <Plus className="h-4 w-4 text-[var(--accent-primary-ink)]" />
                New Entry
              </h3>
              <ExplainInfoButton className="-my-2 -mr-2" explanation={{
                title: 'New journal entry',
                meaning: 'Your personal notebook: a title, the chapter you are on, optional comma-separated tags, and free notes like save slots, discoveries or goals for next session.',
                action: 'Fill in title and notes (both required), pick a chapter, add tags if you like, then tap Save Entry. Notes sync and back up with your progress.',
              }} />
            </div>
            <div className="flex items-center gap-1">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={140}
              aria-label="Journal entry title"
              placeholder="Title (e.g., Cleared Kingpin Bowling)"
              className="glass-well min-h-11 w-full rounded-2xl px-3.5 py-2.5 text-sm outline-none placeholder:text-[var(--text-muted)]"
              required
            />
            <ExplainInfoButton className="-mr-2 shrink-0" explanation={{
              title: 'Entry title',
              meaning: 'A short headline for this note, up to 140 characters, so you can spot it later in the list.',
              action: 'Write something specific, like the activity you cleared or the goal for next time.',
            }} />
            </div>
            <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
              <select
                aria-label="Journal entry chapter"
                value={chapter}
                onChange={(e) => setChapter(Number(e.target.value) as ChapterId)}
                className="glass-well min-h-11 rounded-2xl px-3 py-2.5 text-xs outline-none"
              >
                {CHAPTERS.map((c) => (
                  <option key={c.id} value={c.id} className="bg-white dark:bg-slate-900">
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                maxLength={120}
                aria-label="Journal entry tags"
                placeholder="Tags"
                className="glass-well min-h-11 rounded-2xl px-3 py-2.5 text-xs outline-none placeholder:text-[var(--text-muted)]"
              />
              <ExplainInfoButton className="-mr-2 shrink-0" explanation={{
                title: 'Chapter & tags',
                meaning: 'Chapter labels which part of the story this note belongs to (General or Post-Game included). Tags are your own comma-separated labels, shown as #tags on the entry.',
                action: 'Pick the chapter you are playing, and add tags like save-slot or money if they help you find it later. Tags are optional.',
              }} />
            </div>
            <div className="flex items-start gap-1">
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={4000}
              aria-label="Journal entry notes"
              rows={4}
              placeholder="Save slots, discoveries, or goals for next session…"
              className="glass-well w-full rounded-2xl p-3.5 text-xs outline-none resize-none placeholder:text-[var(--text-muted)]"
              required
            />
            <ExplainInfoButton className="-mr-2 shrink-0" explanation={{
              title: 'Entry notes',
              meaning: 'The main note text, up to 4,000 characters: save slots, discoveries, routes, or goals for your next session.',
              action: 'Write it like a note to future you. It is saved with your progress and included in backups and cloud sync.',
            }} />
            </div>
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-2xl glass-well px-3.5 text-xs font-semibold">
              <span>{photo ? '📷 Photo proof attached' : '📷 Attach photo proof (optional)'}</span>
              <span className="text-[var(--accent-primary-ink)]">{photo ? 'Change' : 'Add'}</span>
              <input type="file" accept="image/*" className="sr-only" aria-label="Attach photo proof"
                onChange={async (e) => { const f = e.target.files?.[0]; if (f) setPhoto(await fileToProofDataUrl(f)); }} />
            </label>
            {photo && <img src={photo} alt="Photo proof preview" className="max-h-48 w-full rounded-2xl object-cover" />}
            <div className="flex items-center gap-1">
              <button type="submit" className="min-h-11 min-w-0 flex-1 whitespace-nowrap glass-primary py-3 text-sm font-semibold">
                Save Entry
              </button>
              <ExplainInfoButton className="-mr-2 shrink-0" explanation={{
                title: 'Save Entry',
                meaning: 'Adds this note to your journal list below with the current date and time. The form then clears for the next entry.',
                action: 'Tap Save Entry when title and notes are filled in. Delete an entry later with its trash icon.',
              }} />
            </div>
          </form>

          <div className="lg:col-span-3 space-y-3">
            {state.journal.length === 0 ? (
              <Explainable className="glass-card block w-full p-10 text-center text-xs text-[var(--text-muted)]" explanation={{
                title: 'No journal entries yet',
                meaning: 'Your notebook is empty. Entries you save will appear here newest-first with chapter, date and tags.',
                action: 'Use the New Entry form above to record your first session note or discovery.',
              }}>
                No journal entries yet. Record your session notes and discoveries here.
              </Explainable>
            ) : (
              state.journal.map((entry) => (
                <div key={entry.id} className="glass-card p-5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <GlassBadge tone="vice">
                          {entry.chapter === 6 ? 'Post-Game' : entry.chapter === 0 ? 'General' : `Chapter ${entry.chapter}`}
                        </GlassBadge>
                        <span className="text-[11px] text-[var(--text-muted)]">{formatDateTime(entry.createdAt)}</span>
                      </div>
                      <h4 className="mt-1.5 text-sm font-bold">{entry.title}</h4>
                    </div>
                    <span className="flex shrink-0 items-center gap-1">
                      <ExplainInfoButton className="-my-2" explanation={{
                        title: entry.title,
                        meaning: `Saved ${formatDateTime(entry.createdAt)} under ${entry.chapter === 6 ? 'Post-Game' : entry.chapter === 0 ? 'General' : `Chapter ${entry.chapter}`}${entry.tags.length ? `, tagged ${entry.tags.map((t) => `#${t}`).join(', ')}` : ''}. The trash icon deletes this entry.`,
                        action: 'Read the note below. Tap the trash icon only if you no longer need it — export a backup first if unsure.',
                      }} />
                      <button
                        onClick={() => onDeleteJournal(entry.id)}
                        className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-rose-500/12 hover:text-rose-500 transition"
                        aria-label="Delete journal entry"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                    {entry.body}
                  </p>
                  {entry.imageDataUrl && (
                    <img src={entry.imageDataUrl} alt={`Photo proof for ${entry.title}`} className="max-h-64 w-full rounded-2xl object-cover" loading="lazy" />
                  )}
                  {entry.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {entry.tags.map((tag, i) => (
                        <GlassBadge key={i} tone="neutral">#{tag}</GlassBadge>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'history' && (
        <div className="glass-card p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold tracking-tight">Activity History</h3>
            <ExplainInfoButton className="-my-2 -mr-2" explanation={{
              title: 'Activity History',
              meaning: 'An automatic log of what you did in the tracker: trophy unlocks, checklist updates and milestones, newest first with date and time.',
              action: 'Tap any row for what its label means. You do not add entries here yourself — ticking things creates them.',
            }} />
          </div>
          {state.history.length === 0 ? (
            <Explainable className="block w-full py-8 text-center text-xs text-[var(--text-muted)]" explanation={{
              title: 'No activity yet',
              meaning: 'Nothing has been logged because no trophies or checklist items have changed yet.',
              action: 'Tick a checklist item or mark a trophy earned and it will appear here automatically.',
            }}>
              No activity yet. Trophy unlocks and checklist updates appear here automatically.
            </Explainable>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {state.history.map((h) => (
                <Explainable key={h.id} className="flex w-full items-center justify-between gap-3 py-3" explanation={{
                  title: h.title,
                  meaning: `A ${h.type} event logged ${formatDateTime(h.timestamp)}${h.detail ? `: ${h.detail}` : ''}. The coloured label shows the kind — milestone, trophy, checklist or other update.`,
                  action: 'No action needed; this is just your record. Undo in Settings can reverse only the very latest change.',
                }}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <GlassBadge tone={h.type === 'milestone' ? 'platinum' : h.type === 'trophy' ? 'amber' : h.type === 'checklist' ? 'vice' : 'info'}>
                        {h.type}
                      </GlassBadge>
                      <span className="text-xs font-semibold truncate">{h.title}</span>
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5 truncate">{h.detail}</div>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)] shrink-0 tabular-nums">
                    {formatDateTime(h.timestamp)}
                  </span>
                </Explainable>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'dual' && (
        <div className="grid grid-cols-1 gap-3">
          {dualItems.map((item) => {
            const linkedTrophies = item.relatedTrophyIds
              .filter((id) => id !== 'a-long-road')
              .map((id) => TROPHY_MAP[id])
              .filter(Boolean);
            return (
              <div key={item.id} className="glass-card p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    onClick={() => onJumpToChecklist(item.id)}
                    className="min-h-11 text-left flex items-center gap-2 hover:text-[var(--accent-primary-ink)] transition"
                  >
                    <CheckSquare className="h-4 w-4 text-rose-500 shrink-0" />
                    <span className="text-sm font-bold">{item.name}</span>
                  </button>
                  <ExplainInfoButton className="-my-2 -mr-2 shrink-0" explanation={{
                    title: `Dual: ${item.name}`,
                    meaning: `This checklist goal also earns ${linkedTrophies.length === 1 ? 'a trophy' : `${linkedTrophies.length} trophies`}, so doing it once counts toward both 100% and Platinum. ${item.oneLiner}`,
                    action: 'Tap the name to jump to the checklist item, or a trophy pill below to see that trophy. Prioritise Dual items to save time.',
                  }} />
                </div>
                <p className="text-xs text-[var(--text-muted)]">{item.oneLiner}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {linkedTrophies.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => onJumpToTrophy(t.id)}
                      className="glass-pill inline-flex min-h-11 items-center gap-1.5 px-3 text-xs font-medium"
                    >
                      <Trophy className="h-3.5 w-3.5 text-amber-500" />
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {subTab === 'bookmarks' && (
        <div className="grid grid-cols-1 gap-3">
          {bookmarkedGuides.length === 0 ? (
            <Explainable className="glass-card block w-full md:col-span-2 p-10 text-center text-xs text-[var(--text-muted)]" explanation={{
              title: 'No saved guides yet',
              meaning: 'Guide chapters you bookmark appear here for quick access, from both the Story 100% and Platinum walkthroughs.',
              action: 'Open Guides and tap the bookmark icon on any chapter to save it here.',
            }}>
              No saved guides yet. Tap the bookmark button in Guides to save a section.
            </Explainable>
          ) : (
            bookmarkedGuides.map((g) => (
              <div key={g.id} className="glass-card bento-interactive flex items-start gap-1 p-4">
              <button
                onClick={() => onJumpToGuide(g.id, g.track)}
                className="min-h-11 min-w-0 flex-1 text-left"
              >
                <GlassBadge tone={g.track === 'story_100' ? 'vice' : 'info'}>
                  {g.track === 'story_100' ? 'Story 100%' : 'Platinum'} · {g.phaseLabel}
                </GlassBadge>
                <div className="mt-2 text-sm font-bold">{g.title}</div>
                <p className="mt-1 text-xs text-[var(--text-muted)] line-clamp-2">{g.summary}</p>
              </button>
              <ExplainInfoButton className="-my-2 -mr-2 shrink-0" explanation={{
                title: g.title,
                meaning: `A saved ${g.track === 'story_100' ? 'Story 100%' : 'Platinum'} guide chapter (${g.phaseLabel}). ${g.summary}`,
                action: 'Tap the card to open this chapter in Guides. Unsave it with the bookmark icon there.',
              }} />
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
