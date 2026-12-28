<img src="nudgement-extension/icons/128.png" alt="Nudgement logo" width="40">

# Nudgement

Nudgement helps readers notice when their inspected news coverage is one-sided.

## How it works

Open the popup on a news article to check its position on a specific claim. The excerpt goes through the local backend to the configured model provider. Nudgement stores inspected articles and their positions in local extension storage. The seven-day view compares positions on matching claims and shows source concentration. It only includes articles opened through the popup.

Comparisons require three articles on the same claim. Claim matching uses normalized text, so differently worded claims may remain separate. The counts describe inspected articles and do not establish that a reader is in an echo chamber.

Choose **Find another viewpoint** to search for contrasting coverage. This sends the search query to GDELT and may send candidate article text to the configured model provider. Search is optional and can be unavailable.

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
