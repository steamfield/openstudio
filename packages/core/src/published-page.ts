/**
 * The parts of a hosted public page that a downloaded folder does not have: the footer, a table's
 * HTML fallback, and the panel left at the stable address after an unpublish (RFC 28). All of it
 * sits inside #openstudio-embed, because the runtime reports that element's height.
 */
import type { DataRow, TableSpec } from '@opendata-ai/openchart-core';
import { escapeHTML } from './embed-folder';

/** Height of the footer row, which the iframe snippet's height includes. */
export const FOOTER_HEIGHT = 24;

/** The sentence shown wherever an unpublished chart was embedded. */
export const UNAVAILABLE_MESSAGE = 'This chart is no longer available';

/** Marks the footer so the runtime keeps it below the chart after drawing. */
export const FOOTER_ATTRIBUTE = 'data-openstudio-footer';

/** The tallest panel height accepted, matching the loader's limit. */
const MAX_PANEL_HEIGHT = 10_000;

/** Rules for the footer and the table fallback, added to the page's stylesheet. */
export const PUBLISHED_PAGE_CSS = `#openstudio-embed footer{box-sizing:border-box;height:${FOOTER_HEIGHT}px;padding:4px 12px;font:.6875rem/1rem Inter,sans-serif;color:GrayText;text-align:right}#openstudio-embed footer a{color:inherit}#openstudio-embed table{border-collapse:collapse;font:.875rem/1.4 Inter,sans-serif;margin:12px}#openstudio-embed caption{text-align:left;font-weight:600;padding-bottom:8px}#openstudio-embed th,#openstudio-embed td{padding:4px 8px;border-bottom:1px solid ButtonBorder;text-align:left}`;

/**
 * The footer under a public chart: the product's name and, on an install that takes reports, a
 * link to report the chart.
 * @throws {Error} When `reportUrl` is not an http or https address.
 */
export function publishedFooter(reportUrl?: string): string {
  const report = reportUrl
    ? ` · <a href="${escapeHTML(webAddress(reportUrl))}" target="_blank" rel="noopener noreferrer">Report this chart</a>`
    : '';
  return `<footer ${FOOTER_ATTRIBUTE}>Made with OpenStudio${report}</footer>`;
}

/** A table drawn as plain HTML, the fallback a reader or crawler gets before the runtime draws. */
export function tableFallback(spec: TableSpec, rows: DataRow[], caption: string): string {
  const header = spec.columns
    .map(({ key, label }) => `<th scope="col">${escapeHTML(label ?? key)}</th>`)
    .join('');
  const body = rows
    .map(
      (row) =>
        `<tr>${spec.columns.map(({ key }) => `<td>${escapeHTML(cellText(row[key]))}</td>`).join('')}</tr>`,
    )
    .join('');
  return `<table><caption>${escapeHTML(caption)}</caption><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>`;
}

/**
 * The page written at the stable address after an unpublish. It keeps the chart's last height
 * and loads `runtimeEntry`, the runtime's module, which reports the panel's height to a responsive
 * embed. It carries no chart data and no inline script.
 * @param height - The chart's last published height, in CSS pixels.
 * @param runtimeEntry - Absolute URL of a published runtime's entry module.
 * @throws {Error} When the height is not a positive number up to 10,000 or the entry is not an http(s) URL.
 */
export function unavailablePage(height: number, runtimeEntry: string): string {
  if (!Number.isFinite(height) || height <= 0 || height > MAX_PANEL_HEIGHT)
    throw new Error(`${height} is not a usable panel height.`);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${UNAVAILABLE_MESSAGE}</title>
<style>body{margin:0}#openstudio-embed{box-sizing:border-box;height:${Math.ceil(height)}px;display:flex;align-items:center;justify-content:center;padding:16px;font:.875rem/1.4 Inter,sans-serif;color:GrayText;background:Canvas}</style>
</head>
<body>
<div id="openstudio-embed"><p>${UNAVAILABLE_MESSAGE}</p></div>
<script type="module" src="${escapeHTML(webAddress(runtimeEntry))}"></script>
</body>
</html>`;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/** @throws {Error} Unless `value` is an absolute http or https address. */
function webAddress(value: string): string {
  const protocol = URL.canParse(value) ? new URL(value).protocol : '';
  if (protocol !== 'https:' && protocol !== 'http:')
    throw new Error(`"${value}" is not an http(s) address.`);
  return value;
}
