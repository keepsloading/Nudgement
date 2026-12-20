# Article stance annotation

Use this rubric to label the position an article takes toward a specific issue. Do not infer what its reader believes.

## 1. Write a target question

State one concrete, answerable proposition before labeling, for example: “Should the three 2020 farm laws deregulate agricultural markets and expand private trade?”

Keep the target narrow enough that “supports” and “opposes” mean clear opposites. Do not combine different questions (such as the policy's goal, implementation, and political handling) into one target. If the article discusses a related principle but not the specific policy, use `unclear` and record the related position separately.

## 2. Label the article's own position

- `supports`: the article's argument favors the target proposition.
- `opposes`: the article's argument argues against the target proposition.
- `mixed`: the article makes substantial arguments both for and against the same target, or explicitly supports it only with major conditions.
- `unclear`: the article does not take a clear position, lacks enough context, reports other people's positions without adopting one, or addresses a related but different target.

Label what the article argues, not whether its facts are true, whether its tone is positive, or whether quoted speakers support the target. Sentiment and topic words alone do not establish stance.

## 3. Record evidence

For every label, save:

- a short passage or sentence span from the article that supports the label;
- a brief explanation in the annotator's own words;
- the article's genre (`news`, `analysis`, `editorial`, `opinion`, `interview`, `survey/report`, or `other`);
- `unclear_reason` when the label is `unclear`.

For reported claims, distinguish the reporter's framing from a source's quotation. If the source of a position is ambiguous, label `unclear`.

## 4. Build a useful sample

- Include several issues, not only farm laws, and include opposed, supporting, mixed, and unclear examples for each where available.
- Include reporting and opinion genres; don't treat an outlet's reputation or political label as article evidence.
- Include domestic and international publishers and stories from multiple regions. Record publisher region separately from the region the story concerns; neither should be inferred from the reader's location.
- Include multiple publishers and a range of publication dates. Don't let one outlet or one event dominate the set.
- Keep articles on the same event together when splitting into development and evaluation sets, so near-duplicates don't leak across both.
- Record language explicitly. An English-first benchmark may be a practical first step, but it must cover both domestic and international sources before being treated as useful for a reader's news diet.
- Mark archive/paywall/extraction failures separately; do not label missing text as `unclear`.

## 5. Check label quality

Have two people label each evaluation article independently when possible. Compare disagreements by issue, genre, and publisher; resolve them with the target question and passage, not by majority guess. Keep unresolved examples as `unclear` or exclude them from scoring. Report per-label precision/recall and confusion counts; overall accuracy alone can hide failures on `mixed` and `unclear`.

Stance is target-dependent, and sentiment is not a substitute for stance. See [Cambridge: Sentiment is Not Stance](https://www.cambridge.org/core/journals/political-analysis/article/sentiment-is-not-stance-targetaware-opinion-classification-for-political-text-analysis/743A9DD62DF2F3F448E199BDD1C37C8D) and [Stance detection: a practical guide](https://www.cambridge.org/core/journals/political-science-research-and-methods/article/stance-detection-a-practical-guide-to-classifying-political-beliefs-in-text/E227E746BD7D9751526DA0EC2C378787).
