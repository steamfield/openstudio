# 27 Writing guide for the docs

> **Status:** PLANNED (2026-12-05). Binding for phases 4 to 7.
> **Product plan:** [README.md](README.md).

Two tracks, two voices, one vocabulary. Every page gets a ce:writer pass in its persona, then an ai-slop-writing pass, then a read by someone who didn't write it. `DESIGN.md` "Writing" (sentence case, verbs on buttons, no exclamation marks or emoji) applies to all of it.

## Use OpenStudio: the Educator

The reader is a reporter or producer who makes a chart a few times a week and doesn't write code. They are smart and new to the tool. Read ce:writer's `references/educator.md` before drafting.

- **Open on the result.** The lede says what the reader will have at the end. It doesn't say what the page covers.
- **Second person, imperative, one action per sentence:** "Paste your table into the box."
- **Name controls by their exact editor label, in bold:** **Create chart**, **Read as**, **Description**. The editor's words win over ours. The subtitle field is **Description**, and the footer field is **Notes**.
- **Define a term in a short clause where it first appears.** Only once per page.
- **Give the why at the point it matters**, not in a section before the steps.
- **Concrete data in every example:** "a column of years, 2015 to 2024", not "a date column".
- **One acknowledgment of difficulty at most**, and only when it's real ("This takes four steps the first time.").
- **No feature tours.** A page answers one task.

Example:

> Bad: The Data step offers robust import capabilities supporting multiple formats.
>
> Good: Paste your table into the box and press **Create chart**. CSV, TSV, XLSX and JSON files work too, up to 5 MB and 20,000 rows.

## Run OpenStudio: the Engineer

The reader is a newsroom developer standing up an instance. Read ce:writer's `references/engineer.md` before drafting.

- **Lead with what they'll have running, and what it needs:** versions, ports, disk.
- **Every command is copyable, and run before the page lands.** Its expected output is copied from that run.
- **State limits plainly, with the reason:** "It answers only on `localhost`: `hostGuard` refuses any other Host header, so it can't sit behind a domain yet."
- **Link to the reference instead of copying it.**
- **Never name a package, image or URL that doesn't exist** (D4). Where plan 26 will change a page, use the marker callout in [04-setup-docs.md](04-setup-docs.md).

## Vocabulary

Use these words, and only these, for these things. Most come from the editor's own labels.

| Say | Don't say | Why |
| --- | --- | --- |
| chart | visualization, viz, graphic | The editor says "chart"; a table is "a table chart" only where the difference matters |
| your charts | library, chart library | The library screen's heading is **Charts** |
| step (Data, Visualize, Publish) | stage, phase, mode | The editor's `Steps` nav |
| tab (Chart type, Refine, Annotate, Layout) | panel, page | The editor's `Visualize` tab list |
| column | field, variable, series (for data) | The grid says column; "field" appears only in **Filter field**-style labels, quoted as is |
| series | line (for data), category | Highlight's checkboxes say "Highlight <series>" |
| note | annotation, callout | The **Add a note** buttons; "Annotations" only as the section's name |
| description | subtitle, dek, standfirst | The field is **Description** |
| source | credit | **Source name** |
| theme | template, style, skin | **Theme**, **Edit themes** |
| embed | widget, iframe (unless it is one) | **Download embed**, and the **Code** choice between Responsive and Iframe |
| the assistant | AI, the bot, Copilot | The panel's heading is **Assistant** |
| an agent | AI agent, bot | For outside tools over MCP |
| Undo | revert, roll back | The button |

## Walkthrough captions

- 25 words or fewer, imperative, in the second person.
- One action per caption, with the control's exact label in bold in the prose version.
- Say what the reader should see when it isn't obvious.
- No "Step N:", no "Now,", no "Simply".
- `describeDemo` counts the words; the writer checks the rest.

## Page checklist

1. The title is a task ("Paste a table"), or a question for explanations ("What is sent where").
2. The lede states the result.
3. Every control name matches the editor, which D6 checks for walkthroughs; a writer checks the prose.
4. Every term is defined at first use.
5. No unbuilt feature is described (hosted publish, accounts, maps in the gallery, live data, Datawrapper import).
6. A "Next" section with one or two links.
7. A last-updated date.
8. ce:writer pass, ai-slop-writing pass, an outside read.
