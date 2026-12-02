# Linewise UX plan: from "detailed tool" to "obvious answer"

Today Linewise measures well but asks a lot of the user. They have to know which tab to open, read several result cards, and paste terminal output. The goal of this plan is that **anyone gets the answer to their real question in one tap, and depth is always one more tap away, never in the way.**

## 1. What we learn from stabilitytest.io

stabilitytest.io sends one HTTP probe a second for 30, 60 or 120 s (3 s timeout, 6-sample jitter window). From that it reports:

- average / min / max ping, jitter
- failed-probe %, drops, and a **0–100 stability score with a grade**
- a timeline with spikes and failed probes marked against the median
- "session highlights": highest spike, largest jitter, **longest stable period**
- a written diagnosis that cites its evidence
- suitability for gaming, calls, streaming, remote work and cloud gaming

| Take | Why it matters for us |
|---|---|
| **Stability over time, not a 12 s snapshot.** | "It drops during my calls" is the #1 real complaint, and a speed test misses it. |
| **Failed probes as a packet-loss proxy.** | An HTTP probe that gets no answer within a timeout is measurable with zero infrastructure. Our roadmap waited on a TURN server for this, and we can ship a useful version now. |
| **One score out of 100** next to the grade. | Light users want one number. Gamers want to compare runs. |
| **"Longest stable period" and "highest spike".** | People understand these instantly, unlike p90 jitter. |
| **Diagnosis that cites its evidence.** | It builds trust, and it gives you a ready-made paragraph for an ISP complaint. |
| **Remote work and cloud gaming** as use cases. | We have gaming, calls, 4K, uploads and browsing. Add both. |

What we already do better, and should keep: no ads or trackers (they load ~110 requests, Google Ads and GTM), an 8 KB lite page, bufferbloat under load, upload, plan sizing, Wi-Fi and device diagnosis, history, and the ISP verdict.

## 2. Principles

1. **Answer first, evidence second, raw numbers third.** Every screen opens with one sentence in plain words.
2. **Ask what they are trying to do, not which tool they want.** Users arrive with a problem ("calls freeze") rather than a metric ("jitter").
3. **Zero terminal for normal people.** Commands are a power-user path, never the only path.
4. **Same app, different emphasis.** Gamers, people working from home, families and the curious see the same data ranked differently. We never fork the UI.
5. **Every number has a meaning attached.** "48 Mbps: a 2 GB movie in 6 min, 4K on 2 TVs at once."

## 3. The big changes

### 3.1 Start from the problem: a "What's wrong?" home

Replace the bare start screen with one large **Test my internet** button. Under it, five problem chips:

> Slow everything · Calls freeze · Games lag · Bad Wi-Fi in one room · Should I change plan/ISP?

Each chip runs a **guided check**: a short script of the right tests plus questions, ending in a diagnosis and fixes.

- *Calls freeze* → 2-min stability run + upload under load + a call-readiness verdict.
- *Games lag* → ping to game regions + bufferbloat + jitter.
- *Bad Wi-Fi in one room* → the room walk (3.6).
- *Plan/ISP* → advisor + history.

This replaces "pick a tab", which only works if you already know the answer.

### 3.2 One result card that answers the question

After any test, show:

- **Score out of 100 + grade + one sentence.** For example: "Great for everything except 4K on more than 2 screens."
- **Three chips at most:** the strongest point, the weakest point, and the one thing to do.
- **"Show the evidence"** expands into what we have today: grades by use, lag under load, graphs, raw numbers.
- **Share:** a native share sheet on phones (`navigator.share`) with an image card, plus "Copy as ISP complaint". The complaint pre-fills plan vs measured, dates and evening drops.

### 3.3 Stability mode (new, inspired by stabilitytest)

- **Durations:** 1 / 5 / 30 min, plus **Watch** (until stopped).
- **Probes:** one every 500 ms to Cloudflare, with a 2 s timeout. A probe with no answer is *failed*; 3 or more failures in a row is a *drop*.
- **Live view:** a timeline strip with the median line, spikes and failure ticks.
- **Highlights:** "longest stable period", "worst moment at 9:42 pm (+380 ms)".
- **Keep it running:** the screen wake lock (`navigator.wakeLock`) stops the phone sleeping. We warn that switching apps pauses the test, because browsers throttle background tabs.
- **Phase 2:** an opt-in notification when a drop happens during Watch.
- **History and ISP check:** this feeds both. Stability is the strongest evidence for "switch ISP" when speed looks fine.

### 3.4 Modes for each kind of user (one setting, asked once)

At first run, ask "What do you mostly use the internet for?" and offer: *Just browsing & streaming*, *Gaming*, *Working from home*, *A busy family home*, *Show me everything*. It can be changed anytime from the top bar.

| Mode | Leads with | Adds | Hides by default |
|---|---|---|---|
| Simple | score, sentence, one fix | "downloads a movie in…" translations | raw numbers, jitter, details |
| Gaming | ping, jitter, lag under load | ping to game regions (Mumbai, Singapore, Frankfurt…), "best server region", NAT/port tips | plan pricing |
| Work from home | call readiness, upload, stability | Zoom/Teams/Meet reachability, "will a 1-hour call stay stable?" via a 5-min stability run | 4K/streaming |
| Family | how many screens at once | plan advisor front and centre, device count vs router limit | region latency |
| Everything | all panels | percentiles, the server used, protocol, M-Lab | nothing |

### 3.5 Kill the terminal friction

- **Paste anywhere:** a global paste handler detects `netsh`/`arp`/`nmcli`/profiler output and routes it to the right parser. There's no need to find the right box first.
- **A "Paste from clipboard" button** (`navigator.clipboard.readText`) beside every command.
- **One-shot helper:** a downloadable `linewise-check.bat` / `.command` / `.sh` that runs *all* read-only commands and copies one combined blob. One paste gives Wi-Fi, devices and router together. The script is shown before download, so it's transparent.
- **Phones:** step-by-step "where to find it" cards with screenshots for Android (Settings → Wi-Fi → network → Advanced) and iPhone. The user types in 2 fields (signal and frequency) or picks from a list. Show what we *can* do automatically instead of a dead end.

### 3.6 Room walk: designed for one hand

A full-screen, big-type flow:

1. "Stand in the living room → Tap".
2. A 10 s test with a progress ring.
3. "Next room?"

Results show as a simple floor list from best to worst, with a coloured bar per room. Finish with "Your router should move toward the kitchen", or "A mesh node here would fix the bedroom".

### 3.7 Wi-Fi vs mobile data: a guided compare

"Test Wi-Fi now → we'll ask you to switch to mobile data → test again." Then a side-by-side card with a verdict: "Use mobile data for calls in the bedroom". The Network Information API detects the switch on Android, and the user confirms elsewhere.

### 3.8 Explain everything in place

- A small "?" after every metric opens a 2-line explainer with a tiny visual. For example, jitter shows as dots spreading out.
- Translate units: Mbps → time to download a movie or game, and how many 4K streams; ms → "you'd notice / you wouldn't".
- Empty states teach. The ISP tab says "Run 3 tests at different times (morning, evening, night) for a fair verdict", with optional reminders (notifications) in phase 2.

## 4. Mobile specifics

- The start button sits in the thumb zone, bottom-centre, sticky during a test. Stop is in the same place.
- Results arrive as a bottom sheet over the live gauge, which you can swipe down to see the graph.
- Haptics: a tick at each phase change and a double-tick on done. It's already on start, so extend it.
- An install prompt appears after the 2nd visit ("Add to home screen: opens offline, one tap to test"). Never on the first visit.
- Warn when the tab goes to the background mid-test (`visibilitychange`), and offer to restart.
- Data-saver estimates before starting: "This test uses about 25 MB".
- Large tap targets (44 px or more), no hover-only info, and the chart crosshair works with a drag.

## 5. Desktop specifics

- Keyboard: Space starts or stops, `1–5` switch sections, `?` lists the shortcuts.
- A two-column result: the answer on the left, the evidence on the right, with no scrolling on a 1080p screen.
- A history table you can sort and filter (Wi-Fi vs data, time of day), and compare two runs side by side.
- Drag a text file of command output onto the window to parse it.
- Detect the OS automatically and pre-select it in every command card. Already partial; make it universal.

## 6. Polish that compounds

- Motion: one shared follower for every live number (done for the speed readout). Results stagger in once, and repeat visits skip the stagger.
- The **score dial is not a speedometer**: use a thin arc or ring that fills once on done, which suits the instrument look.
- Sound: an optional, off-by-default soft click on done (a nice touch for gamers).
- Error states that teach: captive portal, offline, a VPN detected, or a test blocked by an ad-blocker. Each gets a specific fix.
- A **localisation-ready** copy file. Malayalam, Hindi and Tamil would set it apart for Indian users.

## 7. Suggested order

| # | Work | Effort | Impact |
|---|---|---|---|
| 1 | Score /100, one-sentence result card, "show the evidence" | S | Very high: every user benefits |
| 2 | Stability mode with failed probes and drops (packet-loss proxy) | M | Very high: the real "calls drop" answer |
| 3 | Problem chips + guided checks (start with *Calls freeze* and *Games lag*) | M | Very high for non-technical users |
| 4 | Modes per user type (first-run question) | S–M | High |
| 5 | Paste anywhere + clipboard button + one-shot helper script | S–M | High for the Wi-Fi/device features |
| 6 | Mobile: sticky thumb-zone button, bottom-sheet results, wake lock, background warning | S | High on phones |
| 7 | Share card + "Copy as ISP complaint" | M | Medium–high |
| 8 | Room walk redesign + guided Wi-Fi vs data compare | M | Medium |
| 9 | Inline "?" explainers + unit translations | S | Medium, broad |
| 10 | Desktop shortcuts, history compare, drag-drop | S | Medium for power users |

Items 1, 2, 3 and 6 together are the biggest jump. Item 2 also removes the main reason for the TURN dependency in the roadmap.
