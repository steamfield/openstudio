/**
 * The height a blog figure's chart is drawn at when its spec sets none, on a
 * phone (`narrow`) and from 40rem up (`wide`). Shared by the build-time stills
 * and the live host, so the still and the chart that replaces it are as tall
 * as each other.
 */
export const CHART_HEIGHT = { narrow: 360, wide: 440 } as const;
