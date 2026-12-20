# RFC 08 · Make agent setup and commands discoverable

[Execution order and status](README.md) · QA 26 · QA 25 · QA 22 · Product 6

**Done.** The [editing delivery](../deliver-friction-editing.md) keeps theme selection in the editor.

Make a first agent session possible from the CLI and advertised tools alone. The client should be able to find its target, add a source credit and explain how to apply the desk's style without guessing operation names.

## QA 26

Handle `openstudio --help` and `openstudio local --help` in [runCommand](../../../apps/api/src/main.ts) before dispatching to local startup. List local, backup and restore in the top-level help. Generate the local option list from `LOCAL_OPTIONS` except the internal `dev-proxy`. Include token, host, public URL, proxy trust and logging flags. Print a successful usage page showing the optional folder, port, browser default and `--no-open`. Include `openstudio local ./example-charts --port 6170 --no-open` and point to the [client guide](../../../docs/agents.md). Keep [invalid options](../../../apps/api/src/cli/args.ts) as errors. Preserve the working startup address and client command.

## QA 25

Retain the [visibility rule](../../../apps/api/src/presence.ts). In target descriptions, refusal text and create receipts use "No visible editor tab. Bring the chart forward or use list_charts and supply its ID." A hidden tab is still open. Preserve explicit targeting and links even if the editor cannot be brought forward. For multiple candidates follow the documented visible-tab selection rule. If a client cannot identify the intended chart, it should ask for a target before writing. Pin subsequent edits by ID and revision.

## QA 22

Generate `list_operations.area` choices in [tools/list](../../../apps/api/src/mcp/tools.ts) from the same allowed operations that [listOperations](../../../apps/api/src/mcp/inspect-tools.ts) filters. Include examples such as `text` for source credit. Preserve unfiltered discovery, validate unknown areas and avoid turning a registry change into a second manual edit. Separate preview errors in [changeChart](../../../apps/api/src/mcp/change-tools.ts) from sequence-specific write requirements. Show how to supply the missing ID and revision.

## Product 6

Remove the unsupported theme advice in [creation feedback](../../../apps/api/src/mcp/chart-tools.ts). In a read, give the active theme name, available reference and whether the client can apply it. Label a snapshot with no known reference honestly. For Broadsheet, point to Visualize, Layout, Broadsheet while application is editor-only. Keep that text aligned with [RFC 11](11-editor-navigation.md).

If built-in selection ships, expose a constrained operation taking an available built-in ID. Resolve it through the same catalog as the editor, translate the validated ID to the existing `theme.apply` internally and reject unknown IDs before saving. This preserves the reference that [applyOperation](../../../packages/core/src/operations/apply.ts) drops on other changes to the theme snapshot. Preserve the [exclusion](../../../packages/core/src/assistant/tools.ts) for arbitrary theme objects. Keep private theme definitions and font files out of responses. The immediate requirement is an accurate answer and working route, even when application remains manual.

## Acceptance

1. Run both help forms against a fresh temporary home. Confirm exit zero and no folder, token, listener or browser. Verify an invalid option still fails. Start with the example and connect using the printed address.
2. Background the only visible chart and then switch tabs between read and edit. Verify recovery through the list and pinned ID. No other chart changes. Check the no-tab create receipt.
3. Starting with discovery, find the credit operations in one filtered lookup. Preview a rename without a revision. Its correction must apply to the rename. Follow the guidance and verify no preview writes.
4. Apply Broadsheet manually and read its name back. Follow the advertised path on a copy. If ID selection is offered, test preview, commit, Undo, unavailable IDs and a private theme. Compare the resulting style with a manual application.

## Verification

- Ran both usage commands in an empty home through the source entry, the packaged JavaScript and the compiled macOS binary. All three returned identical output. Each exited successfully without creating a folder or token. An unknown flag still exited 1. The example command started local mode and the printed address exposed all ten tools.
- Created a Bar with no visible editor. The receipt named the chart, revision, Clarity and the route to Broadsheet. Switched a second chart to Broadsheet in Layout, reloaded it and checked the reference in `read_chart`. Tests cover private definitions and snapshots without a reference.
- In Chromium, hid the only chart behind a blank tab. The server recorded the tab as hidden and refused an untargeted read. Opened another chart in the foreground and used the original ID and revision to preview and save a source credit. The foreground chart stayed unchanged. The credit appeared when the original tab came forward.
- Found `text.set` through the advertised `text` area. A rename preview missing its revision named `document.rename`. The corrected preview returned the new title without writing. Both MCP protocol versions exercise discovery and target selection.
