<img src="nudgement-extension/icons/128.png" alt="Nudgement logo" width="40">

# Nudgement

A Chrome extension that helps you spot one-sided news consumption.

![Nudgement popup showing an article position and seven-day viewpoint comparisons](docs/nudgement-demo.png)

Demo uses fictional articles and a simulated analysis provider.

## How it works

Open the popup on a news article to check its position on a specific claim. Enable **Tracking settings → Track articles automatically** to include articles visible for at least five seconds. Automatic tracking is off by default. Nudgement stores articles and their positions in local extension storage. The seven-day view compares positions on matching claims and shows source concentration.

Position checks send the article excerpt and up to 12 recent claim labels through the local backend to the configured model provider. Article URLs and reading history are stored in the browser. Use **Clear reading history** to remove them.

Comparisons require three articles on the same claim. The model can match a new article to a recent claim; local comparisons use the resulting claim labels. Matching can be imperfect. Counts describe recorded articles and do not establish that a reader is in an echo chamber.

Choose **Find another viewpoint** to check your history for a contrasting article on the same claim. If none is available, Nudgement searches GDELT and may send candidate article text to the configured model provider. Online search is optional and can be unavailable.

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

## Test

```bash
npm test
npm run test:extension
npm run test:extension:live
python -m unittest discover -s backend/tests
```

The live extension test requires the local backend and provider keys in `backend/.env`.

Regenerate the demo with `node scripts/capture-demo.js`.
