# Open-source inspiration for Nudgement

Reviewed 19 December 2026. These repositories offer patterns and research material; none is evidence that Nudgement can already detect a reader's echo chamber. License and activity notes are based on the repositories' GitHub metadata and READMEs at review time. A repository's software license does not necessarily cover article text or datasets it references.

## Article capture and local-first storage

### [mozilla/readability](https://github.com/mozilla/readability)

- **License/status:** Apache-2.0; not archived; latest push shown by GitHub API: 4 August 2026.
- **Useful idea:** Extract the readable article, with title, byline, site name, language, and publication time, from the live page DOM. Its `isProbablyReaderable` helper is explicitly a quick heuristic with false positives and negatives; validate extracted content before keeping it.
- **Adapt:** Continue using the bundled Readability library and preserve the current extraction-quality and access-challenge checks. Keep article excerpts bounded and retain extraction method/quality with each record.
- **Caution:** Readability extracts content; it does not establish that a page is a news article or that its text states a position. Its README recommends sanitizing output before rendering HTML. Already present in Nudgement, so no integration is needed.

### [jonocodes/savr](https://github.com/jonocodes/savr)

- **License/status:** GPL-3.0; public repository, not archived; active, with 380 commits shown on its `dev` branch when reviewed.
- **Useful idea:** Offline-first reading, explicit local data ownership, readable saved articles, and on-device diagnostics for failed captures. Its extension can capture an already-open page, which avoids needing a remote page-fetch service for that capture.
- **Adapt:** Make capture failures inspectable locally; let users remove or correct saved article metadata; persist only the small records Nudgement needs.
- **Caution:** Savr is a full read-it-later PWA with optional syncing and uses GPL-3.0. It is not a Chrome-extension storage module to copy wholesale, and saving full page content may be excessive for Nudgement.

## Issue and story grouping

### [MatejGadjo/jadro](https://github.com/MatejGadjo/jadro)

- **License/status:** MIT; not archived; latest push shown by GitHub API: 17 December 2026. README describes a self-hosted Macedonian news aggregator.
- **Useful idea:** Group articles about the same story using multilingual sentence embeddings and cosine similarity, then show grouped coverage and source count. Its RSS ingestion and grouping are separate concerns.
- **Adapt:** Study its incremental cluster assignment and threshold handling as a baseline for grouping Nudgement's captured articles. Compare its headline-only clusters against our title plus bounded excerpt, and retain candidate/reason data so a user can fix a bad match.
- **Caution:** It relies on a server stack (Go, PostgreSQL/pgvector, Redis) and an approximately 480 MB downloaded model/runtime setup in its README. It solves publisher-ingested same-event clustering, not reader-specific issue positions; its source coverage is Macedonian-focused. Do not transplant the deployment stack into the browser extension.

### [moguiyu/NewsPrism](https://github.com/moguiyu/NewsPrism)

- **License/status:** MIT; not archived; latest push shown by GitHub API: 21 November 2026; README reports release `v0.6.3`.
- **Useful idea:** Keep story grouping, cross-source article comparison, and a multi-day story timeline distinct. It also records editor thumbs-up/down and offers a local quality portal.
- **Adapt:** Borrow the separation between a story cluster and the articles inside it, and a compact feedback action for “wrong story” / “wrong position.” Store a correction against the specific article or cluster, locally, and make the corrected evidence visible.
- **Caution:** The project is a self-hosted publishing pipeline. Its README describes LLM-driven clustering/summarization, configurable OpenAI-compatible providers, source-tier rules, and editorial scoring. The 👍/👎 feedback changes editorial ranking weights; it is not a validated per-article stance correction method. Do not copy its media labels or conclusions as ground truth.

## Article stance and evidence

### [mediatechnologycenter/CHeeSE](https://github.com/mediatechnologycenter/CHeeSE)

- **License/status:** Apache-2.0 on the code repository; not archived; last push shown by GitHub API: 10 November 2021.
- **Useful idea:** Article stance is represented against a concrete debate question, not as a generic article score. Records include paragraphs and article-question stance labels: unrelated, discussing, in favor, against, and unclear. The repo includes FastText and BERT baselines.
- **Adapt:** Use its question/article-pair framing, paragraph-level evidence workflow, and `unclear`/`unrelated` outcomes when designing Nudgement's annotation format and evaluation tooling.
- **Caution:** CHeeSE covers German articles from three Swiss publishers and is not multilingual international validation. Its README says dataset files must be downloaded separately; verify dataset/article terms independently of the Apache-2.0 code license. Its research baselines are not ready-made browser classifiers.

### [cambridge-wtwt/emnlp2020-stander-news](https://github.com/cambridge-wtwt/emnlp2020-stander-news)

- **License/status:** No software license is shown in GitHub metadata or the repository file list; last push shown by GitHub API: 1 October 2020.
- **Useful idea:** A research reference for stance annotation that ties a position to a target and evidence. This is useful for shaping a human-review rubric and record schema.
- **Adapt:** Inspect the paper and repository schema for annotation/evidence fields; do not import data unless rights and access conditions are confirmed.
- **Caution:** Treat it as a research reference only: no visible code license, older repository, and its article data is tied to publisher/database access. It does not provide a broadly reusable international stance corpus.

### [kevschiltz/NewsNinja](https://github.com/kevschiltz/NewsNinja)

- **License/status:** Public GitHub repository, two commits visible, no license file or license badge visible in the repository page/README.
- **Useful idea:** Evidence-first comparison: its README requires each comparison finding to have an exact excerpt from a known source, labels background-only evidence, and has regression tests for citation/source validation.
- **Adapt:** Adopt the product rule that any position label must point to an excerpt and article URL. If the evidence is missing or vague, show “unclear” instead of a confident label.
- **Caution:** Do not copy code absent a declared license. Its architecture sends article text to a local API and onward to OpenAI, and uses NewsAPI for discovery, so it conflicts with Nudgement's local-only processing. The README does not establish that its position judgments are validated.

## Comparative extension design

### [IvanAmador/PerspectiveLens](https://github.com/IvanAmador/PerspectiveLens)

- **License/status:** MIT; not archived; last push shown by GitHub API: 31 October 2025; GitHub showed zero stars at review time.
- **Useful idea:** A staged extension flow with article detection, extraction quality checks, source links, and a comparison panel; README separates consensus, disputes, and perspective differences.
- **Adapt:** Study the staged state transitions and use a dedicated extension page/panel for comparisons that do not fit in a toolbar popup. Keep source articles available beside every comparison.
- **Caution:** Its README describes Google News RSS searching, automatic translation, Chrome's Gemini Nano, and optional cloud Gemini fallback. This isn't local-only by default, and the README's feature claims are not a reported evaluation. Do not take its “trust” or “bias” labels as established methodology.

## Practical takeaways

1. **Keep Nudgement's current capture core.** Readability, the live DOM, challenge-page rejection, local history, and quality metadata are reusable and already exist in this repo.
2. **Group stories separately from labeling positions.** Jadro and NewsPrism offer grouping/timeline implementation patterns; their clusters do not establish issue stance.
3. **Tie every position to a target question and evidence span.** CHeeSE is the closest reusable annotation pattern. A source label, sentiment score, or topic keyword is not a substitute.
4. **Make user corrections local and specific.** A user should be able to fix “wrong issue” or “wrong position” for one article and inspect the evidence. Existing feedback systems are inspiration, not training labels unless a deliberate and privacy-respecting annotation process is added.
5. **Do not copy without license review.** In particular, the STANDER and NewsNinja repositories have no visible reuse license; CHeeSE code licensing does not automatically license its separate article dataset.
