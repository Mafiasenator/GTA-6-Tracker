import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChallengesDropdown } from '../../src/components/checklist/ChallengesDropdown';
import { ChecklistView } from '../../src/components/checklist/ChecklistView';
import { computeAnalytics } from '../../src/utils/progress';
import { createInitialState } from '../../src/utils/storage';
import {
  CHALLENGES,
  CHALLENGE_CATEGORIES,
  challengeProgress,
  filterChallenges,
  nextUntickedChallenges,
} from '../../src/data/challenges';
import { CHECKLIST_MAP } from '../../src/data/checklist';

describe('challenges data', () => {
  it('has 80 unique challenges, 10 per category', () => {
    expect(CHALLENGES).toHaveLength(80);
    expect(new Set(CHALLENGES.map((c) => c.id)).size).toBe(80);
    for (const cat of CHALLENGE_CATEGORIES) {
      expect(CHALLENGES.filter((c) => c.category === cat)).toHaveLength(10);
    }
    for (const c of CHALLENGES) {
      expect(c.name.length).toBeGreaterThan(2);
      expect(c.requirement.length).toBeGreaterThan(10);
    }
  });

  it('is wired as sub-items of the challenges checklist item (70/80)', () => {
    const item = CHECKLIST_MAP['challenges'];
    expect(item.requiredCount).toBe(70);
    expect(item.totalAvailable).toBe(80);
    // Individual challenges render in ChallengesDropdown (lazy chunk), ticks
    // persist in this item's subChecked.
    expect(item.relatedTrophyIds).toContain('one-last-thing');
  });

  it('milestones: 50 trophy, 70 for 100%, manual counter honoured', () => {
    const ids = CHALLENGES.map((c) => c.id);
    expect(challengeProgress(ids.slice(0, 49)).toTrophy).toBe(1);
    expect(challengeProgress(ids.slice(0, 50)).trophyDone).toBe(true);
    expect(challengeProgress(ids.slice(0, 69)).toHundred).toBe(1);
    expect(challengeProgress(ids.slice(0, 70)).hundredDone).toBe(true);
    expect(challengeProgress([], 60).done).toBe(60);
    expect(challengeProgress(['bogus-id'], 0).done).toBe(0);
    expect(challengeProgress(ids).perCategory.Combat).toEqual({ done: 10, total: 10 });
  });

  it('filters by search, category and hide-done', () => {
    expect(filterChallenges('wheelie', 'All').map((c) => c.name)).toEqual(['Wheelie']);
    expect(filterChallenges('', 'Sports')).toHaveLength(10);
    expect(filterChallenges('', 'All', [CHALLENGES[0].id], true)).toHaveLength(79);
    expect(nextUntickedChallenges([CHALLENGES[0].id], 2).map((c) => c.id))
      .toEqual([CHALLENGES[1].id, CHALLENGES[2].id]);
  });
});

describe('ChallengesDropdown', () => {
  beforeEach(() => window.localStorage.clear());

  it('is foldable: collapsed by default with progress/milestones, tap expands', () => {
    const onToggle = vi.fn();
    render(
      <ChallengesDropdown
        subChecked={[CHALLENGES[0].id]}
        manualCurrent={1}
        onToggle={onToggle}
        onJumpToTrophy={vi.fn()}
      />,
    );
    expect(screen.getByText('All 80 challenges')).toBeTruthy();
    expect(document.getElementById('challenges-section')).toBeNull();
    expect(screen.getByText(/49 to trophy/)).toBeTruthy();
    expect(screen.getByText(/more for the 100% target/)).toBeTruthy();
    const toggle = screen.getByRole('button', { name: 'Expand all 80 challenges' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById('challenges-body')).toHaveAttribute('aria-hidden', 'true');

    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Collapse all 80 challenges' }))
      .toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('challenges-body')).toHaveAttribute('aria-hidden', 'false');
    expect(window.localStorage.getItem('gta6-challenges-open-v1')).toBe('1');

    fireEvent.change(screen.getByLabelText('Search challenges'), { target: { value: 'wheelie' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tick challenge Wheelie' }));
    expect(onToggle).toHaveBeenCalledWith('challenge-vehicle-wheelie');
  });

  it('remembers expanded state and forceOpen (Home card) opens it', () => {
    window.localStorage.setItem('gta6-challenges-open-v1', '1');
    const { unmount } = render(
      <ChallengesDropdown subChecked={[]} manualCurrent={0} onToggle={vi.fn()} onJumpToTrophy={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Collapse all 80 challenges' })).toBeTruthy();
    unmount();

    window.localStorage.setItem('gta6-challenges-open-v1', '0');
    render(
      <ChallengesDropdown subChecked={[]} manualCurrent={0} onToggle={vi.fn()} onJumpToTrophy={vi.fn()} forceOpen />,
    );
    expect(screen.getByRole('button', { name: 'Collapse all 80 challenges' })).toBeTruthy();
    expect(window.localStorage.getItem('gta6-challenges-open-v1')).toBe('1');
  });
});

describe('Challenges merged into existing checklist card', () => {
  it('dropdown lives inside the Challenges Completed card; Home/search highlight expands it there', () => {
    window.localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
    const state = createInitialState();
    render(
      <ChecklistView
        state={state}
        analytics={computeAnalytics(state)}
        highlightedId="challenges"
        onClearHighlight={vi.fn()}
        onSetValue={vi.fn()}
        onToggleComplete={vi.fn()}
        onToggleSubItem={vi.fn()}
        onToggleDroneCell={vi.fn()}
        onToggleShootingCell={vi.fn()}
        onSetWainkCategory={vi.fn()}
        onToggleFocusItem={vi.fn()}
        onSetNote={vi.fn()}
        onSetCustomStatus={vi.fn()}
        onJumpToTrophy={vi.fn()}
        onShowOnMap={vi.fn()}
      />,
    );
    const card = document.getElementById('chk-challenges');
    expect(card).toBeTruthy();
    expect(card?.textContent).toContain('Challenges Completed');
    expect(card?.textContent).toContain('All 80 challenges');
    expect(card?.querySelector('#challenges-body')).toBeTruthy();
    expect(document.getElementById('challenges-section')).toBeNull();
    expect(screen.getByRole('button', { name: 'Collapse all 80 challenges' }))
      .toHaveAttribute('aria-expanded', 'true');
  });
});
