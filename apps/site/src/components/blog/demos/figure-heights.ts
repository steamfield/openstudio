/**
 * The height a blog figure's chart is drawn at when its spec sets none, on a
 * phone (`narrow`) and from 40rem up (`wide`). Shared by the build-time stills
 * and the live host, so the still and the chart that replaces it are as tall
 * as each other.
 */
export const CHART_HEIGHT = { narrow: 360, wide: 440 } as const;

/**
 * The rows a live table adds under and over what its build-time drawing shows, in px at the blog's
 * column: the search box (input and its margin) and the pager (info, buttons and margin). The static
 * renderer draws neither, so a figure's stage adds them to a table's drawn height. Measured on
 * the real table in Chromium.
 */
export const TABLE_CONTROLS_HEIGHT = { search: 55, pagination: 51 } as const;
