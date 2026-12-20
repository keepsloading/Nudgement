# Local stance model candidates

These are inference candidates, not validated Nudgement classifiers. They perform general natural-language inference (NLI); the extension would still need to frame each article against a specific issue question and evaluate the predictions against reviewed Indian news.

| Model | Strength | Constraint | Decision |
|---|---|---|---|
| `onnx-community/multilingual-MiniLMv2-L6-mnli-xnli-ONNX` | Transformers.js zero-shot support; model card lists MIT and Hindi; compact distilled model | Model card reports XNLI accuracy 78.9% English and 69.1% Hindi. That benchmark is not article stance or Indian news. | First speed / multilingual baseline to benchmark. |
| `onnx-community/DeBERTa-v3-base-mnli-ONNX` | Direct Transformers.js zero-shot pipeline; stronger English model candidate | Larger, English focused; the ONNX model card does not make a usable license statement clear. | Quality baseline only after license/size review. |
| `onnx-community/distilbert-base-uncased-mnli-ONNX` | A quantized ONNX artifact is reported around 67 MB | Model license is unclear; English only. | Do not ship until licensing is resolved. |

The multilingual model card says the model is trained on MNLI and XNLI; its XNLI numbers describe general entailment, not stance accuracy. The DeBERTa model card reports MNLI matched-set accuracy, also not a Nudgement metric. Do not expose those benchmark numbers as confidence in the extension.

## First experiment

1. Use the multilingual MiniLM model as the low-footprint baseline and DeBERTa as an English quality comparison once licensing is confirmed.
2. For each example, pass a short article excerpt as the premise and a specific issue question with each candidate stance as separate hypotheses. Keep an `unclear` abstention rule separate from model output.
3. Compare exact predictions to the reviewed labels, broken down by issue, genre, and label. Inspect false certainty on reporting and mixed examples.
4. Continue gathering annotated examples before using any result in the popup. The current seed is intentionally too small for a quality claim.

## Spike results

The first exploratory inference script is `research/run-local-nli.mjs` (`npm run research:stance -- <input.json>`). It runs locally and downloads only model weights; inputs are not sent to a service. The MiniLM q8 ONNX artifact was about 107 MB after download.

On two short farm-law excerpts with manually written opposing positions, MiniLM ranked `mixed` first for both when given four labels. Removing `mixed` made it rank the supporting example correctly, but it still labeled the opposing example as support. This is only a prompt/model smoke check, not a valid benchmark, but it rejects this unmodified zero-shot setup for user-facing results. The DeBERTa q8 artifact downloaded at about 244 MB, but Transformers.js failed to initialize its tokenizer (`this.tokenizer is not a function`) on the first inference attempt.

Neither candidate is ready for the extension. Next work should compare target-conditioned prompts and issue-specific supervised models against independently labeled article text, then resolve the DeBERTa tokenizer issue before repeating the comparison.

## Issue grouping: first local embedding probe

`research/run-issue-match.mjs` tests the grouping stage separately from stance. It uses [Mozilla's English-German embeddings](https://huggingface.co/Mozilla/moz-embeddings-de-en) through Transformers.js. The model card lists a 31.6 MB q8 ONNX model and MIT license, but also flags a training-lineage concern inherited from its multilingual-E5 base; resolve that before bundling it in a product. It supports only English and German, so it cannot meet Nudgement's full international scope.

On two hand-written query/article-description probes, the three Germany-nuclear candidates ranked 1–3; the actual German-language paraphrase ranked third, with the Australian-nuclear distractor fifth. For the Rwanda question, the two matching UK-policy descriptions ranked first and second. This is a tiny, synthetic sanity check—not article-level accuracy, a validated threshold, or evidence that this model can group real browsing history. The next comparison needs genuine captured article excerpts and independently reviewed issue matches.

### Broader-language candidate: Granite embeddings

IBM's [Granite Embedding 107M Multilingual](https://huggingface.co/ibm-granite/granite-embedding-107m-multilingual) is listed under Apache 2.0 and supports 12 languages: English, German, Spanish, French, Japanese, Portuguese, Arabic, Czech, Italian, Korean, Dutch, and Chinese. A community Transformers.js ONNX conversion is available at [`sirasagi62/granite-embedding-107m-multilingual-ONNX`](https://huggingface.co/sirasagi62/granite-embedding-107m-multilingual-ONNX). The model card reports the listed languages and says its training data does not include MS MARCO. IBM documents CLS pooling; an initial mean-pooled probe was discarded.

With q8 ONNX and CLS pooling, the corrected synthetic probe ranked four of five Germany/nuclear descriptions above the distractors; the German description ranked sixth, just below an unrelated Germany/coal description. All three UK/Rwanda descriptions ranked first through third. This is synthetic and does not validate issue grouping on real news. We tested only four of the 12 supported languages, and Hindi is not among them. The higher-resource (107M parameter) encoder and the community conversion also need size/runtime review before extension use.

The live-capture probe (`npm run research:live-capture-match`) loads the unpacked extension in an isolated temporary Chromium profile, reads bounded excerpts in memory, and removes the profile. Review of the earlier Scotsman entry revealed it was not the article: Chromium had received a block notice titled “Sorry, you have been blocked,” and the extractor saved 92 words from that notice under the article URL. This invalidates all earlier rankings that counted the capture as a correctly grouped Rwanda article. The content script now skips clear access-challenge pages; the local extension test checks title-based and body-marker challenges, and repeat live runs report blocked pages separately. The latest nine-URL audit has six genuine captures (three Germany/nuclear, two UK/Rwanda, and one Australian nuclear article) and three access challenges (The New Daily, Sky News, and The Scotsman). All six used targeted selectors; language metadata was four English and two German. The metadata-only report is saved at `research/live-capture-audit.json`, with no article body or challenge token.

On three query phrasings, the two valid UK/Rwanda captures ranked first and second; both are Guardian articles in different genres. The three Germany/nuclear captures ranked first through third. The one captured Australian article ranked first for the Australia query, but its planned New Daily comparison page returned a challenge, so that issue has no cross-source evaluation. This remains a small, hand-selected probe, not a validated benchmark.

Additional candidates were attempted beyond the nine-URL audit: French-language Le Monde returned an anti-bot challenge, and Washington Post navigation failed with `ERR_HTTP2_PROTOCOL_ERROR`. These are access/harness failures, not model misses, and neither was ranked. A search-engine-readable article page is not proof that ordinary local extension capture can access that publisher.

Prompt wording and title-plus-excerpt variants were tested before and after the block-notice error was discovered. Discard rankings that include the Scotsman block page. In the corrected run, all captured same-issue examples ranked first within their respective query, and the two UK/Rwanda articles ranked first and second. The Australian issue has only one valid capture; none of these results estimate recall or false-match rates. A simple issue-anchor re-rank is also prototyped in the research script, but its terms are hand-written for these three issues and it is not a product component. It must be tested against complete excerpts, paraphrases, and more languages.

The local Transformers.js cache for this probe contained a 107.3 MB q8 ONNX weight file and a 17.1 MB tokenizer file for Granite. That is only the model/tokenizer footprint; the extension would also need a compatible inference runtime and supporting assets. The current research dependency install is much larger and is not the shipped extension bundle, so it cannot be used to claim the browser extension stays lightweight. Measure a production bundle and cold-start time before considering integration.

## Zero-shot stance recheck on international evidence

`research/international-stance-probe.json` contains five short evidence spans from the directly reviewed candidates, paired with explicit stance hypotheses. The multilingual MiniLM NLI model ranked `mixed` first for all five spans, including direct recommendations to keep nuclear plants online and to abandon the Rwanda plan. A short Scotsman conclusion alone may be context-poor, but the same error on the other clear spans is enough to reject this zero-shot setup for integration. These spans have only provisional AI-review labels and do not constitute a benchmark.

The `Horizon-Labs/multilingual-zeroshot-small` candidate was also smoke-tested locally with q8 weights on the same five international evidence spans. It ranked the provisional expected label first for 1/5 examples and returned `unclear` for four. Cold loading took about three minutes in this environment; its q8 ONNX file is about 268 MB. The examples are short and provisional, so this is not a benchmark, but the result does not support integration.

For larger reviewed corpora, `npm run research:stance:eval -- --input <corpus.json> --model minilm` runs the reusable aggregate evaluation harness. Use `--model horizon` for Horizon or pass a Transformers.js model ID. Input records need `question`, `text` or `excerpt`, and `label`, with optional `id`, `issue`, and `language`. Output contains accuracy, per-label precision/recall, confusion counts, abstention rate, and issue/language breakdowns; it excludes article text and URLs. `--min-score` enables a research-only abstention threshold and is not calibrated confidence.

## Indian dataset search

The search did not find a directly applicable public benchmark of full Indian news articles labeled for support/opposition toward specific policy questions. The closest items are adjacent tasks:

- The [Hindi political-bias dataset](https://aclanthology.org/2022.acl-srw.17/) contains 1,388 Hindi news articles labeled as biased toward BJP, against BJP, or neutral. Party-level bias is not issue-specific article stance.
- [INDI-PROP](https://github.com/flamenlp/INDI-Prop) contains 1,266 articles around CAA/NRC and the farmers' protest with multi-level ideological narrative and propaganda annotation. Those labels can inform framing research, but do not directly say whether an article supports a given policy proposition.
- Hindi propaganda, hostility, and fake-news datasets measure still different tasks.

This leaves a gap for the product's desired measure. Do not relabel adjacent datasets as stance ground truth. The seed corpus is India-heavy and does not represent a reader's full news diet; extend annotation across domestic and international publishers, story regions, languages, and genres before using it to validate a classifier.

## Related article-level news stance work

There are more directly relevant research datasets than the initial search surfaced, but each is constrained by language or topic:

- [Stance Detection in German News Articles](https://aclanthology.org/2021.fever-1.8/) introduces CHeeSE: 3,693 manually annotated German news/article-question pairs from Swiss publishers, with supervised baselines. It closely matches Nudgement's article-and-target task and can inform a German evaluation slice. The [project repository](https://github.com/mediatechnologycenter/CHeeSE) notes that article text is downloaded separately, so check data terms before use or redistribution; it does not establish cross-language or global-news accuracy.
- [K-News-Stance](https://aclanthology.org/2025.emnlp-main.778/) contains Korean news with article-level and segment-level positions over 47 societal issues. Its segment-first method is worth studying for long articles, but its language and label scheme do not transfer automatically.
- [STANDER](https://github.com/cambridge-wtwt/emnlp2020-stander-news) has expert news stance labels plus evidence spans, but its articles cover four US healthcare mergers and access is tied to Factiva/Cambridge data policy. It is useful as an evidence-annotation reference, not a general downloadable international training set.

These resources show that target-conditioned article stance is an established task. They do not provide one ready-made multilingual model for Nudgement. A headline left/center/right model such as [EchoCheck](https://huggingface.co/alxdev/echocheck-political-stance) is still unsuitable: it predicts political leaning, is English-only, and does not answer a specific issue question.

## Full-article exploratory evaluation

`research/stance-evaluation-corpus.json` records 20 article references across four questions, six publisher regions, four story regions, and English/German. It contains metadata and paraphrased rationales only; labels are provisional and not independently adjudicated.

The live evaluation runner visited the public URLs using an isolated temporary Chromium profile and the existing extractor, then evaluated excerpts in memory. It captured 15 of 20 pages; four returned access challenges and one did not look like an article. Neither model is ready for integration:

- MiniLM ranked the provisional label first on 5/15 captured articles and predicted `supports` for all 15.
- Horizon-Labs/multilingual-zeroshot-small ranked the provisional label first on 4/15 and predicted `mixed` on 9/15, with no abstentions.

The corpus is small and provisional, and access failures change which articles are evaluated. These figures are warning signals, not a benchmark claim. The runner reports capture IDs/status and aggregate metrics only; it does not save or print article text or URLs. The candidate model is documented at [Horizon-Labs/multilingual-zeroshot-small](https://huggingface.co/Horizon-Labs/multilingual-zeroshot-small).

Sources:

- [Multilingual MiniLMv2 model card](https://huggingface.co/onnx-community/multilingual-MiniLMv2-L6-mnli-xnli-ONNX)
- [DeBERTa-v3-base-MNLI model card](https://huggingface.co/onnx-community/DeBERTa-v3-base-mnli-ONNX)
- [Transformers.js zero-shot pipeline](https://huggingface.co/docs/transformers.js/en/api/pipelines)
