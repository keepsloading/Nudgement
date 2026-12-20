# Nudgement backend

The old `/analyze` endpoint remains for compatibility with the rhetorical scorer. The article perspective endpoint is separate and does not use that scorer.

## Perspective endpoint

`POST /api/perspectives` analyzes the article currently open in the extension, then searches for related coverage with a different article-relative viewpoint. It does not generate an article summary or an echo-chamber score.

The extension sends the current article excerpt to this backend. The backend forwards it to the configured OpenAI-compatible model provider. It sends only the model-generated search query to GDELT DOC 2.0. GDELT returns candidate headlines, publishers, and article URLs. The backend fetches up to three candidate pages at a time, extracts readable text, and asks the model to classify that article body. An alternative is returned only when the model gives an opposing label and quotes an exact phrase from the fetched article text. Private and local IP destinations are rejected; candidate fetches are pinned to the checked public IP, redirects are rejected, response sizes and timeouts are capped, and common access-check pages are discarded. Article text and results are not persisted by this backend.

This transfers the article excerpt to the configured model provider and the generated query to GDELT. Use this mode only if that data flow is acceptable.

Run locally:

```bash
pip install -r requirements.txt
python app.py
```

Put keys in `backend/.env` (copy [`backend/.env.example`](.env.example) if needed):

```dotenv
NUDGEMENT_LLM_PROVIDER=gemini
GEMINI_API_KEY=your-gemini-key
GROQ_API_KEY=your-groq-key
```

Both keys are needed for automatic fallback. Nudgement tries Gemini first, retries once after a brief transient network/server failure, then tries Groq if Gemini is rate-limited or still unavailable. A long `Retry-After` from Gemini skips the wait and falls through to Groq. `NUDGEMENT_LLM_PROVIDER=groq` reverses the order. Gemini defaults to `gemini-3.5-flash-lite`; Groq defaults to `openai/gpt-oss-20b`. `GEMINI_MODEL` and `GROQ_MODEL` override those model IDs. The extension connects to `http://127.0.0.1:5000/api/perspectives`. The `openai_compatible` provider option remains available for a local endpoint and uses `NUDGEMENT_LLM_API_KEY`, `NUDGEMENT_LLM_BASE_URL`, and `NUDGEMENT_LLM_MODEL`.

Without either Gemini or Groq key, the endpoint returns HTTP 503 with `{"status":"unavailable","reason":"provider_not_configured"}`. If both providers fail, it returns unavailable; no local heuristic result is substituted. Keys stay in the backend environment and are never sent to the extension.

Request:

```json
{"url":"https://publisher.example/article","title":"Article headline","language":"en","article_text":"Extracted article text"}
```

Response:

```json
{"status":"ready","issue":"whether the measure should pass","current":{"position":"supports","evidence":"exact words from the article"},"alternatives":[{"title":"Retrieved headline","url":"https://other.example/story","publisher":"other.example","position":"opposes","evidence":"exact words from the article body"}]}
```

Positions are issue-relative: `supports`, `opposes`, `mixed`, or `unclear`. An empty `alternatives` array means no confidently opposing article was found in the search results. The classifier and search have not been validated across languages, regions, issues, and genres. Treat the current result as an engineering preview, not a validated echo-chamber verdict. Candidate URL checks are robust against ordinary DNS rebinding because the checked public IP is also the address used for the fetch; unusual proxy/network routing is outside this local backend's controls.

## Checks

```bash
python -m unittest discover -s tests
```
