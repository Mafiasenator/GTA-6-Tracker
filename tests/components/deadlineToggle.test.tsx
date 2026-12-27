import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DeadlinePlanCard } from '../../src/components/coach/DeadlinePlanCard';
import { computeDeadlinePlan } from '../../src/utils/deadlinePlan';
import { computeAnalytics } from '../../src/utils/progress';
import { createInitialState } from '../../src/utils/storage';

describe('Deadline Plan toggle UI', () => {
  it('OFF renders no card/pace; ON renders deadline card', () => {
    const st = createInitialState();
    st.settings.deadlinePlanEnabled = false;
    const off = computeDeadlinePlan(st, computeAnalytics(st), [], 'balanced', new Date(2026, 11, 28, 10));
    const { container, rerender } = render(<DeadlinePlanCard plan={off} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<DeadlinePlanCard plan={off} variant="pace" computeFrom={{ state: st, analytics: computeAnalytics(st), tasks: [] }} />);
    expect(container).toBeEmptyDOMElement();
    st.settings.deadlinePlanEnabled = true;
    const on = computeDeadlinePlan(st, computeAnalytics(st), [], 'balanced', new Date(2026, 11, 28, 10));
    rerender(<DeadlinePlanCard plan={on} />);
    expect(screen.getByText(/Deadline Plan/)).toBeInTheDocument();
  });
});
