# 27 Discovery: how other products teach with docs

> **Status:** Research pass, 2026-12-05. Pages were fetched directly unless noted. Flourish's help center blocked automated reading, so its claims come from search snippets. No readers were interviewed.
> **Product plan:** [README.md](README.md).

This pass asked four questions. How do the two products a newsroom would leave (Datawrapper, Flourish) teach a first chart? Which docs use live or animated demos, and how? What conventions and numbers come from interactive-demo tools? And how do self-hostable products split "use it" docs from "run it" docs?

## Datawrapper and Flourish

| Product | How it teaches | Media | Source |
| --- | --- | --- | --- |
| Datawrapper, "first chart" tutorial | One page that follows the editor's four tabs (Upload Data, Check & Describe, Visualize, Publish & Embed): an intro naming the chart you'll build, a numbered contents list, "Try it" prompts, next steps, a last-updated date | A static screenshot per step, some with numbered callouts. The finished chart is linked, not embedded | https://www.datawrapper.de/docs/how-to-create-your-first-datawrapper-chart |
| Datawrapper, upload data | One section per method (paste, CSV, Excel, Google Sheets). Concrete examples ("enter $1,293.20 as 1,293.20") | One short embedded video per method, two screenshots. Data rules are text only | https://www.datawrapper.de/docs/upload-data |
| Datawrapper, chart-type pages | What the type is for, then how to make one | Screenshots and video. No live chart, though the product makes embeddable charts | https://www.datawrapper.de/academy/bar-chart |
| Flourish help center | A Zendesk help center grouped "Basics" and "Data", with a step-by-step fundamentals tutorial | Video lives on YouTube and in Canva's 11-minute course | https://helpcenter.flourish.studio/hc/en-us/sections/8636119500047-Flourish-basics (snippets), https://www.canva.com/design-school/resources/building-your-first-flourish-chart |

Datawrapper's tone is second person, warm, and explains why a choice is made, not only which button to press. Both offer sample data as a no-upload way in.

Neither embeds a working editor in its docs. A docs walkthrough that runs real operations and draws real charts is something neither competitor offers.

## Docs with live or animated demos

| Product | Approach | Source |
| --- | --- | --- |
| Tailwind UI | Real components embedded live, with a drag handle to see breakpoints. The clearest case of live components used as docs | https://www.tailwindui.com/preview |
| Stripe Checkout quickstart | A step-by-step walkthrough beside a code panel, a sample project, and a "Try it out" step with test cards | https://docs.stripe.com/checkout/quickstart |
| Figma help | Short animated images with action alt text ("A cursor adds a minimum width of 80px to the component"). Hands-on practice in separate playground files | https://help.figma.com/hc/en-us/articles/360040451373-Explore-auto-layout-properties |
| Notion help | One video at the top, a contents list, numbered steps, tip and note callouts, "Was this helpful?", "Up next" | https://www.notion.com/help/create-a-database |
| Raycast manual | Screenshots; sidebar grouped Basics, Core Features, Power Features, AI, Account, Support | https://manual.raycast.com/ |

Help centers aimed at non-technical readers (Datawrapper, Notion, Figma) use screenshots, short clips or animated images, plus an optional long video. Live-component demos appear mostly in developer docs. Readers tend to prefer screenshots for simple tasks and video for complex ones (https://www.inthelibrarywiththeleadpipe.org/?p=5994). NN/g treats instructional video as supplementary because many readers skip it (https://www.nngroup.com/videos/help-and-documentation/).

The implication: a walkthrough has to work as numbered text too, and simple tasks don't need one.

## Interactive-demo tools: conventions and numbers

Arcade, Supademo, Navattic, Storylane and Walnut set the conventions readers now know from product demos:

- Each step is a capture with one hotspot and a caption.
- Captions run about 25 to 30 words (https://www.navattic.com/blog/best-practices-building-interactive-demos).
- Most demos open with an intro: 71.9% of top Navattic demos do (same source).
- Back and Next arrows and a progress indicator for click-through demos. Autoplay is opt-in per demo, with a pause control and optional looping (https://docs.supademo.com/customize/animation/autoplay-and-loop, https://supademo.com/blog/hotspot-showcase-autoplay-updates).
- Multi-flow demos with a checklist had 48% higher completion than single-flow ones (Navattic).

Engagement numbers. Each vendor reports its own, measured its own way, so treat them as direction only:

| Source | Finding |
| --- | --- |
| Arcade 2024, https://www.arcade.software/post/arcade-benchmarks-2024 | Median 12 steps. Top 10% use about 10, top 1% about 9. Step count is "the most significant factor" in completion. An intro chapter raises play rate by 72% |
| Arcade 2025, https://www.arcade.software/post/interactive-demo-benchmarks | Median play rate 38%. Median completion 58% of starters; top quartile 74% |
| Navattic 2025, https://navattic.com/report/state-of-the-interactive-product-demo-2025 | 54% completion over 28k+ demos. Top performers run 5 to 13 steps; the highest-completion flows have 1 to 6 |

## Accessibility requirements that apply

| Requirement | What it means for a walkthrough | Source |
| --- | --- | --- |
| WCAG 2.2.2 Pause, Stop, Hide (A) | Motion that starts automatically, lasts more than 5 s and sits next to other content needs a pause, stop or hide control. Pausing only while focused doesn't count | https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html |
| WCAG 2.3.3 Animation from Interactions (AAA) | Motion set off by interaction can be turned off; techniques C39 and SCR40 use `prefers-reduced-motion` | https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html |
| WCAG 1.2.1 Audio-only and Video-only (A) | Prerecorded motion without audio needs a text alternative. The numbered step list beside the demo is that alternative | https://www.w3.org/WAI/WCAG22/Understanding/audio-only-and-video-only-prerecorded.html |
| `prefers-reduced-motion` | `reduce` or `no-preference` | https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion |

The landing already meets 2.2.2 (one Pause/Replay control) and 2.3.3 (the end state under reduced motion). Docs walkthroughs keep both and add the text alternative.

## How self-hostable products split their docs

| Product | Operator track name | What it holds | Source |
| --- | --- | --- | --- |
| Metabase | "Installation" (path `installation-and-operation`) | Installing, upgrading, the application database, backups, migrating to production, CLI, supported browsers, privacy. Configuration, Monitor and Troubleshooting are separate groups | https://www.metabase.com/docs/latest/ |
| Grafana | Set up, Administration, Upgrade, As code, Troubleshooting | Beside Dashboards, Explore, Alerting | https://grafana.com/docs/grafana/latest/ |
| n8n | "Host n8n" | Install options, Configure (env vars, database, users), Keep n8n running (upgrades, monitoring, logging), Architecture, Compare editions | https://docs.n8n.io/hosting/ |
| Sentry | A separate developer site | Getting started (`install.sh`), Configuration, Releases & Upgrading, Backup & Restore, Troubleshooting, reference architectures | https://develop.sentry.dev/self-hosted/ |
| PostHog | "Self-host" | Says plainly that self-hosting is unsupported; deploy, configure, upgrade (back up first), troubleshooting, "self-host or Cloud?" | https://posthog.com/docs/self-host |
| Plausible | Self-hosting docs plus the CE repo | A cloud-vs-CE comparison table | https://plausible.io/docs/self-hosting |
| Supabase | "Self-Hosting" | A "Your responsibilities" list (updates, backups, monitoring); local development kept apart | https://supabase.com/docs/guides/self-hosting |
| Ghost | Developer docs, apart from the help center | Install on Ubuntu, Docker, local | https://docs.ghost.org/ |

The common shape of an operator track:

- a comparison of the ways to run it
- install guides per way
- configuration reference (flags, env vars)
- upgrading
- backup and restore
- troubleshooting
- a short list of what the operator is responsible for

Plan 27's phase 4 follows that shape.

## Diátaxis

Diátaxis (https://diataxis.fr/compass/) sorts docs on two axes, action vs. knowledge and learning vs. working:

| | Learning | Working |
| --- | --- | --- |
| Action | Tutorial | How-to guide |
| Knowledge | Explanation | Reference |

A tutorial shows the result first, gives a visible result at every step, says what the reader should see, keeps explanation out, and must work every time (https://diataxis.fr/tutorials/).

How plan 27 applies it:

| Type | OpenStudio pages |
| --- | --- |
| Tutorial | "Make your first chart", on a sample, with one walkthrough end to end |
| How-to | Every other "Use OpenStudio" page (paste a table, upload a file, highlight a series, embed it), and the setup pages |
| Reference | Chart types, operations, project format, configuration reference |
| Explanation | "Where your charts are saved", "Prepare your data before importing", "What is sent where", the security model |

## What this changed in the plan

- Walkthroughs don't autoplay in docs, and every one has a numbered text version beside it (2.2.2, 1.2.1). Decision D3.
- Walkthroughs aim for 5 to 9 chapters, with captions of 25 words or fewer (`describeDemo` checks both; see [experience.md](experience.md)).
- Each walkthrough opens on its finished state, the way the Datawrapper tutorial names its chart and Arcade's intro chapter does: the end state shows before Play (as the live chart since D7).
- The first tutorial runs on a sample, so it works every time.
- Simple tasks get prose and a capture, not a walkthrough. [05-product-docs.md](05-product-docs.md) decides per page.
- The operator track follows the common shape above, including a "what you're responsible for" list on the comparison page.
- Pages get a last-updated date. The `.md` export keeps working for agents. "Was this helpful?" is left out, since PostHog already sees page exits and docs-to-editor clicks.
- Play rate and completion are measured on our own walkthroughs (`demoInteracted`) rather than borrowed from vendor benchmarks.
