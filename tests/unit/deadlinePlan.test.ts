import { describe, expect, it } from 'vitest';
import { CHECKLIST_ITEMS } from '../../src/data/checklist';
import { DEFAULT_MAP_PINS } from '../../src/data/mapPins';
import { buildFastTaskQueue } from '../../src/utils/fastQueue';
import {
  chapterPace, computeDeadlinePlan, daysLeftToDeadline, sortDeadlineTrophies, todayStatus,
} from '../../src/utils/deadlinePlan';
import { computeAnalytics } from '../../src/utils/progress';
import { createInitialState, sanitizeAndMergeState } from '../../src/utils/storage';
import { TROPHIES } from '../../src/data/trophies';

function tasksFor(st = createInitialState()) {
  return buildFastTaskQueue(CHECKLIST_ITEMS, st.checklist, DEFAULT_MAP_PINS, {
    currentChapter: 1, currentRegion: 'Leonida Keys', countyFilter: 'all', categoryFilter: 'all',
    excludeCars: false, excludeHunting: false, excludeWeapons: false, excludeMainStory: false,
    currentChapterOnly: false, spoilerSafe: false, snoozedIds: new Set(),
  });
}

describe('deadline plan', () => {
  it('28 Dec–3 Jan is 7 playing days; defaults are 2027-01-03, 7 h/day', () => {
    expect(daysLeftToDeadline('2027-01-03', new Date(2026, 11, 27, 23, 28)).daysLeft).toBe(7);
    expect(daysLeftToDeadline('2027-01-03', new Date(2026, 11, 28, 10)).daysLeft).toBe(7);
    expect(daysLeftToDeadline('2027-01-03', new Date(2027, 0, 3, 10)).daysLeft).toBe(1);
    expect(daysLeftToDeadline('2027-01-03', new Date(2027, 0, 4, 10)).overdue).toBe(true);
    const st = createInitialState();
    expect(st.settings.deadlineDate).toBe('2027-01-03');
    expect(st.settings.deadlineHoursPerDay).toBe(7);
    expect(st.settings.deadlinePlanEnabled).toBe(true);
  });

  it('daily quota splits remaining %/trophies/pins/chunks over days left', () => {
    const st = createInitialState();
    const plan = computeDeadlinePlan(st, computeAnalytics(st), tasksFor(st), 'balanced', new Date(2026, 11, 28, 10));
    expect(plan.daysLeft).toBe(7);
    expect(plan.percentPerDay).toBeCloseTo(plan.remainingPercent / 7, 1);
    expect(plan.trophiesPerDay).toBe(Math.ceil(plan.remainingTrophies / 7));
    expect(plan.pinsPerDay).toBe(Math.ceil(plan.remainingPins / 7));
    expect(plan.chunksPerDay).toBe(Math.ceil(plan.totalChunksRemaining / 7));
    expect(plan.chunksPerHour).toBeCloseTo(plan.chunksPerDay / 7, 0);
    expect(plan.phase).toBe('story');
  });

  it('quota recalculates: behind raises it, progress lowers it', () => {
    const st = createInitialState();
    const early = computeDeadlinePlan(st, computeAnalytics(st), tasksFor(st), 'balanced', new Date(2026, 11, 28, 10));
    const laterNoProgress = computeDeadlinePlan(st, computeAnalytics(st), tasksFor(st), 'balanced', new Date(2026, 11, 31, 10));
    expect(laterNoProgress.chunksPerDay).toBeGreaterThan(early.chunksPerDay);
    expect(laterNoProgress.percentPerDay).toBeGreaterThan(early.percentPerDay);

    const progressed = createInitialState();
    for (const item of CHECKLIST_ITEMS.slice(0, 10)) {
      progressed.checklist[item.id] = {
        current: item.requiredCount, completed: true, subChecked: [], note: '',
      };
    }
    const after = computeDeadlinePlan(
      progressed, computeAnalytics(progressed), tasksFor(progressed), 'balanced', new Date(2026, 11, 28, 10),
    );
    expect(after.remainingPercent).toBeLessThan(early.remainingPercent);
    expect(after.chunksPerDay).toBeLessThan(early.chunksPerDay);
  });

  it('today status: on-track, behind late in day, done at quota', () => {
    const st = createInitialState();
    const plan = computeDeadlinePlan(st, computeAnalytics(st), tasksFor(st), 'balanced', new Date(2026, 11, 28, 10));
    expect(todayStatus(plan, 0, 0, new Date(2026, 11, 28, 10)).status).toBe('on-track');
    expect(todayStatus(plan, 0, 0, new Date(2026, 11, 28, 21)).status).toBe('behind');
    const done = todayStatus(plan, plan.chunksPerDay, plan.percentPerDay, new Date(2026, 11, 28, 21));
    expect(done.status).toBe('done');
    expect(done.chunksLeftToday).toBe(0);
  });

  it('tight or passed date warns plainly and suggests extending', () => {
    const st = createInitialState();
    const tight = computeDeadlinePlan(st, computeAnalytics(st), tasksFor(st), 'balanced', new Date(2027, 0, 2, 10));
    expect(tight.warning).toMatch(/Very tight/);
    expect(tight.suggestedDeadlineDate).toBeTruthy();
    expect(tight.suggestedDeadlineDate! > tight.deadlineDate).toBe(true);
    const overdue = computeDeadlinePlan(st, computeAnalytics(st), tasksFor(st), 'balanced', new Date(2027, 0, 5, 10));
    expect(overdue.overdue).toBe(true);
    expect(overdue.warning).toMatch(/Deadline passed/);
    expect(overdue.suggestedDeadlineDate).toBeTruthy();
    // Extending the date instantly lowers the daily quota.
    const extended = createInitialState();
    extended.settings.deadlineDate = '2027-01-20';
    const calm = computeDeadlinePlan(extended, computeAnalytics(extended), tasksFor(extended), 'balanced', new Date(2026, 11, 28, 10));
    const base = computeDeadlinePlan(st, computeAnalytics(st), tasksFor(st), 'balanced', new Date(2026, 11, 28, 10));
    expect(calm.daysLeft).toBeGreaterThan(base.daysLeft);
    expect(calm.chunksPerDay).toBeLessThan(base.chunksPerDay);
  });

  it('chapter pace spreads remaining chapters to the deadline; trophy sort puts missables first', () => {
    const st = createInitialState();
    const plan = computeDeadlinePlan(st, computeAnalytics(st), tasksFor(st), 'balanced', new Date(2026, 11, 28, 10));
    const pace = chapterPace(1, plan, new Date(2026, 11, 28, 10));
    expect(pace.map((c) => c.chapter)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(pace[pace.length - 1].byDate).toBe('2027-01-03');
    const sorted = sortDeadlineTrophies(TROPHIES, st, plan.phase);
    const firstLocked = sorted.find((t) => !st.trophies[t.id]?.unlocked)!;
    expect(firstLocked.missableRisk).not.toBe('safe_post_game');
    expect(sorted[sorted.length - 1].grade).toBe('platinum');
  });

  it('settings survive sanitize; bad values fall back to defaults', () => {
    const st = createInitialState();
    st.settings.deadlineDate = '2027-01-10';
    st.settings.deadlineHoursPerDay = 8;
    const round = sanitizeAndMergeState(JSON.parse(JSON.stringify(st)));
    expect(round.settings.deadlineDate).toBe('2027-01-10');
    expect(round.settings.deadlineHoursPerDay).toBe(8);
    const bad = JSON.parse(JSON.stringify(st));
    bad.settings.deadlineDate = 'not-a-date';
    bad.settings.deadlineHoursPerDay = 99;
    const fixed = sanitizeAndMergeState(bad);
    expect(fixed.settings.deadlineDate).toBe('2027-01-03');
    expect(fixed.settings.deadlineHoursPerDay).toBe(16);
  });

  it('toggle OFF disables plan everywhere, preserves date/hours; ON restores', () => {
    const st = createInitialState();
    st.settings.deadlineDate = '2027-01-10';
    st.settings.deadlineHoursPerDay = 8;
    st.settings.deadlinePlanEnabled = false;
    const off = computeDeadlinePlan(st, computeAnalytics(st), tasksFor(st), 'balanced', new Date(2026, 11, 28, 10));
    expect(off.enabled).toBe(false);
    const round = sanitizeAndMergeState(JSON.parse(JSON.stringify(st)));
    expect(round.settings.deadlinePlanEnabled).toBe(false);
    expect(round.settings.deadlineDate).toBe('2027-01-10');
    expect(round.settings.deadlineHoursPerDay).toBe(8);
    round.settings.deadlinePlanEnabled = true;
    const on = computeDeadlinePlan(round, computeAnalytics(round), tasksFor(round), 'balanced', new Date(2026, 11, 28, 10));
    expect(on.enabled).toBe(true);
    expect(on.deadlineDate).toBe('2027-01-10');
    expect(on.hoursPerDay).toBe(8);
  });
});
