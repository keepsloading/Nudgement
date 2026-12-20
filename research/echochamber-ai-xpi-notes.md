# Echochamber.ai 0.1.2 XPI review

Reviewed the user-provided `/home/sujay/Downloads/echochamber_ai-0.1.2.xpi` as an archive. The extension was not run and its source was not copied into Nudgement.

## User flow

1. Opening the popup queries the active tab and extracts its page text, title, URL, and a thumbnail.
2. The popup shows progress for extraction, bias detection, finding alternatives, and ranking.
3. The result shows the current article's political leaning, then a short list of same-topic articles with their own leaning labels, source, and snippet.
4. Selecting a result opens the article through a tracked click route. The extension also offers thumbs-up/down feedback.

The useful product pattern is the direct path from the article a reader is on to other coverage. There is no user-created issue, manual stance form, or separate reading-history dashboard in this flow. Nudgement can use the same article-first shape while keeping its own UI minimal and leaving out the article summary.

## Data flow observed

- The popup injects `content.js` when needed and requests `extractContent` from the active tab.
- The content script returns `document.body.innerText`, page title, and a thumbnail URL.
- The extension service worker sends the page URL, full extracted text, title, thumbnail, and source marker to `https://api.echochamber.ai/articles`.
- After analysis, the popup requests up to five results from `/search`, passing the article title as `query` and the current URL.
- The extension registers a device on install/startup with a generated device ID, extension version, browser user agent, platform, and browser language. Feedback sends an article ID and rating; opening a recommendation uses a click-tracking route.
- The manifest grants active-tab, tabs, storage, scripting, and all-site host access. The bundle also initializes Sentry with `sendDefaultPii: true`.
- The Firefox manifest declares no required data collection, while the bundle sends article and registration data to its API. The site's [privacy policy](https://echochamber.ai/privacy/) describes those backend flows as well. For Nudgement, inspect actual data paths rather than relying on a manifest label alone.

This means Echochamber.ai's small UI depends on a hosted analysis and search backend. The article text leaves the browser. Nudgement needs its own deliberate data boundary and analysis service; the XPI itself does not provide a reusable local classifier or recommendation corpus.

## Implications for Nudgement

- Start from the active article and keep the result in one compact popup.
- Keep the useful work visible: how the article frames an issue and links to related coverage from other viewpoints.
- Omit summaries, manual issue setup, reader-belief claims, and unrelated rhetorical scores.
- Use Nudgement's existing extraction code as the article input, but do not copy the XPI's bundled code, API protocol, visual assets, or tracking behavior.
- Treat perspective detection and alternative ranking as separate quality checks. A same-topic result is not automatically a different viewpoint.

