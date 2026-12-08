/**
 * What a blog post hands to `<BlogFigure figure={...} />`: one figure, by kind.
 * Posts author their figures as data against this type, so the shape is the
 * contract between the writers and the figure components.
 */
import type { VizSpec } from '@opendata-ai/openchart-core';

/**
 * One blog figure.
 * - `toggle`: a live chart (or table) that switches between `views` under a segmented control named `groupLabel`.
 *   `measure: 'prose'` keeps it on the reading column instead of the wider figure line.
 * - `vision`: the chart under four color-vision simulations.
 * - `width`: the chart in the landing page's Phone, Tablet and Desktop frame.
 * - `still`: a static drawing at `width` px (and `height`, when set), described by `alt`.
 * - `embed-compare`: a fixed-height iframe and a host-resized iframe, one above the other, at a width the reader sets by dragging their edge.
 */
export type BlogFigure =
  | {
      kind: 'toggle';
      groupLabel: string;
      views: { label: string; spec: VizSpec }[];
      caption: string;
      measure?: 'prose';
    }
  | { kind: 'vision'; spec: VizSpec; caption: string }
  | { kind: 'width'; spec: VizSpec; caption: string }
  | { kind: 'still'; spec: VizSpec; width: number; height?: number; caption: string; alt: string }
  | { kind: 'embed-compare'; spec: VizSpec; caption: string };
