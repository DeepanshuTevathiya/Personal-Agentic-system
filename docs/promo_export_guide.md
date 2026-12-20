# Arc Promo Export and Posting Guide

This guide explains how to open, record, convert, score with music, organize, and post the standalone Arc promo film across social platforms.

## 1. URL Options and Recording Methods

The promo page lives at `frontend/promo.html` and reads three URL query options:

1. `length`: `45` (full 45 second story, default) or `15` (tight 15 second cut).
2. `format`: `landscape` (`1920x1080`, default), `vertical` (`1080x1920`), or `square` (`1080x1080`).
3. `record`: `1` hides all controls, locks the canvas to exact pixels, plays once from zero, holds the final frame for 1 second, and sets `data-promo-done="true"` on the root element.

Example URLs when serving `frontend/` locally on port `4173`:

* `http://127.0.0.1:4173/promo.html?length=45&format=landscape&record=1`
* `http://127.0.0.1:4173/promo.html?length=45&format=vertical&record=1`
* `http://127.0.0.1:4173/promo.html?length=45&format=square&record=1`
* `http://127.0.0.1:4173/promo.html?length=15&format=vertical&record=1`

### Method A: Simple Screen Recorder at Exact Window Size

Use **OBS Studio** (free and open source on Windows, macOS, and Linux) when you want a fast interactive recording without terminal tools.

1. Open Chrome with a clean window and load one of the `record=1` URLs above. Wait on pause or reload right after clicking Record, or open preview mode first to confirm framing.
2. In OBS Studio, click Settings, open Video, and match Base Resolution and Output Resolution to the chosen format (`1920x1080`, `1080x1920`, or `1080x1080`) at `60` FPS. Exact matching prevents fuzzy scaling on UI fonts.
3. Add a Window Capture source pointed at Chrome, crop or fit the browser content cleanly to the canvas, start recording, reload the `record=1` URL (`Ctrl+R`), wait 1 second after the end card settles, and stop recording.
4. Set Recording Format to `mp4` with the hardware or `x264` encoder at high quality (`CRF 16` to `18`).

### Method B: Automated Playwright Capture + FFmpeg Export

Automated capture guarantees pixel perfect sizing (`1920x1080`, `1080x1920`, or `1080x1080`), zero desktop notifications, and repeatable framing every time. *(I can also save this script directly into a helper file such as `scripts/record_promo.mjs` if you ask me to.)*

1. **Install Playwright once and record raw WebM video** (keep the local frontend server `node frontend/server.js` running on port `4173`):

```bash
npm install playwright
```

Run a quick Node script to capture exact pixel frames until completion:

```js
import { chromium } from "playwright";

const width = 1080;
const height = 1920;
const url = "http://127.0.0.1:4173/promo.html?length=45&format=vertical&record=1";

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: 1,
  recordVideo: { dir: "./exports/raw", size: { width, height } },
});
const page = await context.newPage();
await page.goto(url, { waitUntil: "networkidle" });
await page.waitForFunction(() => document.documentElement.dataset.promoDone === "true", {
  timeout: 70000,
});
await page.waitForTimeout(350);
const videoPath = await page.video().path();
await context.close();
await browser.close();
console.log("Saved raw recording:", videoPath);
```

**Why each Playwright setting matters:**
* `viewport` and `recordVideo.size`: Both match the format pixels (`1920x1080`, `1080x1920`, or `1080x1080`) so Playwright never scales or crops text.
* `deviceScaleFactor: 1`: Keeps captured video bitrates sharp cleanly at 1:1 stage resolution.
* `waitForFunction(dataset.promoDone)`: Waits automatically until the script finishes the full timeline plus the 1 second final hold frame.

2. **Convert the raw recording to crisp H.264 MP4 with FFmpeg:**

```bash
ffmpeg -y -i ./exports/raw/RAW_FILE.webm -c:v libx264 -pix_fmt yuv420p -preset slow -crf 18 -r 60 -movflags +faststart ./exports/promo/vertical/arc_promo_45s_vertical.mp4
```

**Why each FFmpeg flag matters:**
* `-c:v libx264`: Uses H.264 video compression, supported across LinkedIn, X, Instagram, YouTube, iOS, and Android.
* `-pix_fmt yuv420p`: Required color format so Safari, iPhone, Instagram, and LinkedIn web players decode cleanly instead of showing a black screen.
* `-preset slow -crf 18`: Prioritizes razor sharp UI text edges over encoding speed with near lossless quality.
* `-r 60`: Locks output smoothly at 60 frames per second.
* `-movflags +faststart`: Moves file metadata to the front so social feeds begin playback instantly before full download.

3. **Create a crisp 2 pass GIF for READMEs or X previews:**

```bash
ffmpeg -y -i ./exports/promo/square/arc_promo_45s_square.mp4 -vf "fps=20,scale=720:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3" ./exports/promo/square/arc_promo_45s_square.gif
```

**Why two pass palette flags matter:** Standard 1 pass GIF conversion uses a fixed 256 color table that turns lime highlights muddy. Generating a custom palette (`palettegen`) tuned to frame differences (`stats_mode=diff`) and scaling with `lanczos` preserves sharp dark text and clean Arc lime greens.

## 2. Best Format per Platform and Typical Limits

Always double check current limits on each platform's help page before publishing, because limits change frequently.

| Platform | Best Promo Format | Recommended Cut | Verified Typical Limits |
| :--- | :--- | :--- | :--- |
| **LinkedIn** | `landscape` (`1920x1080`) or `square` (`1080x1080`) | `45` seconds | Standard posts support up to 15 minutes and 5 GB (`MP4`, `MOV`, `WEBM`). Clips under 60 seconds perform best in feeds. |
| **X (Twitter)** | `landscape` (`1920x1080`) or `square` (`1080x1080`) | `45` or `15` seconds | Free accounts allow up to 2 minutes 20 seconds (`140s`) and `512 MB` (`MP4`/`MOV`). Premium tiers allow longer uploads. |
| **Instagram Reels** | `vertical` (`1080x1920`) | `45` or `15` seconds | Supports uploads up to 20 minutes and ~4 GB (`MP4`/`MOV`), though Reels over 3 minutes receive lower non follower reach. Keep it tight under 60s. |
| **YouTube Shorts** | `vertical` (`1080x1920`) | `45` or `15` seconds | Vertical or square videos up to 3 minutes qualify as Shorts (`256 GB` upload cap). |
| **YouTube Main Feed** | `landscape` (`1920x1080`) | `45` seconds | Standard `MP4` uploads up to 256 GB or 12 hours. Ideal when embedding on a landing page or portfolio. |

## 3. Adding Royalty Free Music Safely

The HTML promo page has zero built in audio so browser autoplay policies never block recording. Add subtle ambient electronic or lo fi music afterwards inside **CapCut Desktop**, **Clipchamp**, or **DaVinci Resolve**, set background track gain 20 dB lower, and add smooth fade in (`0.5s`) and fade out (`1s`) envelopes.

Verified sources to find music and confirm licensing:

1. **Mixkit Music** (`mixkit.co/free-stock-music/`):
   * **Cost and Commercial Use:** Free for online social marketing and YouTube uploads.
   * **Attribution:** Not required.
   * **How to check:** Confirm the track sits under Mixkit Free License (note Mixkit free music prohibits CD, DVD, video game, and TV/radio broadcast use).
2. **Pixabay Audio** (`pixabay.com/music/`):
   * **Cost and Commercial Use:** Free under the Pixabay Content License for commercial social promos.
   * **Attribution:** Not required.
   * **How to check:** Avoid featured sponsored third party preview rows at the top of search results, and download the track's Licence Certificate PDF to clear automated Content ID matches if any trigger.
3. **YouTube Audio Library** (inside YouTube Studio):
   * **Cost and Commercial Use:** Free inside YouTube uploads.
   * **Attribution:** Tracks marked with the Standard YouTube badge need zero attribution. Tracks marked `CC BY` **require copying the exact attribution line** into your video description.
   * **Note for off YouTube platforms:** Verify individual `CC BY` or Studio terms before reusing YouTube Studio library tracks natively on LinkedIn or Instagram ads.
4. **Incompetech / Kevin MacLeod** (`incompetech.com`):
   * **Cost and Commercial Use:** Free under Creative Commons `CC BY 4.0`.
   * **Attribution:** Mandatory exact credit text (`"Track Name" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0`).
5. **Bensound** (`bensound.com`):
   * **Cost and Commercial Use:** Free tier covers free access online videos only and **prohibits commercial marketing use unless you hold a paid licence**.
   * **Attribution:** Requires pasting the exact auto generated download licence code into the description if using the free tier.

## 4. Recommended Output Folder Structure

Keep large video exports outside `frontend/` so static web deploys stay lightweight and fast:

```text
exports/
  raw/
    raw_landscape.webm
  audio/
    selected_track.mp3
    track_license_certificate.pdf
  promo/
    landscape/
      arc_promo_45s_landscape.mp4
      arc_promo_15s_landscape.mp4
    vertical/
      arc_promo_45s_vertical.mp4
      arc_promo_15s_vertical.mp4
    square/
      arc_promo_45s_square.mp4
      arc_promo_45s_square.gif
```

## 5. Ready to Post Social Captions (No Dashes or Hyphens)

Remember to replace `YOUR_URL_HERE` with your live deployed web link before posting.

### LinkedIn Post

Stop juggling four separate apps just to understand how your week went.

Arc acts as your personal chief of staff across health and daily productivity. Type one plain sentence about your sleep, workouts, meals, or priority tasks, and Arc structures your log automatically. At the end of the week, ask how your sleep connects to your focus and see every metric together in one clean view.

Try Arc at YOUR_URL_HERE

#Productivity #PersonalGrowth #HealthTech #BuildInPublic #AIAssistant #TimeManagement

### X (Twitter) Post

Most trackers turn logging your day into another chore.

With Arc, you write one line:
Slept 7.5 hours.
Ran 2 km this morning.
Finish report due today.

Arc logs everything and connects your health and tasks in a single weekly overview.

Try it at YOUR_URL_HERE

#BuildInPublic #Productivity #AI #IndieHacker #HabitTracking

### Instagram Reels Caption

Your whole week organized from one line a day.

Log sleep, workouts, meals, and tasks naturally without filling endless forms. Watch your weekly counters update and ask Arc how your week actually went.

Start logging your week at YOUR_URL_HERE

#ProductivityApp #Routine #HabitTracker #HealthAndProductivity #WellnessTech #Focus
