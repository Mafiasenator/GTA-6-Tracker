import { describe, expect, it } from 'vitest';
import { dailyGoalState, dayKey } from '../../src/utils/dailyGoal';

describe('daily goal & streak', () => {
  const now = new Date(2026, 11, 26, 12, 0, 0);
  const daysAgo = (n: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() - n);
    return dayKey(d);
  };

  it('counts today and streak including today when goal met', () => {
    const state = dailyGoalState({ [daysAgo(0)]: 3, [daysAgo(1)]: 5, [daysAgo(2)]: 3, [daysAgo(3)]: 1 }, now);
    expect(state.todayTicks).toBe(3);
    expect(state.doneToday).toBe(true);
    expect(state.percent).toBe(100);
    expect(state.streak).toBe(3);
  });

  it('streak survives before playing today, breaks after a missed day', () => {
    expect(dailyGoalState({ [daysAgo(1)]: 3, [daysAgo(2)]: 3 }, now).streak).toBe(2);
    expect(dailyGoalState({ [daysAgo(2)]: 3 }, now).streak).toBe(0);
    expect(dailyGoalState({}, now)).toMatchObject({ todayTicks: 0, streak: 0, doneToday: false });
  });
});
