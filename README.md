# Nudgement

A Chrome extension that shows how your online content slowly nudges your attention and worldview.

![Nudgement icon](https://raw.githubusercontent.com/keepsloading/Nudgement/main/nudgement-extension/icons/128.png)

**Links:** [Install it](#run-locally)

## Overview

Nudgement tracks what kinds of content you read across 8 topic dimensions and builds a personal exposure profile from your browsing.

Every page you visit is shaped by someone's intent to provoke, sell, alarm or entertain. Over time, a steady diet of one kind of content shifts what feels normal, urgent or true. Nudgement makes that drift visible so you can see the shape of what you read.

## How it works

1. **Extraction:** `extractor.js` pulls the main readable text from a page using four fallback strategies: targeted DOM selectors, Mozilla Readability, adaptive ranked candidates, and a clean body fallback. The surface type (article, video, social or page) is detected automatically.
2. **Scoring:** `scorer.js` runs 14 tactic signal patterns (clickbait, fear appeal, outrage, false urgency and so on) against the text, then maps those signals to 8 topic dimensions using keyword detection. A page with fear-appeal signals and health keywords scores high on Health. The same signals on a finance article score high on Finance.
3. **History:** Every result is added to a local store in `chrome.storage.local`. The popup reads the past 7 days to build your weekly profile. The store is capped at 500 entries, and the oldest are removed first.
4. **Badge:** The extension badge shows the Nudgemeter score (0-100) for the current page, colored green, amber or red.

The 8 Nudgemeter dimensions:

| Dimension | What it reflects |
|---|---|
| **Outrage** | Content relying on anger, moral indignation or scandal framing |
| **Politics** | Politically coded content regardless of leaning |
| **Health** | Health anxiety, wellness claims, medical fear content |
| **Finance** | Market fear, economic anxiety, money urgency |
| **Consumerism** | Shopping pressure, FOMO, product promotion |
| **AI & Tech** | Tech hype cycles, AI doomism, startup culture |
| **Productivity** | Self-optimisation pressure, hustle culture, life hacking |
| **Entertainment** | Celebrity gossip, viral content, pop culture |

## Features

- **Nudgemeter:** Scores the current page across the 8 dimensions and shows which ones dominate.
- **7-Day Diet:** Tracks your content history locally and shows how your exposure was spread over the past week.
- **Nudge Signals:** Highlights the phrases that triggered the analysis, with plain-language explanations.
- **Local and private:** All analysis happens on your device using pattern matching. Nothing leaves your browser.

## Built with

A Chrome extension (Manifest V3) written in JavaScript, with Mozilla Readability for text extraction and an optional Flask backend.

## Run locally

1. Clone or download this repository.
2. Open `chrome://extensions/` in Chrome.
3. Turn on Developer Mode (top-right corner).
4. Click **Load unpacked** and select the `nudgement-extension/` folder.
5. Visit any webpage and click the extension icon.

**Tests:** Run `npm test`. The tests cover `nudgemeter_score` ranges and `nudge_profile` dimension outputs across 15 content scenarios, including neutral articles, political outrage, health fear appeals, finance urgency, AI hype and entertainment clickbait.

**Optional backend:** A small Flask backend in `backend/` mirrors the JS scoring and supports opt-in history storage. The extension runs fully offline without it.

```bash
cd backend
pip install -r requirements.txt
python app.py
```

`torch` and `transformers` were removed from the backend requirements. They were listed as future dependencies in the original hackathon build but never used, and the current scorer is regex-based. Future ML improvements should use WASM-based models (ONNX Runtime Web, TensorFlow.js) that run inside the extension itself, so it stays local-first with no heavy installs.

**Project structure:**

```
nudgement-extension/     <- load this as an unpacked extension
  manifest.json
  Readability.js         <- Mozilla Readability (bundled)
  extractor.js           <- text extraction pipeline
  scorer.js              <- tactic signals + dimension scoring
  content.js             <- injected into every page
  background.js          <- service worker, cache, history
  popup.html / css / js  <- extension popup UI

backend/                 <- optional Flask backend
  app.py
  requirements.txt

tests/
  eval_cases.json        <- 15 scored content scenarios
  scoring.test.js        <- scorer unit tests
  extractor.test.js      <- extractor unit tests
```

## Contributing

Issues and PRs are welcome. The easiest place to start is `scorer.js`: you can improve the 14 tactic signal patterns and the keyword lists for each dimension without touching anything else. Keep `backend/app.py` in sync with `scorer.js` when you change signal weights or add patterns.

## Notes

**About the name:** This project was originally built as **Boundier** at an IIT Bombay hackathon. That name moved to a separate project (an autonomous Discord bot), and this one was briefly renamed **Cognitive Firewall** as a placeholder. It is now **Nudgement**, which fits what it does better.
