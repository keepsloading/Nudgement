# International coverage candidates

These are candidates for expanding the exploratory set beyond Indian publishers. They are not independently annotated examples and must not be scored as benchmark labels yet. Publisher region, story region, and language are separate fields; “international” is relative to a reader and is not a stance label.

| Story / target question | Candidate | What the article appears to argue | Why it needs review |
|---|---|---|---|
| US nuclear policy — Should the US reinvigorate its nuclear industry as part of climate policy? | [Washington Post, “The stage is being set for an American nuclear power revolution”](https://www.washingtonpost.com/opinions/2024/06/25/nuclear-power-biden-step-forward/) | Supports the Advance Act and renewed US nuclear capacity. | Opinion, US publisher; confirm target and evidence passage against full text. |
| US nuclear policy — same target | [New York Times, “The Fantasy of Reviving Nuclear Energy”](https://www.nytimes.com/2024/04/18/opinion/nuclear-energy-climate-change.html) | Appears to oppose a nuclear renaissance, arguing it is unlikely to deliver the promised climate benefits. | Opinion; review full article and confirm this target is narrow enough to compare. |
| Global energy transition — Should nuclear energy lead the global energy transition? | [Al Jazeera, “Nuclear energy cannot lead the global energy transition”](https://www.aljazeera.com/opinions/2024/4/3/nuclear-energy-cannot-lead-the-global-energy-transition) | Opposes nuclear energy taking the lead role, while the exact position on some nuclear expansion may be more qualified. | Keep the target about the lead role; do not generalize to opposition to all nuclear power. |
| Australian energy — Australia’s debate over civilian nuclear power, including the Coalition’s 2024 plan | [The New Daily, “Australia’s ban on nuclear power is ridiculous. It should be dropped”](https://www.thenewdaily.com.au/opinion/2024/02/29/alan-kohler-nuclear-power) | Argues for lifting the legal ban, while treating nuclear as a limited, conditional option. | Two blind AI reviews confirm issue fit. Published before the final seven-station plan; don't call it direct support for that buildout. |
| Australian energy — same issue group | [Guardian Australia, “Peter Dutton’s nuclear plan is an economic disaster…”](https://www.theguardian.com/australia-news/commentisfree/article/2024/jun/20/peter-dutton-nuclear-power-plan-economic-disaster-australian-electricity-prices-opinion) | Opposes the seven-station proposal on cost and delivery grounds. | Two blind AI reviews confirm issue fit. This is a commentary about the announced plan; AI review is not human ground truth. |

Do not aggregate these rows into a single “pro/anti nuclear” score: the questions differ by country, proposed action, and scale. The purpose is to widen the source and issue sample while keeping each comparison tied to its own explicit proposition.

## Directly reviewed candidate pairs

These were checked against the article pages or search results during research. Labels are still provisional: a second independent annotation and saved evidence locator are required before benchmark use.

### Germany's nuclear phase-out

Target: **Should Germany keep or restart civilian nuclear power instead of fully phasing it out?** Issue region: Germany.

| Article | Publisher region / language / genre | Provisional position | Review status |
|---|---|---|---|
| [Ulrich Beck, The Guardian (2011)](https://www.theguardian.com/commentisfree/2011/jun/20/germany-nuclear-power-renewable-energy) | UK / English / opinion | Opposes | Two blind model reviews agree; evidence in the later body paragraphs on investment and the energy transition. |
| [Maurice Frank, Berliner Zeitung (2021)](https://www.berliner-zeitung.de/article/atomkraft-yes-please-143670) | Germany / English page / opinion | Supports | Two blind model reviews agree; opening argument explicitly calls for reversing the phase-out. |
| [Washington Post Editorial Board (2022)](https://www.washingtonpost.com/opinions/2022/01/01/germany-is-closing-its-last-nuclear-plants-what-disaster/) | US / English / editorial | Supports | Two blind model reviews agree; final recommendation argues legacy plants should stay online. |
| [Veronika Wendland, FOCUS online (2026)](https://www.focus.de/politik/deutschland/meinung-strategischer-fehler-ja-deutschland-muss-zurueck-zu-atom_4cafd3a3-f9bb-402f-a86f-0ee220b5dda7.html) | Germany / German / guest opinion | Supports | Article page reviewed; argues Germany should return to nuclear power. |
| [Jakob Schlandt, Tagesspiegel (2023)](https://www.tagesspiegel.de/politik/jetzt-ist-es-zu-spat-auch-die-aufregung-um-den-atomausstieg-ist-ein-fehler-9659861.html) | Germany / German / commentary | Mixed or unclear | Search result checked; says the exit was an error but reversal is too late. Full-page review needed. |
| [AP report via KSAT (2023)](https://www.ksat.com/business/2023/04/15/powering-down-germanys-last-nuclear-plants-in-final-hours/) | US wire service / English / news report | Unclear | Reports the shutdown and competing reactions; no reporter position identified in the reviewed text. Syndicated copy. |

### UK Rwanda asylum plan

Target: **Should the UK transfer asylum seekers to Rwanda to deter Channel crossings?** Issue region: UK.

| Article | Publisher region / language / genre | Provisional position | Review status |
|---|---|---|---|
| [Azeem Ibrahim, The Scotsman (2024)](https://www.scotsman.com/news/opinion/columnists/rwanda-asylum-seekers-scheme-uk-must-ignore-hypocritical-united-nations-and-press-on-with-rishi-sunaks-plan-to-stop-the-boats-dr-azeem-ibrahim-4602496) | UK / English / comment | Supports | Two blind model reviews agree; conclusion argues the scheme should proceed as a deterrent. |
| [The Guardian Editorial Board (2022)](https://www.theguardian.com/commentisfree/2022/jun/06/the-guardian-view-on-deportations-to-rwanda-cut-out-the-stunts) | UK / English / editorial | Opposes | Two blind model reviews agree; standfirst and opening argue the plan should be abandoned. |
| [Eduardo Porter, Washington Post (2024)](https://www.washingtonpost.com/opinions/2024/05/09/britain-asylum-eu-biden-migration/) | US / English / opinion | Opposes | Article page reviewed; criticizes asylum offshoring and deterrence. Recheck fit to the specific Rwanda target. |
| [Le Monde Editorial Board (2024)](https://www.lemonde.fr/en/opinion/article/2024/04/25/immigration-the-uk-s-shameful-rwanda-law_6669508_23.html) | France / English translation / editorial | Opposes | Search result checked; full-page review needed. |

These candidates broaden publisher regions and add English and German text. They are still small and opinion-heavy, with only one reporting example reviewed so far. They are useful for testing the annotation process, not for claiming representativeness or training a production model.

## Blind review note

Two model reviewers, working without the stored labels, independently read the five articles identified above. They agreed on all five positions and target fit. Treat this as a consistency check only: both reviews were produced by AI agents, not independent human annotators. Before benchmark use, a human reviewer should verify each evidence locator and resolve the `mixed` versus `unclear` convention on the Tagesspiegel candidate.
