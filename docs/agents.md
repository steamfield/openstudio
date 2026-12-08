---
title: Working with an agent
description: Connect Claude Code or any MCP client to local mode, and watch its chart changes arrive in your editor as Undo steps.
section: agents
slug: connect-an-agent
order: 1
updated: 2026-12-06
---

# Working with an agent

Run local mode, connect Claude Code (or any MCP client) to `http://127.0.0.1:6170/mcp`, and keep the editor open beside it. The agent makes and changes charts with the same operations the editor's controls use, and its changes show up in your editor tab as Undo steps named for what changed and who changed it.

Setup for local mode itself (install, Docker, flags) is in [Local mode](local-mode.md). How the endpoint works inside is in [MCP architecture](mcp-architecture.md).

## Connect

Start local mode in a chart folder, from a clone set up as in [Local mode](local-mode.md). The start lines include the command to connect Claude Code:

```sh
bun apps/api/dist/main.js local ./charts
claude mcp add --transport http openstudio http://127.0.0.1:6170/mcp
```

Use the printed line rather than typing it, since it carries the port you chose. Under `--token` it also carries `--header "Authorization: Bearer <token>"`; the token comes from `OPENSTUDIO_TOKEN` when set, or `.openstudio/token` inside the chart folder otherwise. In Docker, `/mcp` answers when the container uses accounts mode, a public URL, `OPENSTUDIO_TOKEN` or `--token`.

For a public URL, connect with a shared token or a member’s agent token in accounts mode:

```sh
claude mcp add --transport http openstudio https://charts.example.org/mcp --header "Authorization: Bearer <token>"
```

In accounts mode, create a token under **Agent tokens** in the account menu. It starts with `os_` and is shown once. For example:

```sh
claude mcp add --transport http openstudio https://charts.example.org/mcp --header "Authorization: Bearer os_…"
```

Replace the host and token with your own. Anyone with the token can read and change every chart. [Docker](https://studio.steamfield.io/docs/self-hosting/docker/) covers public setup and token rotation.

### Codex

Add this to `~/.codex/config.toml` for a server started with `--token`:

```toml
[mcp_servers.openstudio]
url = "http://127.0.0.1:6170/mcp"
bearer_token_env_var = "OPENSTUDIO_MCP_TOKEN"
```

Set `OPENSTUDIO_MCP_TOKEN` to the contents of your chart folder's
`.openstudio/token` in the environment that launches Codex. Change the URL's
port if needed. The variable holds the token itself, without the `Bearer `
prefix. See [Codex's HTTP MCP configuration](https://github.com/openai/codex/blob/main/codex-rs/config/src/mcp_types.rs).

### Cursor

Add this to your project's `.cursor/mcp.json`, replacing `PASTE_TOKEN_HERE` with
the same token. Keep that file out of version control when it contains a secret.

```json
{
  "mcpServers": {
    "openstudio": {
      "url": "http://127.0.0.1:6170/mcp",
      "headers": {
        "Authorization": "Bearer PASTE_TOKEN_HERE"
      }
    }
  }
}
```

See [Cursor's MCP configuration](https://cursor.com/docs/mcp) for the `url` and
`headers` format. Both snippets use Streamable HTTP. For native local mode
without `--token`, omit the bearer setting or Authorization header. Docker
enables MCP with a public URL, `OPENSTUDIO_TOKEN` or `--token`.

Other MCP clients connect to the same URL with the HTTP transport. Clients built for both the current and the 2025 versions of the protocol work.

## What the agent can do

| Tool | What it does |
| --- | --- |
| `list_chart_types` | Lists chart types in gallery order, with what each is for. |
| `list_charts` | Lists the folder's charts (at most 200 lines), optionally matching a title. |
| `read_chart` | Columns, settings, prepared rows and recipe, plus the revision and editor link. Values in identity and hidden columns are withheld; their names and types are not. |
| `create_chart` | Makes a chart from CSV text or rows, taking the first suggested type unless one is named, and opens it in the editor. |
| `change_chart` | Applies a list of operation calls as one all-or-nothing change. |
| `replace_data` | Swaps the source data, optionally mapping old column names to new ones. |
| `list_operations` | The operations `change_chart` accepts and the input each one takes, by area. |
| `compute_rows` | Summaries and derived values from the chart's rows, without changing the chart. At most 50 rows back. |
| `check_chart` | The text render report at chart size and at Phone (320 by 400). |
| `render_chart` | A PNG (default) or SVG at a size preset or explicit size, light or dark. |

Agents change charts with the same operations as the in-app assistant, and `change_chart` accepts only the ones the assistant may use. Anything the agent makes can be opened and edited by hand, and anything you make can be changed by the agent.

## Save derived data

Preview a transform with `compute_rows`, then save it with `change_chart`. For example, thin a line to 250 points per series:

```json
{"operations":[{"name":"recipe.derive","input":{"transform":{"downsample":{"points":250,"x":"Date","y":"Rate"}}}}]}
```

To group a date column by quarter and calculate the mean:

```json
{"operations":[{"name":"data.setSummary","input":{"groupby":["Date"],"field":"Rate","op":"mean","period":{"field":"Date","unit":"quarter"}}}]}
```

Hidden columns cannot be used in a derive step until shown. For example, the refusal says: "Salary is hidden. Show it before deriving from it."

Thinning and grouping also reduce the rows in CSV downloads, "Get the data" and embeds. Source rows remain intact.

## What the agent sees after a write

Every write (`create_chart`, `change_chart`, `replace_data`) answers with the change labels, a text report of what was drawn, and usually a PNG of the chart. The picture is left out when the agent passes `image: false` or the chart can't be drawn; the change is saved either way. The report is measured with the same fonts the picture uses, so its facts about wrapped titles and hidden labels match what's in the image. For the thinning example above, the write returns the label "Add the step “Derived: thinned to 250 points”" and the note "945 → 250 prepared rows". A trimmed example, with an illustrative chart id and colors:

```text
Set the title to “Revenue grew in every region”
Chart: 7f3c…
Revision: 4
Editor: http://127.0.0.1:6170/#/chart/7f3c…

chart (768 x 480 px)
title: "Revenue grew in every region"; 1 line
Series "West" #2f6fdf: 12 marks; labels 1 drawn, 0 hidden
Series "East" #e0663a: 12 marks; labels 0 drawn, 1 hidden
Checks: none

phone (320 x 400 px)
title: "Revenue grew in every region"; 2 lines
...
```

The report exists because a picture alone hides the things agents get wrong most: a label the engine dropped, a title that wraps on phones, two series colors too close to tell apart. The picture is there for what text can't describe, like balance and clutter. Pass `image: false` to a write to skip the picture when the agent is making many small changes.

A check that has a fix prints it as `Advice:` with the changes it would make. The agent applies them itself with `change_chart`; there is no tool that applies a fix directly.

## What you see in the editor

A chart the agent creates opens in your editor tab, and the tab follows later changes without a reload. Each agent write becomes an Undo step labelled with the change and the client, such as "Set the title to “Revenue grew in every region” (Claude Code)" or "3 changes (Claude Code)". When the tab catches up on several writes at once, they become one step, labelled with the client only when one client made all of them. On the Visualize step, the inspector section the change touched opens so you can see the setting it moved, unless you're typing in the inspector.

When the agent gives no chart id, it works on the chart open in the editor. With two tabs visible, that is the one you most recently brought to the front or switched to another chart. Hidden tabs don't count, and a tab that stops reporting (closed, crashed, or asleep) drops out after a minute.

You can keep editing while the agent works. If the agent writes while your tab has edits it hasn't saved yet, the tab keeps your edits and doesn't load the agent's change, and your next save goes through the editor's usual conflict handling. If your save lands just before the agent's, the agent's tool reads the newer revision and applies its change once more on top of yours; if that also collides, it gets a refusal asking it to read the chart again.

## Limits

Themes and uploaded fonts live in the browser, so the agent sees the theme names saved in each chart but not your theme library or uploaded font files. Pictures for a chart whose theme uses an uploaded font draw with a bundled font instead, and the report says which.

A wide CSV given to `create_chart` charts only its first value column, the same first suggestion the editor makes. Ask the agent to add the other columns as series afterwards.

PNG pictures have a long edge of at most 1,568 px, whatever size is asked for, because that's the largest image Claude reads without downscaling. Ask for SVG when the agent needs exact geometry.

## When something goes wrong

| What you see | Why, and what to do |
| --- | --- |
| "No chart is open in the editor. Name one with id." | No visible editor tab has a chart open. Open one, or have the agent pass an id from `list_charts`. |
| "No editor tab is open to show it; the Editor link below opens it." after `create_chart` | The chart was made, but there was no visible tab to open it in. Follow the Editor link in the result. |
| 403 on `/mcp` | Token mode is enabled and the client sent no bearer token, or the wrong one. Re-add the server with the printed command. |
| 404 on `/mcp` in Docker | The container started without a public URL, `OPENSTUDIO_TOKEN` or `--token`. |
| "OpenStudio could not finish that. The server log has the details." | An unexpected failure. Look in `.openstudio/logs/errors.log` in the chart folder. |

Every tool call writes one line to `.openstudio/logs/mcp.log` with the tool, client, chart, revisions, outcome and timing. Arguments aren't logged unless the server starts with `--log-mcp-args`, which keeps up to 4 KB of them per call. Developing or debugging the endpoint itself is covered in [MCP development](../apps/api/docs/mcp.md).

## Next

- [Security model](https://studio.steamfield.io/docs/local-mode/security-model/)
- [Troubleshooting](https://studio.steamfield.io/docs/configuration/troubleshooting/)
