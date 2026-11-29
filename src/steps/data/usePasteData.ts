/**
 * Paste on the Data step outside a cell editor. Lane 2/c fills it in: a document-level `paste`
 * listener, active while the Data step is mounted, that opens "Start with your data" in replace
 * mode with the pasted text through `dialogOpened` and its `importDraft`.
 */

/**
 * Listens for pastes on the Data step. A paste whose target is an input, textarea or
 * contenteditable element is left to the browser, and a chart open read-only (viewer mode) ignores
 * every paste, since `inert` does not stop a document-level `paste` event.
 * @throws Never.
 */
export function usePasteData(): void {}
