import { fireEvent, render, screen, within } from '@testing-library/react';
import { Home, Map as MapIcon } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { Fast100View } from '../../src/components/fast/Fast100View';
import {
  CheckBounce,
  GlassBottomSheet,
  GlassSegmentedControl,
  GlassTabBar,
  GlassToggle,
} from '../../src/components/ui/LiquidGlass';
import { computeAnalytics } from '../../src/utils/progress';
import { createInitialState } from '../../src/utils/storage';

describe('LiquidGlass UI primitives (RTL)', () => {
  it('GlassToggle reflects aria-checked and toggles cleanly', () => {
    const onChange = vi.fn();
    render(<GlassToggle label="Spoiler-safe mode" checked={false} onChange={onChange} />);
    const sw = screen.getByRole('switch', { name: 'Spoiler-safe mode' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('GlassSegmentedControl marks selected tab and invokes onChange', () => {
    const onChange = vi.fn();
    render(
      <GlassSegmentedControl
        ariaLabel="Budget"
        value="30"
        onChange={onChange}
        options={[
          { value: '30', label: '30m' },
          { value: '60', label: '1h' },
        ]}
      />
    );
    expect(screen.getByRole('tab', { name: '30m' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: '1h' }));
    expect(onChange).toHaveBeenCalledWith('60');
  });

  it('GlassBottomSheet renders portal, closes on Escape & button, and locks body scroll', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <GlassBottomSheet open title="Test Sheet" onClose={onClose}>
        <p>Sheet content</p>
      </GlassBottomSheet>
    );
    expect(screen.getByRole('dialog', { name: 'Test Sheet' })).toBeInTheDocument();
    expect(document.documentElement.getAttribute('data-sheet-open')).toBe('true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close Test Sheet' }));
    expect(onClose).toHaveBeenCalledTimes(2);
    rerender(
      <GlassBottomSheet open={false} title="Test Sheet" onClose={onClose}>
        <p>Sheet content</p>
      </GlassBottomSheet>
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('GlassTabBar marks active tab and CheckBounce triggers callback', () => {
    const onSelect = vi.fn();
    const onCheck = vi.fn();
    render(
      <>
        <GlassTabBar
          items={[
            { id: 'home', label: 'Home', icon: Home },
            { id: 'map', label: 'Map', icon: MapIcon },
          ]}
          activeId="home"
          onSelect={onSelect}
        />
        <CheckBounce checked={false} onClick={onCheck} ariaLabel="Complete item" />
      </>
    );
    expect(screen.getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(screen.getByRole('button', { name: 'Map' }));
    expect(onSelect).toHaveBeenCalledWith('map');
    fireEvent.click(screen.getByRole('button', { name: 'Complete item' }));
    expect(onCheck).toHaveBeenCalledTimes(1);
  });
});

describe('Fast100View component', () => {
  it('renders one chunk, exclusions-only filters, ShareSheet recap option & Done', () => {
    const st = createInitialState();
    const analytics = computeAnalytics(st);
    const onDone = vi.fn();
    render(
      <Fast100View
        state={st}
        analytics={analytics}
        onToggleChecklistComplete={vi.fn()}
        onSetValue={onDone}
        onToggleSnoozeTask={vi.fn()}
        onClearSnoozed={vi.fn()}
        onSetCurrentRegion={vi.fn()}
        onShowOnMap={vi.fn()}
        onJumpToChecklist={vi.fn()}
        canUndo={false}
        onUndo={vi.fn()}
      />
    );
    expect(screen.getByText(/DO THIS NEXT/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Deadline Plan/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Burnout meter/i).length).toBeGreaterThan(0);
    // Merged Fast: no Coach card, voice, top-undo or reshuffle; one Not-today.
    expect(screen.queryByLabelText('Coach')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Voice check-off/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo last action' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reshuffle session mix' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Not .* today$/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Filters', exact: true }));
    const exclusions = screen.getByRole('dialog', { name: 'Fast Exclusions' });
    expect(within(exclusions).getByRole('switch', { name: 'Exclude cars & races' })).toBeInTheDocument();
    expect(within(exclusions).queryByText(/Chunk size/i)).not.toBeInTheDocument();
    expect(within(exclusions).queryByRole('tab', { name: 'Chill' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close Fast Exclusions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Share', exact: true }));
    const shareSheet = screen.getByRole('dialog', { name: 'Share' });
    expect(within(shareSheet).getByRole('button', { name: 'Share session recap', exact: true })).toBeInTheDocument();
    expect(within(shareSheet).getByRole('button', { name: 'Share progress card', exact: true })).toBeInTheDocument();
    fireEvent.click(within(shareSheet).getByRole('button', { name: 'Close Share' }));
    fireEvent.click(screen.getByRole('button', { name: /Done — next task/i }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe('Fast Partial syncs to checklist', () => {
  it('Save partial writes current + partial count via onSetValue', () => {
    const st = createInitialState();
    const onSetValue = vi.fn();
    render(
      <Fast100View
        state={st}
        analytics={computeAnalytics(st)}
        onToggleChecklistComplete={vi.fn()}
        onSetValue={onSetValue}
        onToggleSnoozeTask={vi.fn()}
        onClearSnoozed={vi.fn()}
        onSetCurrentRegion={vi.fn()}
        onShowOnMap={vi.fn()}
        onJumpToChecklist={vi.fn()}
        canUndo={false}
        onUndo={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Partial', exact: true }));
    // Partial counter shows "done / chunk"; default must be at least 1.
    const counter = screen.getByText(/^[\d,]+ \/ [\d,]+$/);
    const [done, chunk] = counter.textContent!.split('/').map((x) => Number(x.replace(/,/g, '').trim()));
    expect(done).toBeGreaterThanOrEqual(1);
    expect(done).toBeLessThanOrEqual(chunk);
    fireEvent.click(screen.getByRole('button', { name: /Save partial & next/i }));
    expect(onSetValue).toHaveBeenCalledTimes(1);
    const [id, value] = onSetValue.mock.calls[0];
    expect(typeof id).toBe('string');
    // Fresh state current is 0, so checklist value must equal partial done.
    expect(value).toBe(done);
    expect(value).toBeGreaterThan(0);
  });
});
