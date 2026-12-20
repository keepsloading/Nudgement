<img src="nudgement-extension/icons/nudgement-mark.svg" alt="Nudgement logo" width="40">

# Nudgement

Nudgement helps readers notice when their news diet is becoming one-sided by finding related coverage from another viewpoint.

## How it works

Open the popup on a news article. Nudgement checks the article's position on its issue and looks for coverage taking another position. Its excerpt goes through the local backend to the configured model provider; reading history stays in local extension storage.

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
