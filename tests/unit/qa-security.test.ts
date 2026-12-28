/**
 * QA Area D — static security invariants (no app code is executed):
 * index.html CSP/meta, public/_headers, firestore.rules, public/sw.js,
 * manifest, secret/guide-link/ETA string audits, XSS sink audit.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');

function walk(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(root, dir))) {
    const rel = join(dir, name);
    if (statSync(join(root, rel)).isDirectory()) out.push(...walk(rel, exts));
    else if (exts.some((e) => name.endsWith(e))) out.push(rel);
  }
  return out;
}
const srcFiles = walk('src', ['.ts', '.tsx']);
const srcText = new Map(srcFiles.map((f) => [f, read(f)]));

function cspDirectives(csp: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const part of csp.split(';').map((s) => s.trim()).filter(Boolean)) {
    const [name, ...values] = part.split(/\s+/);
    map.set(name, values);
  }
  return map;
}
const indexHtml = read('index.html');
const metaCsp = indexHtml.match(/http-equiv="Content-Security-Policy"\s*\n?\s*content="([^"]+)"/)?.[1] ?? '';
const headers = read('public/_headers');
const headerCsp = headers.match(/^\s*Content-Security-Policy:\s*(.+)$/m)?.[1] ?? '';

describe('index.html CSP + meta', () => {
  it('has a CSP meta with locked-down defaults', () => {
    expect(metaCsp).not.toBe('');
    const d = cspDirectives(metaCsp);
    expect(d.get('default-src')).toEqual(["'self'"]);
    expect(d.get('object-src')).toEqual(["'none'"]);
    expect(d.get('base-uri')).toEqual(["'self'"]);
    expect(d.get('form-action')).toEqual(["'self'"]);
    // No script escape hatches anywhere in the policy.
    expect(metaCsp).not.toContain("'unsafe-eval'");
    expect(d.get('script-src')).not.toContain("'unsafe-inline'");
    expect(d.get('script-src')).not.toContain('*');
    expect(d.get('connect-src')).not.toContain('*');
    // Known, deliberate exception: inline styles only.
    expect(d.get('style-src')).toContain("'unsafe-inline'");
  });

  it('script/connect/frame sources are an explicit allowlist (no wildcards except google subdomains)', () => {
    const d = cspDirectives(metaCsp);
    for (const [name, values] of d) {
      for (const v of values) {
        if (v.includes('*')) {
          expect(v, `${name}: ${v}`).toMatch(/^https:\/\/\*\.(googleapis|firebaseio|firebaseapp|googleusercontent)\.com$|^wss:\/\/\*\.firebaseio\.com$/);
        }
        expect(v, `${name}: ${v}`).not.toMatch(/^http:\/\//);
      }
    }
    expect(d.get('frame-src')).toContain('https://accounts.google.com');
  });

  it('meta basics: charset, referrer, theme-color, manifest, canonical, lang, title', () => {
    expect(indexHtml).toContain('<html lang="en">');
    expect(indexHtml).toContain('<meta charset="UTF-8" />');
    expect(indexHtml).toContain('name="referrer" content="strict-origin-when-cross-origin"');
    expect(indexHtml).toMatch(/name="theme-color" content="#[0-9a-f]{6}"/i);
    expect(indexHtml).toContain('rel="manifest" href="/manifest.webmanifest"');
    expect(indexHtml).toMatch(/rel="canonical" href="https:\/\//);
    expect(indexHtml).toMatch(/<title>[^<]+<\/title>/);
    // Only external scripts: the cookieless Cloudflare beacon.
    const scripts = [...indexHtml.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
    expect(scripts).toEqual(['/src/main.tsx', 'https://static.cloudflareinsights.com/beacon.min.js']);
    // No inline executable script bodies (JSON-LD only).
    for (const m of indexHtml.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (m[2].trim()) expect(m[1]).toContain('application/ld+json');
    }
  });
});

describe('public/_headers', () => {
  it('sets the security header set on /*', () => {
    for (const h of [
      'X-Content-Type-Options: nosniff',
      'X-Frame-Options: DENY',
      'Referrer-Policy: strict-origin-when-cross-origin',
      'Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()',
      'Cross-Origin-Opener-Policy: same-origin-allow-popups',
      'Strict-Transport-Security: max-age=31536000; includeSubDomains',
    ]) expect(headers).toContain(h);
  });

  it('header CSP matches meta CSP except frame-ancestors (header-only directive)', () => {
    const a = cspDirectives(metaCsp);
    const b = cspDirectives(headerCsp);
    expect(b.get('frame-ancestors')).toEqual(["'none'"]);
    b.delete('frame-ancestors');
    expect([...b.entries()].sort()).toEqual([...a.entries()].sort());
  });

  it('cache rules: shell revalidates, sw.js never cached, assets immutable', () => {
    expect(headers).toMatch(/\/index\.html\n\s+Cache-Control: public, max-age=0, must-revalidate/);
    expect(headers).toMatch(/\/sw\.js\n\s+Cache-Control: no-cache, no-store, must-revalidate/);
    expect(headers).toMatch(/\/assets\/\*\n\s+Cache-Control: public, max-age=31536000, immutable/);
  });
});

describe('firestore.rules invariants', () => {
  const rules = read('firestore.rules');
  it('owner-only single-doc access, list denied, default deny catch-all', () => {
    expect(rules).toContain("rules_version = '2';");
    expect(rules).toContain('match /users/{userId}');
    expect(rules).toContain('allow get: if isOwner(userId);');
    expect(rules).toContain('allow list: if false;');
    expect(rules).toContain('allow delete: if isOwner(userId);');
    expect(rules).toMatch(/match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
    // No broad allow anywhere.
    expect(rules).not.toMatch(/allow (read|write|get|list|create|update|delete)(,|\s)*[a-z, ]*: if true/);
    // Auth alone (without ownership) never grants access.
    expect(rules).not.toMatch(/allow [a-z, ]+: if isAuthenticated\(\)\s*;/);
  });

  it('create/update require owner + full schema validation + immutable ownerUid', () => {
    expect(rules).toMatch(/allow create: if isOwner\(userId\) &&\s*uidUnchanged\(userId\) &&\s*isValidUserTrackerDoc/);
    expect(rules).toMatch(/allow update: if isOwner\(userId\) &&\s*uidNotModified\(\) &&\s*areImmutableFieldsUnchanged\(\['ownerUid'\]\) &&\s*isValidUserTrackerDoc/);
  });

  it('document schema is an exact 7-field allowlist with bounded values', () => {
    for (const f of ['ownerUid', 'payloadJson', 'lastSavedAt', 'schemaVersion', 'storyPercent', 'trophiesUnlocked', 'syncedAt']) {
      expect(rules).toContain(`'${f}'`);
    }
    expect(rules).toContain('hasRequiredFields(allowedFields)');
    expect(rules).toContain('hasOnlyAllowedFields(allowedFields)');
    expect(rules).toContain('data.payloadJson.size() <= 800000');
    expect(rules).toMatch(/data\.storyPercent >= 0 &&\s*data\.storyPercent <= 100/);
    expect(rules).toMatch(/data\.trophiesUnlocked >= 0 &&\s*data\.trophiesUnlocked <= 55/);
    expect(rules).toMatch(/data\.schemaVersion >= 1 &&\s*data\.schemaVersion <= 10/);
    expect(rules).toContain('data.syncedAt == request.time');
    expect(rules).toContain('data.ownerUid == request.auth.uid');
    expect(rules).toContain('data.ownerUid == userId');
  });
});

describe('public/sw.js invariants', () => {
  const sw = read('public/sw.js');
  it('versioned caches, bounded tile cache, app shell precache', () => {
    expect(sw).toMatch(/const CACHE_NAME = 'gta6-tracker-v\d+';/);
    expect(sw).toContain("const TILE_CACHE_NAME = 'gta6-tiles-v1';");
    expect(sw).toContain('const MAX_MAP_TILES = 2500;');
    expect(sw).toContain('trimTileCache');
    expect(sw).toContain("['./', './index.html', './manifest.webmanifest', './icon.svg']");
  });

  it('fetch handler: GET-only, same-origin only, auth/token bypass, cache only basic 200', () => {
    expect(sw).toContain("if (event.request.method !== 'GET') return;");
    expect(sw).toContain('if (url.origin !== self.location.origin) return;');
    expect(sw).toContain("url.pathname.startsWith('/__/auth/')");
    expect(sw).toContain("url.search.includes('token=')");
    expect(sw.match(/response\.status === 200 && response\.type === 'basic'/g)?.length).toBeGreaterThanOrEqual(1);
    expect(sw).toContain("ct.startsWith('image/')");
    // Offline navigation falls back to the cached shell.
    expect(sw).toContain("event.request.mode === 'navigate'");
  });

  it('message handler: typed messages, prefetch is same-origin image tiles capped at 64', () => {
    for (const t of ['SKIP_WAITING', 'CLEAR_TILE_CACHE', 'GET_TILE_CACHE_STATS', 'PREFETCH_TILES']) {
      expect(sw).toContain(`'${t}'`);
    }
    expect(sw).toContain("u.includes('/map/gtadb/')");
    expect(sw).toContain('.slice(0, 64)');
    expect(sw).toContain('parsed.origin !== self.location.origin');
    expect(sw).not.toMatch(/eval\(|new Function/);
  });
});

describe('manifest', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  it('installable shape with existing icon files and matching theme', () => {
    expect(manifest.name).toBeTruthy();
    expect(manifest.short_name).toBeTruthy();
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.theme_color).toBe(manifest.background_color);
    expect(indexHtml).toContain(`content="${manifest.theme_color}"`);
    const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    for (const icon of manifest.icons) {
      expect(existsSync(join(root, 'public', icon.src.replace('./', ''))), icon.src).toBe(true);
      expect(icon.src).not.toMatch(/^https?:\/\//); // no remote icons
    }
    // No push-messaging / related-app surprises.
    expect(manifest.gcm_sender_id).toBeUndefined();
    expect(manifest.related_applications).toBeUndefined();
  });
});

describe('secret + string audits over src', () => {
  it('no private keys / tokens / credential assignments', () => {
    const patterns: Array<[string, RegExp]> = [
      ['private key block', /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/],
      ['github token', /ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/],
      ['aws key', /AKIA[0-9A-Z]{16}/],
      ['openai-style key', /sk-(live|proj)-[A-Za-z0-9]{16,}/],
      ['slack token', /xox[baprs]-[A-Za-z0-9-]{10,}/],
      ['password assignment', /(password|passwd|client_secret|private_key)\s*[:=]\s*['"][^'"]{4,}['"]/i],
      ['bearer literal', /Bearer\s+[A-Za-z0-9._-]{20,}/],
    ];
    for (const [label, re] of patterns) {
      for (const [file, text] of srcText) {
        expect(re.test(text), `${label} in ${file}`).toBe(false);
      }
      expect(re.test(indexHtml), `${label} in index.html`).toBe(false);
    }
  });

  it('public web identifiers are confined to their known files', () => {
    // Firebase web apiKey + reCAPTCHA Enterprise site key are public
    // identifiers (restricted by domain/App Check), not secrets — but they
    // must not proliferate into other files.
    const googleKeyFiles = srcFiles.filter((f) => /AIza[0-9A-Za-z_-]{20,}/.test(srcText.get(f)!));
    expect(googleKeyFiles).toEqual(['src/lib/firebase.ts']);
    const recaptchaFiles = srcFiles.filter((f) => /6Le[A-Za-z0-9_-]{30,}/.test(srcText.get(f)!));
    expect(recaptchaFiles).toEqual(['src/lib/firebase.ts']);
    // Cloudflare beacon token only in index.html.
    expect(indexHtml).toContain('data-cf-beacon');
    for (const [file, text] of srcText) expect(text, file).not.toContain('data-cf-beacon');
  });

  it('no ETA / estimated-time strings in src (owner removed the concept)', () => {
    const eta = /\bETA\b|estimated (time|duration|minutes|hours)|time estimate|est\.\s*\d+\s*(min|h)\b/i;
    for (const [file, text] of srcText) {
      expect(eta.test(text), `ETA string in ${file}`).toBe(false);
    }
  });

  const guideDomains = /gtabase\.com|powerpyx\.com|gta\.fandom\.com|gta6help|ign\.com|gamesradar|polygon\.com|rockstargames\.com/i;
  it('no external guide links in rendered/app code (components, hooks, utils, App)', () => {
    const appCode = srcFiles.filter((f) => !f.startsWith(join('src', 'data')));
    for (const file of appCode) {
      // Attribution text (gtadb/GTA6Help credit) is fine; clickable guide URLs are not.
      const urls = srcText.get(file)!.match(/https?:\/\/[^\s'"`)]+/g) ?? [];
      for (const url of urls) expect(guideDomains.test(url), `${url} in ${file}`).toBe(false);
    }
  });

  // BUG (src/data/mapPins.ts:399+, verifiedGtadbPins.ts:28+,
  // remainingPins.ts): pin sourceUrls still embed guide-site URLs
  // (gtabase/powerpyx/fandom) that ship in the JS bundle even though no
  // component renders them — leftover from before "remove all external
  // guide links". Attribution URLs (gtadb/github) are not the issue.
  it.fails('no guide-site URLs anywhere in src, including pin data', () => {
    const offenders = srcFiles.filter((f) =>
      /gtabase\.com|powerpyx\.com|gta\.fandom\.com/.test(srcText.get(f)!));
    expect(offenders).toEqual([]);
  });

  it('external anchors use noopener noreferrer; no javascript: URLs', () => {
    for (const [file, text] of srcText) {
      expect(text, file).not.toMatch(/href=\{?["'`]javascript:/i);
      for (const m of text.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) {
        expect(m[0], `${file}: ${m[0].slice(0, 80)}`).toContain('rel="noopener noreferrer"');
      }
    }
  });
});

describe('XSS sink audit', () => {
  it('dangerouslySetInnerHTML / innerHTML / eval sinks: known list only', () => {
    const sinks: Array<[string, RegExp]> = [
      ['dangerouslySetInnerHTML', /dangerouslySetInnerHTML/],
      ['innerHTML assignment', /\.innerHTML\s*=/],
      ['outerHTML assignment', /\.outerHTML\s*=/],
      ['insertAdjacentHTML', /insertAdjacentHTML/],
      ['eval', /\beval\s*\(/],
      ['Function constructor', /new Function\s*\(/],
      ['document.write', /document\.write\s*\(/],
    ];
    const found: string[] = [];
    for (const [label, re] of sinks) {
      for (const [file, text] of srcText) {
        if (re.test(text)) found.push(`${label} @ ${relative(root, join(root, file))}`);
      }
    }
    // Exactly one known sink: the printable-checklist popup in
    // SettingsView, audited below. Anything new must be reviewed + added
    // here deliberately.
    expect(found).toEqual(['document.write @ src/components/settings/SettingsView.tsx']);
  });

  it('the one document.write sink escapes interpolated data and nulls opener', () => {
    const settings = read('src/components/settings/SettingsView.tsx');
    expect(settings).toContain('const escapeHtml =');
    expect(settings).toContain(".replace(/&/g, '&amp;')");
    expect(settings).toContain(".replace(/</g, '&lt;')");
    expect(settings).toContain('win.opener = null;');
    // Every user/data-derived interpolation in the print HTML is escaped:
    // names/grades go through escapeHtml, counts are numbers.
    const printBlock = settings.slice(settings.indexOf('const handlePrintRemaining'), settings.indexOf('win.document.close()'));
    expect(printBlock).toContain('escapeHtml(c.name)');
    expect(printBlock).toContain('escapeHtml(t.name)');
    expect(printBlock).toContain('escapeHtml(t.unlockExplanation)');
    expect(printBlock).not.toMatch(/\$\{(?!escapeHtml|formatNumber|new Date|remaining|state\.|c\.officialOrder|c\.weightPercent|t\.grade)/);
  });

  it('window.open is confined to the print popup with a blank URL', () => {
    const opens: string[] = [];
    for (const [file, text] of srcText) {
      for (const m of text.matchAll(/window\.open\(([^)]*)\)/g)) opens.push(`${file}: ${m[1].trim()}`);
    }
    expect(opens).toEqual(["src/components/settings/SettingsView.tsx: '', '_blank', 'width=900,height=720'"]);
  });
});
