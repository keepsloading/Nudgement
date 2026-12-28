# Nudgement

<img src="nudgement-extension/icons/128.png" alt="Nudgement logo" width="40">

A Chrome extension that helps you notice when your news is mostly one-sided.

![Nudgement popup showing an article position and seven-day viewpoint comparisons](docs/nudgement-demo.png)

The demo uses made-up articles and a simulated analysis provider.

## Overview

Open the popup on a news article to check its position on a specific claim.

## How it works

In **Tracking settings**, enable **Track articles automatically** to include articles visible for at least five seconds. Automatic tracking is off by default. Nudgement stores articles and their positions in local extension storage. The seven-day view compares positions on matching claims and shows source concentration.

Position checks send the article excerpt and up to 12 recent claim labels through the local backend to the configured model provider. Article URLs and reading history are stored in the browser. Use **Clear reading history** to remove them.

You need three articles on the same claim before it can compare them. The model can match a new article to a recent claim, and the local comparisons use those claim labels. It won't always match correctly. The counts only describe the articles it recorded, so they don't prove that you are in an echo chamber.

## Features

Choose **Find another viewpoint** to check your history for a contrasting article on the same claim. If none is available, Nudgement searches GDELT and may send candidate article text to the configured model provider. Online search is optional and can be unavailable.

## Built with

A Chrome extension with a local backend and a configurable model provider.

## Setup

1. Open `chrome://extensions` and enable Developer mode.
2. Choose **Load unpacked** and select `nudgement-extension/`.
3. Add both API keys in `backend/.env` using [`backend/.env.example`](backend/.env.example). Gemini is tried first, then Groq if Gemini is unavailable.

```bash
cd backend
pip install -r requirements.txt
python app.py
```

`boundier-extension/` is the old build. Load `nudgement-extension/` for current development.

## Tests

```bash
npm test
npm run test:extension
npm run test:extension:live
python -m unittest discover -s backend/tests
```

The live extension test requires the local backend and provider keys in `backend/.env`.

Regenerate the demo with `node scripts/capture-demo.js`.

## Notes

**License:** [Apache 2.0](LICENSE). Copyright 2026 Sujay Sudhir (keepsloading).
