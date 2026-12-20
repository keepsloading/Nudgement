# Nudgement

Nudgement helps readers notice when their news diet is becoming one-sided by finding related coverage from another viewpoint.

## Install

1. Open `chrome://extensions` and enable Developer mode.
2. Choose **Load unpacked** and select `nudgement-extension/`.

## Run

Create `backend/.env` from [`backend/.env.example`](backend/.env.example) and add both API keys. The backend tries Gemini first, then Groq if Gemini is unavailable.

```bash
cd backend
pip install -r requirements.txt
python app.py
```

When you open Nudgement on an article, its excerpt is sent to the local backend and then to the selected model provider. Reading history stays in local extension storage.

## Test

```bash
npm test
npm run test:extension
python -m unittest discover -s backend/tests
```
