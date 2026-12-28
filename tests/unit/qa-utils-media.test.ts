/**
 * QA Area A — media utils with mocked external boundaries only
 * (Web Audio, Canvas, navigator.share, URL). Covers: sfx, shareCard.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeAnalytics, type TrackerAnalytics } from '../../src/utils/progress';
import { createInitialState } from '../../src/utils/storage';
import type { SfxName } from '../../src/utils/sfx';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

/* --------------------------------------------------------------------- sfx */
interface AudioStats {
  contexts: number; oscillators: number; bufferSources: number; buffers: number;
  gains: number; filters: number; resumes: number; starts: number; stops: number;
}

function installAudio(opts: { state?: string; resumeRejects?: boolean; ctorThrows?: boolean } = {}) {
  const stats: AudioStats = {
    contexts: 0, oscillators: 0, bufferSources: 0, buffers: 0,
    gains: 0, filters: 0, resumes: 0, starts: 0, stops: 0,
  };
  const param = () => ({
    setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  class FakeAudioContext {
    state = opts.state ?? 'running';
    currentTime = 10;
    sampleRate = 48000;
    destination = {};
    constructor() {
      stats.contexts += 1;
      if (opts.ctorThrows) throw new Error('audio blocked');
    }
    resume() {
      stats.resumes += 1;
      return opts.resumeRejects ? Promise.reject(new Error('no')) : Promise.resolve();
    }
    createOscillator() {
      stats.oscillators += 1;
      return {
        type: 'sine', frequency: param(), connect: vi.fn(),
        start: () => { stats.starts += 1; }, stop: () => { stats.stops += 1; },
      };
    }
    createGain() {
      stats.gains += 1;
      return { gain: param(), connect: vi.fn() };
    }
    createBiquadFilter() {
      stats.filters += 1;
      return { type: 'lowpass', frequency: param(), Q: param(), connect: vi.fn() };
    }
    createBuffer(_ch: number, length: number, sampleRate: number) {
      stats.buffers += 1;
      const data = new Float32Array(length);
      return { sampleRate, getChannelData: () => data };
    }
    createBufferSource() {
      stats.bufferSources += 1;
      return {
        buffer: null, connect: vi.fn(),
        start: () => { stats.starts += 1; }, stop: () => { stats.stops += 1; },
      };
    }
  }
  vi.stubGlobal('AudioContext', FakeAudioContext);
  return stats;
}

async function freshSfx() {
  vi.resetModules();
  return import('../../src/utils/sfx');
}

describe('sfx', () => {
  it('enabled by default; toggle gates playback; force overrides mute', async () => {
    const stats = installAudio();
    const sfx = await freshSfx();
    expect(sfx.isSfxEnabled()).toBe(true);
    sfx.playSfx('click');
    expect(stats.oscillators).toBeGreaterThan(0);
    const afterFirst = stats.oscillators;
    sfx.setSfxEnabled(false);
    expect(sfx.isSfxEnabled()).toBe(false);
    sfx.playSfx('click');
    expect(stats.oscillators).toBe(afterFirst); // muted: nothing scheduled
    sfx.playSfx('click', true); // force
    expect(stats.oscillators).toBeGreaterThan(afterFirst);
    sfx.setSfxEnabled(true);
    sfx.playSfx('nav');
    expect(stats.oscillators).toBeGreaterThan(afterFirst);
  });

  it('every named sound schedules oscillators/noise and stops what it starts', async () => {
    const stats = installAudio();
    const sfx = await freshSfx();
    const names: SfxName[] = [
      'nav', 'click', 'toggleOn', 'toggleOff', 'increment',
      'complete', 'platinum', 'sync', 'warn',
    ];
    for (const name of names) {
      const before = { ...stats };
      sfx.playSfx(name);
      expect(stats.oscillators, name).toBeGreaterThan(before.oscillators);
      expect(stats.starts, name).toBeGreaterThan(before.starts);
      expect(stats.starts, name).toBe(stats.stops);
    }
    // Platinum is the biggest sting; sync is noise-free (2 pure tones).
    const beforePlat = stats.oscillators;
    sfx.playSfx('platinum');
    expect(stats.oscillators - beforePlat).toBeGreaterThanOrEqual(7);
    const beforeSync = { ...stats };
    sfx.playSfx('sync');
    expect(stats.bufferSources).toBe(beforeSync.bufferSources);
    expect(stats.oscillators - beforeSync.oscillators).toBe(2);
  });

  it('context is created lazily once and reused; noise buffer cached', async () => {
    const stats = installAudio();
    const sfx = await freshSfx();
    expect(stats.contexts).toBe(0); // nothing until first play
    sfx.playSfx('click');
    sfx.playSfx('nav');
    sfx.playSfx('warn');
    expect(stats.contexts).toBe(1);
    expect(stats.buffers).toBe(1); // same sampleRate -> cached noise
  });

  it('suspended context resumes; resume rejection is swallowed', async () => {
    const stats = installAudio({ state: 'suspended', resumeRejects: true });
    const sfx = await freshSfx();
    expect(() => sfx.playSfx('click')).not.toThrow();
    expect(stats.resumes).toBe(1);
    expect(stats.oscillators).toBeGreaterThan(0);
    await Promise.resolve(); // let the caught rejection settle
  });

  it('no AudioContext / throwing constructor / unknown name never throw', async () => {
    vi.stubGlobal('AudioContext', undefined);
    let sfx = await freshSfx();
    expect(() => sfx.playSfx('complete')).not.toThrow();
    const stats = installAudio({ ctorThrows: true });
    sfx = await freshSfx();
    expect(() => sfx.playSfx('complete')).not.toThrow();
    expect(stats.contexts).toBe(1);
    const ok = installAudio();
    sfx = await freshSfx();
    expect(() => sfx.playSfx('bogus' as SfxName)).not.toThrow();
    expect(ok.oscillators).toBe(0);
  });
});

/* --------------------------------------------------------------- shareCard */
interface CtxStats {
  fillText: string[]; arcs: number[][]; gradients: number; roundRects: number;
  fills: number; strokes: number;
}

function installCanvas(opts: { ctxNull?: boolean; blob?: Blob | null } = {}) {
  const stats: CtxStats = { fillText: [], arcs: [], gradients: 0, roundRects: 0, fills: 0, strokes: 0 };
  const gradient = { addColorStop: vi.fn() };
  const ctx = {
    fillStyle: '', strokeStyle: '', font: '', textAlign: '', lineWidth: 0, lineCap: '',
    createLinearGradient: () => { stats.gradients += 1; return gradient; },
    createRadialGradient: () => { stats.gradients += 1; return gradient; },
    fillRect: vi.fn(), beginPath: vi.fn(),
    roundRect: () => { stats.roundRects += 1; },
    fill: () => { stats.fills += 1; },
    stroke: () => { stats.strokes += 1; },
    arc: (...args: number[]) => { stats.arcs.push(args); },
    fillText: (text: string) => { stats.fillText.push(text); },
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(() => (opts.ctxNull ? null : ctx) as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob')
    .mockImplementation(function (cb: BlobCallback) {
      cb(opts.blob === undefined ? new Blob(['png'], { type: 'image/png' }) : opts.blob);
    } as never);
  return stats;
}

const analytics = (over: Partial<TrackerAnalytics> = {}): TrackerAnalytics => ({
  ...computeAnalytics(createInitialState()), ...over,
});

async function freshShare() {
  vi.resetModules();
  return import('../../src/utils/shareCard');
}

describe('shareCard', () => {
  it('draws 1080x1920 card with percent, tiles, handle, extras; returns PNG blob', async () => {
    const stats = installCanvas();
    const { generateShareCardBlob } = await freshShare();
    const blob = await generateShareCardBlob({
      analytics: analytics({
        story100WeightedPercent: 42.26, trophiesUnlocked: 20, trophiesTotal: 55,
        nonPlatinumUnlocked: 20, nonPlatinumTotal: 54,
        story100ItemsCompleted: 12, story100ItemsTotal: 35,
      }),
      regionsSwept: 3, totalRegions: 7, handle: '@tester', streak: 5, county: 'Vice City',
    });
    expect(blob).toBeInstanceOf(Blob);
    expect(blob?.type).toBe('image/png');
    expect(stats.fillText).toContain('GTA VI COMPLETION REPORT');
    expect(stats.fillText).toContain('ROAD TO PLATINUM');
    expect(stats.fillText).toContain('42.3%');
    expect(stats.fillText).toContain('20/55');
    expect(stats.fillText).toContain('34 to Platinum');
    expect(stats.fillText).toContain('12/35');
    expect(stats.fillText).toContain('3/7 counties swept');
    expect(stats.fillText).toContain('@tester');
    expect(stats.fillText.some((t) => t.includes('5-day streak'))).toBe(true);
    expect(stats.fillText.some((t) => t.includes('Exploring Vice City'))).toBe(true);
    expect(stats.gradients).toBeGreaterThanOrEqual(4);
    expect(stats.roundRects).toBeGreaterThanOrEqual(3);
    // Ring arc sweep is proportional to percent.
    const ring = stats.arcs[1];
    expect(ring[4] - ring[3]).toBeCloseTo((42.26 / 100) * Math.PI * 2, 5);
  });

  it('percent clamps to 0..100, defaults handle, platinum tile, no extras', async () => {
    const stats = installCanvas();
    const { generateShareCardBlob } = await freshShare();
    await generateShareCardBlob({
      analytics: analytics({ story100WeightedPercent: 150, platinumUnlocked: true }),
      regionsSwept: 0, totalRegions: 7,
    });
    expect(stats.fillText).toContain('100.0%');
    expect(stats.fillText).toContain('Platinum Earned!');
    expect(stats.fillText).toContain('@Mafiasenator');
    expect(stats.fillText.some((t) => t.includes('streak'))).toBe(false);
    const stats2 = installCanvas();
    await generateShareCardBlob({
      analytics: analytics({ story100WeightedPercent: -20 }),
      regionsSwept: 0, totalRegions: 7, handle: '<script>alert(1)</script>',
    });
    expect(stats2.fillText).toContain('0.0%');
    // Handle is drawn as inert canvas text, never markup.
    expect(stats2.fillText).toContain('<script>alert(1)</script>');
  });

  it('null ctx or null blob -> null / failed', async () => {
    installCanvas({ ctxNull: true });
    let mod = await freshShare();
    expect(await mod.generateShareCardBlob({
      analytics: analytics(), regionsSwept: 0, totalRegions: 7,
    })).toBeNull();
    expect(await mod.shareOrDownloadProgressCard({
      analytics: analytics(), regionsSwept: 0, totalRegions: 7,
    })).toBe('failed');
    installCanvas({ blob: null });
    mod = await freshShare();
    expect(await mod.generateShareCardBlob({
      analytics: analytics(), regionsSwept: 0, totalRegions: 7,
    })).toBeNull();
  });

  it('share path: canShare+share success returns shared with a PNG File', async () => {
    installCanvas();
    const share = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    const { shareOrDownloadProgressCard } = await freshShare();
    const result = await shareOrDownloadProgressCard({
      analytics: analytics(), regionsSwept: 1, totalRegions: 7,
    });
    expect(result).toBe('shared');
    const arg = share.mock.calls[0][0] as { files: File[]; title: string };
    expect(arg.files[0]).toBeInstanceOf(File);
    expect(arg.files[0].type).toBe('image/png');
    expect(arg.files[0].name).toMatch(/^gta-vi-progress-\d{4}-\d{2}-\d{2}\.png$/);
  });

  it('share cancel/failure and no-canShare fall back to download', async () => {
    installCanvas();
    const create = vi.fn(() => 'blob:card');
    const revoke = vi.fn();
    class FakeURL extends URL {}
    FakeURL.createObjectURL = create as typeof URL.createObjectURL;
    FakeURL.revokeObjectURL = revoke as typeof URL.revokeObjectURL;
    vi.stubGlobal('URL', FakeURL);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', {
      configurable: true, value: () => Promise.reject(new Error('cancelled')),
    });
    const { shareOrDownloadProgressCard } = await freshShare();
    expect(await shareOrDownloadProgressCard({
      analytics: analytics(), regionsSwept: 0, totalRegions: 7,
    })).toBe('downloaded');
    expect(click).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith('blob:card');
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
    expect(await shareOrDownloadProgressCard({
      analytics: analytics(), regionsSwept: 0, totalRegions: 7,
    })).toBe('downloaded');
    expect(click).toHaveBeenCalledTimes(2);
    expect(document.querySelector('a[download]')).toBeNull();
  });
});
