---

title: Introducing OpenStudio
description: A free, open-source chart and table editor for newsroom graphics desks. It runs in your browser, with no account.
published: 2026-12-03
author: Riley Hilliard
tags: [releases, newsrooms]
related: [get-started/what-openstudio-is, share/embed-on-your-site, local-mode/overview, agents/connect-an-agent]
---

OpenStudio is a chart and table editor for newsroom graphics desks. It's free and open source under the Apache-2.0 license, and you can [open the editor](/app/) now without an account. You import a spreadsheet, pick a chart, click any part of it to change it, and download a PNG, an SVG or an embed folder that you host on your own site.

I built it because most desks make their daily charts in Datawrapper or Flourish, and neither can run on a desk's own servers. When I checked their plans in late November 2026, Datawrapper's editor couldn't be self-hosted on any plan, its custom themes were a $499-a-month add-on built by its staff, and its SVG export needed a paid plan. Flourish's HTML export was on a quote-only plan. A desk can host the editor and every embed on its own servers, and OpenStudio has no seats or paid tier.

## How edits work

You and an agent edit a chart the same way, so you can start one by hand and have an agent update it later, or the other way around. Every control in the editor, the built-in assistant and any outside agent you connect change the chart through one shared set of edits. An edit that would break the chart is refused before it's applied, and each one that goes through lands as a named step in Undo, such as "Change chart type to Line". OpenStudio draws charts with [OpenChart](https://openchart.steamfield.io), which renders each one from a JSON description called a spec.

## What a desk can do with it today

Data comes in as CSV, TSV, Excel (.xlsx) or JSON, or pasted from a spreadsheet, up to 5 MB and 20,000 rows. You can also search public datasets from OpenData on the new-chart screen and have the assistant shape one into a chart. The Data step reads each column as text, numbers or dates and lets you correct a cell. Filtering rows, summarizing and hiding columns leave your source data as it was. OpenStudio doesn't clean or join data, so do that before you import.

The gallery has 18 chart types and a table, including dot plots, range plots, scatter plots and an election donut, and it suggests the ones that fit your columns. Click the title, an axis, a series, the legend or a note on the chart, and the inspector opens on that part's settings. Annotate adds text notes, shaded ranges and reference lines; you place a note by clicking the chart and drag it to where it reads best.

Tables get per-column controls. A column can show its values as bars, a heatmap, change, a sparkline, images, flags or colored categories, readers can search and sort, and you choose how the table behaves at phone width.

A theme holds a desk's house style: palette, fonts, logo, dark mode and the locale for numbers and dates. Four themes come built in, and the theme editor makes new ones, flags palette colors that are too similar or too low in contrast, and can apply a theme to every chart at once. A theme exports as a `.theme.json` file with its fonts inside, so the rest of the desk can import the same one.

The Publish step exports images as PNG, SVG, JPG or WebP, at the chart's own size or at Phone, Tablet, Desktop, social card or square sizes. The embed is a zip of one folder holding the page, the chart's data, the script that draws it, its fonts and a fallback image. You upload the folder to your CMS or web server, paste the responsive or iframe code into the story, and it runs with no OpenStudio server behind it. Only the columns the chart uses go into the folder, and the Publish step lists them before you download. [Embed it on your site](/docs/share/embed-on-your-site/) has the details.

## The assistant and your own agents

The assistant sits beside the chart and changes it when you ask, for example to shade 2020 to 2021 and label the range "Pandemic". It runs on your own key from OpenRouter, OpenAI, Anthropic or Google Gemini, or on any OpenAI-compatible endpoint. The key stays in your browser for the session unless you choose to remember it, and it goes only to that provider. By default the model sees the chart's settings and a summary of its columns (names, types, ranges and some category values); your rows go to it only if you turn on "Send rows for this chart". Each change it makes is an Undo step that starts with "Assistant:".

Local mode runs the editor on your own computer and saves each chart as a `.studio.json` file in a folder you choose, so you can keep charts in git or back up the folder. It also serves an MCP endpoint (MCP is the protocol AI agents use to call outside tools), so Claude Code or another MCP client can make and change charts with the same operations. Each change appears in your open editor as an Undo step named for the client that made it. [Local mode](/docs/local-mode/overview/) and [Working with an agent](/docs/agents/connect-an-agent/) cover the setup. There's no packaged build yet, so for now local mode runs from a checkout of the [repository](https://github.com/steamfield/openstudio).

## Where your charts are saved

The hosted editor saves charts in your browser's storage for that site. OpenStudio keeps no copy on a server. The hosted editor counts how often charts open from links, where the links came from and how often they fail. It never sends the chart or the link address to PostHog. Back up all in the library downloads every chart as one zip, and Download project saves a single chart as a file you can import into any copy of OpenStudio. Your data leaves the browser when you send it somewhere: a search goes to OpenData, an assistant request goes to the provider whose key you entered, and a published chart goes wherever you upload it.

## What isn't there yet

Hosted publishing is the biggest gap. An embed is a folder you upload, and correcting a published chart means downloading the embed again and replacing the folder. Next on the roadmap is a self-hosted server with accounts and one shared chart library for the desk, then one-click publishing to stable links on that server, so a correction updates the published chart without a new download. After those come choropleth and symbol maps, charts that follow a live spreadsheet, import from Datawrapper, and folders, roles and history for teams.

The editor needs a laptop-sized screen or wider, though the charts and embeds it makes work at phone width.

If you work on a graphics desk, [make your first chart](/docs/get-started/make-your-first-chart/) and tell me where it falls short in a [GitHub issue](https://github.com/steamfield/openstudio/issues).
