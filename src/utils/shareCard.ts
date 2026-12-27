/*
 * ============================================================================
 * FILE: src/utils/shareCard.ts — 1080x1920 Shareable Progress Card Generator
 * ============================================================================
 * In plain English:
 *   Draws a sleek vertical 1080x1920 (Instagram Story / Reel / Shorts ready)
 *   progress summary card directly in the browser using Canvas — no server
 *   needed. Shows Story 100% ring, Trophy count, completed regions, and your
 *   handle, ready to download or share with one tap.
 * ============================================================================
 */
import type { TrackerAnalytics } from './progress';

export interface ShareCardOptions {
  analytics: TrackerAnalytics;
  regionsSwept: number;
  totalRegions: number;
  handle?: string;
  streak?: number;
  county?: string;
}

export async function generateShareCardBlob(opts: ShareCardOptions): Promise<Blob | null> {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Dynamic Vice City sunset gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0a0718');
  bg.addColorStop(0.5, '#1a1033');
  bg.addColorStop(1, '#08202c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Ambient neon glows
  const g1 = ctx.createRadialGradient(880, 320, 40, 880, 320, 560);
  g1.addColorStop(0, 'rgba(255, 79, 154, 0.36)');
  g1.addColorStop(1, 'transparent');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(200, 1560, 40, 200, 1560, 620);
  g2.addColorStop(0, 'rgba(45, 226, 220, 0.28)');
  g2.addColorStop(1, 'transparent');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // Frosted glass main card
  const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  };
  roundRect(72, 160, W - 144, H - 320, 64);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Title
  ctx.fillStyle = '#fde047';
  ctx.font = '700 32px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GTA VI COMPLETION REPORT', W / 2, 290);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 84px system-ui, -apple-system, sans-serif';
  ctx.fillText('ROAD TO PLATINUM', W / 2, 392);

  // Central frosted progress ring (Story 100%)
  const cx = W / 2;
  const cy = 740;
  const R = 210;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 36;
  ctx.stroke();

  const pct = Math.max(0, Math.min(100, opts.analytics.story100WeightedPercent));
  const ringGrad = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  ringGrad.addColorStop(0, '#ff4f9a');
  ringGrad.addColorStop(1, '#2de2dc');
  ctx.beginPath();
  ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + (pct / 100) * Math.PI * 2);
  ctx.strokeStyle = ringGrad;
  ctx.lineWidth = 36;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 108px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${pct.toFixed(1)}%`, cx, cy + 28);
  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.font = '600 34px system-ui, -apple-system, sans-serif';
  ctx.fillText('STORY 100%', cx, cy + 84);

  // Two glass stat tiles
  const drawTile = (x: number, y: number, label: string, value: string, sub: string, color: string) => {
    roundRect(x, y, 420, 260, 42);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = '700 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(label, x + 210, y + 66);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 78px system-ui, -apple-system, sans-serif';
    ctx.fillText(value, x + 210, y + 162);
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.font = '500 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(sub, x + 210, y + 216);
  };

  drawTile(
    112,
    1060,
    'PS5 TROPHIES',
    `${opts.analytics.trophiesUnlocked}/${opts.analytics.trophiesTotal}`,
    opts.analytics.platinumUnlocked ? 'Platinum Earned!' : `${opts.analytics.nonPlatinumTotal - opts.analytics.nonPlatinumUnlocked} to Platinum`,
    '#2de2dc'
  );
  drawTile(
    548,
    1060,
    'CHECKLIST',
    `${opts.analytics.story100ItemsCompleted}/${opts.analytics.story100ItemsTotal}`,
    `${opts.regionsSwept}/${opts.totalRegions} counties swept`,
    '#ff7ab8'
  );

  // Footer
  const handle = opts.handle || '@Mafiasenator';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '600 34px system-ui, -apple-system, sans-serif';
  ctx.fillText(handle, W / 2, 1460);
  const extras = [
    opts.streak ? `${opts.streak}-day streak` : '',
    opts.county ? `Sweeping ${opts.county}` : '',
  ].filter(Boolean).join('  ·  ');
  if (extras) {
    ctx.fillStyle = '#fde047';
    ctx.font = '700 34px system-ui, -apple-system, sans-serif';
    ctx.fillText(extras, W / 2, 1524);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = '500 26px ui-monospace, monospace';
  ctx.fillText('gta-6-tracker.nikk22.workers.dev', W / 2, 1588);
  ctx.fillText(new Date().toLocaleDateString(), W / 2, 1644);

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

export async function shareOrDownloadProgressCard(opts: ShareCardOptions): Promise<'shared' | 'downloaded' | 'failed'> {
  const blob = await generateShareCardBlob(opts);
  if (!blob) return 'failed';
  const file = new File([blob], `gta-vi-progress-${new Date().toISOString().slice(0, 10)}.png`, { type: 'image/png' });
  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'GTA VI Progress Report' });
      return 'shared';
    } catch {
      // User cancelled or share failed; fall back to download
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return 'downloaded';
}

export interface CountyShareOptions {
  name: string;
  headline: string;
  percent: number;
  found: number;
  total: number;
  remaining: number;
  lines: string[];
  color?: string;
}

/** 1080x1350 county spotlight card for Community posts / stories. */
export async function shareOrDownloadCountyCard(opts: CountyShareOptions): Promise<'shared' | 'downloaded' | 'failed'> {
  const W = 1080; const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return 'failed';
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0a0718'); bg.addColorStop(0.55, '#1a1033'); bg.addColorStop(1, '#08202c');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(880, 260, 40, 880, 260, 560);
  glow.addColorStop(0, `${opts.color ?? '#ff4f9a'}55`); glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fde047'; ctx.font = '700 34px system-ui, sans-serif';
  ctx.fillText('COUNTY SPOTLIGHT', 80, 130);
  ctx.fillStyle = '#ffffff'; ctx.font = '800 96px system-ui, sans-serif';
  ctx.fillText(opts.name.toUpperCase(), 80, 240);
  ctx.font = '600 44px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.85)';
  const words = opts.headline.split(' '); let line = ''; let y = 330;
  for (const w of words) {
    if (ctx.measureText(`${line} ${w}`).width > W - 160 && line) { ctx.fillText(line, 80, y); y += 58; line = w; }
    else line = line ? `${line} ${w}` : w;
  }
  if (line) ctx.fillText(line, 80, y);
  y += 90;
  ctx.fillStyle = '#ffffff'; ctx.font = '800 120px system-ui, sans-serif';
  ctx.fillText(`${opts.percent.toFixed(1)}%`, 80, y + 80);
  ctx.font = '600 36px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText(`${opts.found.toLocaleString()} found · ${opts.remaining.toLocaleString()} left of ${opts.total.toLocaleString()} mapped`, 80, y + 150);
  y += 260;
  ctx.font = '600 40px system-ui, sans-serif';
  for (const l of opts.lines.slice(0, 5)) {
    ctx.fillStyle = opts.color ?? '#2de2dc'; ctx.fillText('▸', 80, y);
    ctx.fillStyle = '#ffffff'; ctx.fillText(l, 140, y); y += 68;
  }
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.font = '500 30px ui-monospace, monospace';
  ctx.fillText('@Mafiasenator · gta-6-tracker.nikk22.workers.dev', 80, H - 80);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
  if (!blob) return 'failed';
  const file = new File([blob], `county-spotlight-${opts.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`, { type: 'image/png' });
  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: `${opts.name} — County Spotlight` }); return 'shared'; } catch { /* fall through */ }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
  return 'downloaded';
}
