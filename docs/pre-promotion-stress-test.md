# Pre-promotion stress test — 2026-12-26 (v1.3.0)

Local production build (`vite preview`), Map tab, Filters → Show all
(all 14,159 pins), then 5 pan drags. No console/page errors, no horizontal
overflow in any run.

| Run | Load to map controls | Show-all + settle | JS heap |
|---|---|---|---|
| Android Pixel 7 (Chromium) | 1,878 ms | 2,540 ms | 30 MB |
| Android, slow network 400 kbps / 400 ms latency + 4× CPU throttle | 15,767 ms | 2,650 ms | 17 MB |
| iPhone 14 viewport (Chromium engine) | 1,877 ms | 2,444 ms | 30 MB |

## Gaps / honest limits
- **Real Safari/WebKit not run:** Playwright WebKit host dependencies are
  missing on this machine (`npx playwright install-deps` needs sudo).
  iPhone viewport was emulated in Chromium instead. Owner should smoke-test
  on a real iPhone (Home Screen PWA) before promotion.
- **Slow-network first load is heavy** (~16 s at 400 kbps): pin data chunks
  are large. Mitigations already in place: lazy chunks, service-worker cache
  after first load, curated map default. Repeat visits are cached.
- Heap figures are Chromium `performance.memory` only.

## Analytics decision
No analytics added. Free privacy-friendly options (Cloudflare Web Analytics,
Plausible/Umami self-host) either need an account/token the owner must create
or a third-party script; the app currently collects **zero** analytics and
says so in Legal/Privacy. If wanted later: Cloudflare Web Analytics (free,
no cookies, no personal data) — owner enables it in the Cloudflare dashboard
and adds the beacon token; update Legal privacy text at the same time.
