# Nudgement: echo-chamber detection

## Product question

Nudgement is an international browser extension for echo-chamber detection in news. Its user flow follows [Echochamber.ai](https://echochamber.ai/): open the extension while reading an article, see how that article frames the issue, then get links to related coverage from another viewpoint. The extension must not summarize the article or infer what the reader believes.

## What counts as evidence

- Analyze the article currently open and tie its position to a concrete issue or claim.
- Match other articles about the same event before comparing their positions.
- Include local and international coverage, multiple languages, and more than one publisher.
- Keep mixed, unclear, and insufficient-text articles out of confident position claims.
- Show direct article links and publisher names for every alternative.
- Do not use a publisher's broad political label as the article's position.
- Do not show a one-sidedness result until the classifier and matching system have been evaluated on international news across issues, regions, genres, and languages.

## Analysis pipeline

1. The reader opens the extension on a news article.
2. Extract the article and identify its issue and position without producing an article summary.
3. Find matching coverage and select articles that take a different position.
4. Show the current article framing and a short list of linked alternatives, with no unsupported score or echo-chamber verdict.

## Research findings

The literature does not use one settled definition of an echo chamber. Results depend on whether a study measures source networks, outlet labels, or the actual articles people read. Outlet-level labels can misrepresent individual stories, and broad left/right labels do not cover issue-specific or multi-axis viewpoints.

Stance is target-dependent: a text's position must be evaluated toward a particular issue or claim. Sentiment and topic keywords are not stance. The current local NLI candidates have not been validated for Nudgement's international news use case. The analysis service and article-data boundary remain product decisions; Echochamber.ai's XPI sends the current article to a hosted API, while Nudgement currently keeps its captured history in browser storage.

References:

- Reuters Institute, [Echo chambers, filter bubbles, and polarisation: a literature review](https://reutersinstitute.politics.ox.ac.uk/echo-chambers-filter-bubbles-and-polarisation-literature-review)
- Cambridge, [Sentiment is Not Stance](https://www.cambridge.org/core/journals/political-analysis/article/sentiment-is-not-stance-targetaware-opinion-classification-for-political-text-analysis/743A9DD62DF2F3F448E199BDD1C37C8D)
- Cambridge, [Stance detection: a practical guide](https://www.cambridge.org/core/journals/political-science-research-and-methods/article/stance-detection-a-practical-guide-to-classifying-political-beliefs-in-text/E227E746BD7D9751526DA0EC2C378787)
- ACL Anthology, [Towards Detecting Political Bias in Hindi News Articles](https://aclanthology.org/2022.acl-srw.17/)
- INDI-PROP, [dataset and annotation project](https://github.com/flamenlp/INDI-Prop)
- ACL Anthology, [Stance Detection in German News Articles](https://aclanthology.org/2021.fever-1.8/)
- ACL Anthology, [K-News-Stance](https://aclanthology.org/2025.emnlp-main.778/)
- Cambridge, [STANDER news stance and evidence dataset](https://github.com/cambridge-wtwt/emnlp2020-stander-news)
- Hugging Face, [Transformers.js](https://huggingface.co/docs/transformers.js/index)
- Chrome, [Extension security and remote hosted code](https://developer.chrome.com/docs/extensions/develop/migrate/improve-security)

## Existing code audit

Keep `extractor.js`, Mozilla Readability, and the extraction flow in `content.js`; they produce the article text and metadata needed for evidence. Keep local browser storage and the minimal popup shell.

Do not treat `scorer.js` or `backend/app.py` as perspective measures. They score rhetorical wording and broad keyword categories, and the confidence range is heuristic. The Python backend and TypeScript route mirror that scorer; neither implements perspective detection or article search. Existing extraction and history can supply article input. The capture record keeps up to 700 words (capped at 9,000 characters), publisher name, author, publication time, normalized page-language tag, and extraction method alongside the URL and visit data. History writes are serialized, and revisited URLs move to the newest position before the 500-entry cap is applied. This remains an excerpt rather than a complete article; missing or low-quality extraction must stay visible and must not be treated as an article position.

## Build sequence

1. **Started:** persist compact article evidence locally and deduplicate repeat DOM extraction for the same article.
2. **Seeded:** create an exploratory India-focused English article set with 16 provisional issue-level annotations in `research/perspective-seed.json`. It covers farm-law repeal, coal transition, nuclear expansion, and health-care financing. It is not ready for benchmarking: entries need independent human review; some primary text is still unverified, and source coverage is uneven.
3. **Rubric written:** `docs/stance-annotation-rubric.md` defines target questions, labels, evidence, and sample quality checks. The first seed is India-heavy because initial research centered on Indian policy; it is not representative. `research/international-seed-candidates.md` starts the international expansion, with candidates kept separate until independently reviewed.
4. **Model spike:** `research/local-model-candidates.md` compares multilingual MiniLM and DeBERTa. MiniLM ranked “mixed” for two opposite farm-law examples and for all five short international evidence spans; DeBERTa failed tokenizer initialization in the Node spike. Neither stance model is suitable for integration yet. The separate EN-DE issue-match embedding probe also needs real article evaluation and wider language coverage.
5. Expand and independently review a multilingual international corpus, then evaluate issue grouping and target-conditioned stance separately. A capture audit found the extension had saved a 92-word access-block notice as a Scotsman article, invalidating the apparent Rwanda match. The content script now skips clear access-challenge pages; extension tests cover title and body-marker challenges, a common “Just a moment” title, and a legitimate longer article discussing the same terms. The latest nine-URL probe captured six real articles across three issues: three Germany-nuclear pieces, two UK/Rwanda pieces, and one Australian nuclear-plan opinion. Three more pages returned access challenges. The two Rwanda captures ranked first and second; the Australia result is a singleton because its comparison article was blocked. All captured text was English or German, so wider language coverage remains unverified. The metadata-only run report is saved in `research/live-capture-audit.json`. These hand-selected results are not enough to validate matching. Le Monde also returned an anti-bot page and Washington Post navigation failed. The matcher is not ready for user-facing results. Expand verified captures across issues, publishers, languages, and genres; inspect failures and compare models. Keep explicit `unclear` and insufficient-text outcomes; measure errors by language, issue, publisher region, genre, and label.
6. Replace the passive source-count popup with the on-demand article flow: current-article framing and related coverage from another viewpoint. Keep any manual article annotations inside the evaluation tooling; do not ask users to create issue questions or label articles.

## Dataset fit

The search found adjacent resources, but none directly labels full news articles by stance toward a specific policy question across a reader's domestic and international news diet. The Hindi BJP-bias corpus labels general bias toward or against a party; INDI-PROP annotates ideological narratives around CAA/NRC and the farmers' protest. Neither can validate issue-level viewpoint balance. General MNLI/XNLI performance is also not a substitute. Our benchmark therefore needs its own target questions, extracted evidence, independent article annotations, and coverage across publishers, regions, issues, genres, and languages.
