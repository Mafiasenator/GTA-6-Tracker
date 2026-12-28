import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ChallengesSection } from '../../src/components/checklist/ChallengesSection';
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
    // Individual challenges render in ChallengesSection (lazy chunk), ticks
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

describe('ChallengesSection', () => {
  it('renders counts, filters and ticks', () => {
    const onToggle = vi.fn();
    render(
      <ChallengesSection
        subChecked={[CHALLENGES[0].id]}
        manualCurrent={1}
        onToggle={onToggle}
        onJumpToTrophy={vi.fn()}
      />,
    );
    expect(screen.getByText('Challenges')).toBeTruthy();
    expect(screen.getByText(/49 to trophy/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search challenges'), { target: { value: 'wheelie' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tick challenge Wheelie' }));
    expect(onToggle).toHaveBeenCalledWith('challenge-vehicle-wheelie');
  });
});
