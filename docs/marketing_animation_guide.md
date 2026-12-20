# Arc Marketing & Animation Guide

A practical reference explaining every animation built in code on the Arc sign-in/landing page, plus vetted sources, licences, export specs, and exact file hookups if you choose to add optional external media later.

---

## 1. What Was Built Entirely in Code (Zero External Assets)

Everything currently running on the landing page uses **plain HTML, CSS, and Vanilla JavaScript (`0 kB` external animation dependencies)** and requires **no outside downloads or attributions**:

- **Hero Entrance & Subtle Mouse Parallax** ([styles.css](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/styles.css), [landing.js](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/landing.js)): Staggered vertical reveal on headline lines, subtext, scenario tabs, and demo window settle, plus desktop fine-pointer parallax tilt. `#auth-card` stays completely static and interactive at frame zero.
- **Interactive 4-Scenario Product Demo** (`#landing-demo-section` in [index.html](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/index.html)): `~12s` autoplay loop across sleep, workout, task, and weekly summary with animated `This week` counters, 7-day strip dots, and hover/tab pause.
- **"One Line Becomes Data" Showcase** (`#landing-transform-showcase`): Sequential lime phrase highlight (`transform: scaleX`), structured badge chips, GPU chip flight into a sample `This week` card, and counter increments.
- **"A Day in Arc" Scroll Story** (`#landing-day-story`): Sticky desktop scroll sequence (`>= 768px`) stepping through morning sleep, lunch meal, afternoon task, evening workout, and assembled weekly bars (collapses cleanly into a vertical stack on mobile and reduced motion).
- **Week Assembling Visual** (`#landing-week-visual`): Sequential vertical bar chart (`transform: scaleY`), 7-day streak dot lighting, and tasteful CSS halo/spark streak celebration.
- **Spotlight Cards & Magnetic CTA**: Compositor-only mouse spotlight glow on `.hiw-card` and `.track-card`, plus `±6px` magnetic pull on `#cta-signup-btn`.
- **Ambient Motion & Section Reveals**: Dot grid, soft lime radial blobs, dual opposite-direction marquee rows, scroll-drawn "How it works" connector line, and single-fire `[data-reveal]` transitions.

> All text tokens, icons (inline SVGs in [index.html](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/index.html)), and your Arc logo ([arc-logo.png](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/arc-logo.png), [arc-favicon.png](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/arc-favicon.png)) are already self-contained inside `frontend/`.

---

## 2. Optional Assets That Can Elevate the Page Further

If you want to layer richer visual media later:
1. **Micro Lottie animations** — Subtle looping checkmarks, streak celebration bursts, or empty-state sleep/workout glyphs.
2. **Interactive Rive UI widget** — Stateful toggle or progress mascot responding directly to hover/click states.
3. **Spot illustrations** — Calm editorial spot graphics for FAQ, onboarding, or feature cards.
4. **Short silent product video clip** — Real screen recording of Arc logging a day and streaming an insight (useful as an expandable modal or social promo reel).
5. **Social share Open Graph image (`og:image`)** — Static `1200×630` preview banner when sharing your link on LinkedIn, X, WhatsApp, or Discord.
6. **Subtle UI feedback audio (opt-in only)** — Ultra-soft pop/chime strictly triggered by explicit user click (never autoplayed).

---

## 3. Where to Source Each Asset (Verified Sites, Keywords, Free Status & Licences)

Always copy downloaded files locally into `frontend/assets/` (never hotlink external CDNs for media). Verify the licence badge on the **individual download page** before copying, because several platforms host mixed free + pro/marketplace items.

| Asset Type | Platform | Suggested Search Keywords | Free Tier? | Verified Licence & Attribution Rules |
| :--- | :--- | :--- | :--- | :--- |
| **Animated vector glyphs** | [LottieFiles](https://lottiefiles.com) (`Free` filter only) | `"checkmark pulse"`, `"minimal calendar"`, `"running minimal"`, `"moon sleep"`, `"confetti minimal"` | Yes (Free library; Marketplace items are paid) | **Lottie Simple License**: Commercial use & editing allowed; attribution **not required** (encouraged). Paid Marketplace assets use separate terms—avoid unless purchased. |
| **Interactive state animations** | [Rive Community](https://rive.app/community) | `"fitness tracker"`, `"checklist"`, `"toggle switch"`, `"minimal chart"` | Yes (Remixable Community files) | **Creative Commons CC BY 4.0** (per Rive Community Terms): Remixing, editing, and commercial use allowed; **visible creator attribution required**. Check each file page for extra author notes. |
| **Animated & static UI icons** | [Lordicon](https://lordicon.com) | `"workout"`, `"moon"`, `"checkmark"`, `"bar chart"`, `"target"` | Limited free (~20% non-PRO icons) | **Lordicon Free License**: Commercial use allowed; **mandatory visible attribution required** on free tier (`Animated icons by Lordicon.com` link in footer). PRO removes credit requirement. |
| **Clean line UI icons** | [Lucide](https://lucide.dev) | `"activity"`, `"moon"`, `"utensils"`, `"check-square"`, `"sparkles"` | 100% Free & open source | **ISC License** (MIT for inherited Feather icons): Commercial use & editing allowed; keep licence/copyright notice in source/repo if redistributing packages; **no visible UI badge required**. |
| **Clean line UI icons (alt)** | [Phosphor Icons](https://phosphoricons.com) | `"heartbeat"`, `"moon-stars"`, `"calendar-check"`, `"trend-up"` | 100% Free & open source | **MIT License**: Commercial use & modification allowed; keep MIT notice in source/asset docs; **no visible UI credit required**. |
| **Editorial flat illustrations** | [unDraw](https://undraw.co) | `"fitness"`, `"productivity"`, `"analytics"`, `"calendar"`, `"mindfulness"` | 100% Free | **unDraw Open Source License**: Personal & commercial use allowed, tintable to `#c9f56a` / `#111827`; **no attribution required**. Cannot bundle into packs or train AI models. |
| **Animated/layered illustrations** | [Storyset](https://storyset.com) | `"workout"`, `"healthy lifestyle"`, `"time management"`, `"progress overview"` | Free tier / Pro | **Freepik / Storyset License**: Commercial use allowed. **Free tier requires visible attribution link** to Storyset; Pro subscription removes credit requirement. |
| **Ambient lifestyle/product video** | [Pexels Video](https://www.pexels.com/videos/) | `"morning coffee desk"`, `"runner minimal"`, `"minimal notebook"` | 100% Free | **Pexels License**: Free for commercial use & editing; **no attribution required**. Do not sell unmodified video clips or imply endorsement by identifiable people. |
| **UI sound effects & video** | [Pixabay](https://pixabay.com/sound-effects/) | `"soft pop ui"`, `"subtle chime"`, `"minimal click"` | 100% Free | **Pixabay Content License**: Free for commercial use without mandatory attribution. *(Verify no third-party trademarks appear; keep downloaded Licence Certificate if using audio where automated Content ID runs.)* |
| **Typography** | [Google Fonts](https://fonts.google.com) | `"Inter"`, `"DM Mono"`, `"Plus Jakarta Sans"`, `"Geist"` | 100% Free (open source) | **SIL Open Font License (OFL v1.1)**: Free for websites, commercial software, and self-hosting (`@font-face`). Keep copyright text with bundled font files; no UI credit needed; cannot resell standalone font files. *(Confirm non-OFL edge cases on each font's About tab, though `Inter` and `DM Mono` are OFL.)* |

> **Important check note:** Every platform summary above was verified from platform documentation/terms pages, while **individual files on marketplace-hybrid sites** (LottieFiles, Storyset, Lordicon, Rive authors) can carry item-specific Pro or custom restrictions—always inspect the specific file card before copying it into the repo.

---

## 4. How to Create & Export Your Own Product Demo Assets

### Screen Recording Tools (Product Walkthroughs)
- **Windows:** [ShareX](https://getsharex.com/) (free, open-source; crop directly to browser window), **OBS Studio** (free, open-source; lossless/clean 60fps window capture), or **Screen Studio** (macOS paid; auto-zoom polish).
- Record at **`1920×1080` or `1280×800`** crisp resolution, hide bookmarks bar & extensions, type realistic one-line entries (`Slept 7.5 hours`, `Ran 2 km`, `How did my week go?`) at steady cadence, and keep total runtime **`8–15 seconds`**.

### Simple Editing & Trim Tools
- **Clipchamp / DaVinci Resolve (Free desktop)** or **FFmpeg (CLI)** to crop tight margins around `.chat-panel` + `.progress-card`, strip audio completely (`-an`), and speed up idle pauses to `1.15×–1.25×`.

### Web Export Formats & Target File Sizes
- **Primary video (`<video autoplay muted loop playsinline preload="none">`)**:
  - **WebM (VP9)** primary + **MP4 (H.264)** fallback (`1280px` wide max, 30fps, CRF `28–32`, **zero audio track**).
  - Target size: **`<= 400 KB – 900 KB`** per 10–15s loop.
  - Sample FFmpeg command:
    - MP4: `ffmpeg -i raw.mp4 -an -vf "scale=1280:-2,fps=30" -c:v libx264 -preset slow -crf 28 -movflags +faststart arc-demo.mp4`
    - WebM: `ffmpeg -i raw.mp4 -an -vf "scale=1280:-2,fps=30" -c:v libvpx-vp9 -b:v 0 -crf 33 arc-demo.webm`
- **Poster / Social Share Image (`og:image`)**:
  - Dimensions: **`1200×630` PNG or WebP** (`<= 150 KB` WebP / `<= 250 KB` PNG) showing the Arc logo mark, headline, and calm card preview.
- **Lottie / Rive**:
  - Export **`.lottie` (dotLottie)** or trimmed **`.json`**; keep under **`<= 40 KB`** per micro-animation.
- **Optional Audio**:
  - **`.ogg` + `.mp3`**, mono 44.1 kHz, normalized subtle gain (`-18 LUFS`), **`<= 25 KB`** per clip. Never autoplay.

---

## 5. Exact Project Paths, Hookups & Attribution Checklist

Save all self-hosted optional assets inside **`frontend/assets/`** (alongside [arc-logo.png](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/arc-logo.png) and [arc-favicon.png](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/arc-favicon.png) already in `frontend/`):

| Optional Asset | Exact Save Path | Where It Plugs In |
| :--- | :--- | :--- |
| **Social Share Preview** | `frontend/assets/og-preview.png` | Add `<meta property="og:image" content="./assets/og-preview.png" />` inside `<head>` of [index.html](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/index.html). |
| **Product Video Loop** | `frontend/assets/arc-demo.webm`<br>`frontend/assets/arc-demo.mp4`<br>`frontend/assets/arc-demo-poster.webp` | Replace `.demo-window-grid` or add an optional toggle panel inside `#landing-demo-section` in [index.html](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/index.html) using `<video muted loop playsinline preload="metadata" poster="./assets/arc-demo-poster.webp">`. Pause via `IntersectionObserver` in [landing.js](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/landing.js). |
| **Lottie Streak Burst / Icon** | `frontend/assets/streak-burst.json`<br>`frontend/vendor/lottie.min.js` *(copy locally; no hotlinking)* | Lazy-load on `#landing-week-visual` intersect inside `triggerWeekChartReveal()` in [landing.js](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/landing.js); fallback to existing CSS `.streak-halo` if `prefers-reduced-motion: reduce`. |
| **Spot Illustrations (Track / FAQ)** | `frontend/assets/illu-health.svg`<br>`frontend/assets/illu-work.svg` | Insert via `<img src="./assets/illu-health.svg" alt="" loading="lazy" width="120" height="90" />` inside `.track-card` in [index.html](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/index.html). |
| **Self-Hosted Fonts (optional offline)** | `frontend/assets/fonts/inter-var.woff2`<br>`frontend/assets/fonts/dm-mono.woff2` | Declare `@font-face` at top of [styles.css](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/styles.css) and remove external Google Fonts `<link>` in [index.html](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/index.html). |
| **Opt-in Click Sound** | `frontend/assets/chime.ogg`<br>`frontend/assets/chime.mp3` | Trigger `new Audio("./assets/chime.mp3").play()` only inside an explicit `"Sound on"` button handler in [landing.js](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/landing.js). |

### Local Static Server MIME Note ([server.js](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/server.js))
If you add `.webp`, `.webm`, `.mp4`, `.mp3`, `.ogg`, or `.woff2` files into `frontend/assets/`, extend `const types` at top of [server.js](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/server.js):
```js
".webp": "image/webp",
".webm": "video/webm",
".mp4": "video/mp4",
".mp3": "audio/mpeg",
".ogg": "audio/ogg",
".woff2": "font/woff2",
```

### Attribution Rules Checklist (If Using Attribution-Required Sources)
- **unDraw / Pexels / Pixabay / Lottie Simple License**: Attribution optional (no footer credit required).
- **Lucide / Phosphor / SIL OFL Fonts**: Keep library copyright/licence text inside source or `frontend/assets/LICENSES.txt`; no UI badge required.
- **Lordicon Free Tier**: Required footer credit inside `.landing-footer` in [index.html](file:///e:/PROJECTS/MAJOR/Agentic%20personal%20assistent/frontend/index.html): `Animated icons by Lordicon.com`.
- **Storyset Free Tier**: Required footer/page attribution link: `Illustrations by Storyset`.
- **Rive Community (`CC BY 4.0`)**: Required visible creator & asset credit in `frontend/assets/LICENSES.txt` and/or footer credits if displayed publicly.

