# Nudgement

Nudgement is an international browser extension for echo-chamber detection in news reading. Open the popup on a news article to inspect the article's position on its issue and look for related coverage taking another position. The popup also keeps a local count of articles and sources you chose to inspect over the past seven days.

The extension does not collect pages in the background. When you open it on an article, it sends a bounded article excerpt to the local backend at `127.0.0.1`; that backend forwards the excerpt to the configured Gemini or Groq API and sends a search query to GDELT. Reading history is stored in `chrome.storage.local`. See [backend/README.md](backend/README.md) for the data flow and provider setup.

## Load the extension

1. Open `chrome://extensions`.
2. Turn on Developer mode.
3. Choose **Load unpacked** and select `nudgement-extension/`.

## Project layout

- `nudgement-extension/` — unpacked Chrome extension
- `tests/` — scorer, extractor, and browser harness tests
- `backend/` — local API for article viewpoint analysis

## Research

- [Perspective-mix plan](docs/perspective-mix-plan.md)
- [Local model findings](research/local-model-candidates.md)
- [Provisional international stance corpus](research/stance-evaluation-corpus.json)
- [Open-source inspiration](research/open-source-inspiration.md)
- [Echochamber.ai XPI review](research/echochamber-ai-xpi-notes.md)
- [Latest local capture audit](research/live-capture-audit.json)

Run the article stance probe with `npm run research:live-stance-eval -- --model minilm` or `--model horizon`. It uses a temporary Chromium profile and local inference, and reports capture status plus aggregate metrics without storing article text.

The extension popup uses a locally bundled Manrope font and keeps its reading history on the device.

## Run tests

```bash
npm test
npm run test:extension
python -m unittest discover -s backend/tests
```
