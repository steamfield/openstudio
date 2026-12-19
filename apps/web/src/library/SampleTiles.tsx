/** The sample charts a new chart can start from, drawn as keyboard-accessible tiles. */

import { newProject, type StudioProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { useId } from 'react';
import { Button } from 'react-aria-components';
import { ChartThumbnail, type ThumbnailKind } from '../shared/ChartThumbnail';

/** Props for {@link SampleTiles}. */
export interface SampleTilesProps {
  pending: boolean;
  /** The section's heading, which also names the list. */
  heading: string;
  /** A line beside the heading saying where the copies go. */
  caption?: string;
  /** The sample ids to offer, in reading order; absent offers every sample. */
  only?: readonly string[];
  /** Opens the sample whose project `buildProject` returns. */
  onChoose(buildProject: () => StudioProject): void;
}

const DRAWINGS: Record<string, { kind: ThumbnailKind; color: string }> = {
  line: { kind: 'line', color: 'text-brand-bar' },
  ranking: { kind: 'bar', color: 'text-brand-point' },
  composition: { kind: 'area', color: 'text-brand-area' },
  distribution: { kind: 'point', color: 'text-brand-arc' },
  change: { kind: 'range', color: 'text-brand-bar' },
  map: { kind: 'map', color: 'text-brand-area' },
  table: { kind: 'table', color: 'text-brand-point' },
  narrative: { kind: 'line', color: 'text-brand-bar' },
  relationship: { kind: 'point', color: 'text-brand-point' },
  'small-multiples': { kind: 'split-bars', color: 'text-brand-area' },
  record: { kind: 'column', color: 'text-brand-arc' },
};

/** Existing thumbnail shapes with neutral context and a single colored series. */
function SampleDrawing({ id, title }: { id: string; title: string }) {
  const clip = useId();
  const { kind, color } = DRAWINGS[id] ?? DRAWINGS.line;
  return (
    <span role="img" aria-label={`${title} preview`} className="block w-full bg-panel p-3">
      <svg
        viewBox="0 0 88 56"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
        className="h-18 w-full"
      >
        <defs>
          <clipPath id={clip}>
            <rect
              x={kind === 'point' ? 48 : 0}
              y="0"
              width="88"
              height={kind === 'bar' ? 19 : 56}
            />
          </clipPath>
        </defs>
        <g
          className="text-line-control"
          transform={kind === 'area' ? 'translate(0 -8)' : undefined}
        >
          <ChartThumbnail kind={kind} />
        </g>
        {kind === 'line' && (
          <g className="text-line-control" transform="translate(0 5)">
            <ChartThumbnail kind={kind} />
          </g>
        )}
        <g
          className={color}
          clipPath={`url(#${clip})`}
          transform={kind === 'line' ? 'translate(0 -6)' : undefined}
        >
          <ChartThumbnail kind={kind} />
        </g>
      </svg>
    </span>
  );
}

/** The reference samples in reading order, opening a fresh project on press. */
export function SampleTiles({ pending, heading, caption, only, onChoose }: SampleTilesProps) {
  const id = useId();
  const samples = only
    ? only.flatMap((sample) => referencePatterns.find((pattern) => pattern.id === sample) ?? [])
    : referencePatterns;
  return (
    <section aria-labelledby={id} className="grid gap-4">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-line-strong pb-2">
        <h2 id={id} className="type-body-strong">
          {heading}
        </h2>
        {caption && <p className="type-caption text-muted">{caption}</p>}
      </div>
      <ul
        aria-label={heading}
        className={`grid grid-cols-2 sm:grid-cols-4 ${only ? 'gap-4' : 'gap-6'}`}
      >
        {samples.map(({ id, title, description, spec }) => (
          <li key={id} className="min-w-0">
            <Button
              aria-label={title}
              isDisabled={pending}
              onPress={() => onChoose(() => newProject(spec))}
              className={`grid w-full cursor-pointer gap-2 text-left transition-chrome data-hovered:bg-panel data-focus-visible:focus-ring data-disabled:cursor-not-allowed data-disabled:text-muted ${only ? 'h-full content-start border border-line data-hovered:border-line-strong' : ''}`}
            >
              <SampleDrawing id={id} title={title} />
              <span className={`grid gap-1 ${only ? 'px-3 pb-3' : ''}`}>
                <span className={`type-body-strong ${pending ? 'text-muted' : 'text-ink'}`}>
                  {title}
                </span>
                <span className="type-caption text-muted">{description}</span>
              </span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
