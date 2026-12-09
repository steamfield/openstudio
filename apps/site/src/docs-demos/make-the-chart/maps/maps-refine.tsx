/**
 * A choropleth's Refine sections (GeographySection, MatchSection, ColorSection and ReadersSection
 * in apps/web), with the editor's words. Use Pennsylvania and the Scale control are live; the rest
 * shows what the editor has there and belongs to it.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { ReactNode } from 'react';
import { InertControl, SegmentedRow, SelectRow } from '../../../demo';
import { colorScale, matchCounts, PLACE, VALUE } from './maps-project';
import { MEANT, MISSPELLED } from './maps-script';

/** One inspector section: its head with a caret and a summary at the end, then its fields. */
function Section({
  title,
  meta,
  open = true,
  children,
}: {
  title: string;
  meta: string;
  open?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className="border-line border-t" aria-label={title}>
      <InertControl>
        {(props) => (
          <button
            {...props}
            type="button"
            className="walkthrough-section min-h-8 w-full"
            aria-expanded={open}
          >
            <svg aria-hidden="true" viewBox="0 0 256 256" className="size-icon" fill="currentColor">
              <path d={open ? 'm48 96 80 80 80-80Z' : 'm96 48 80 80-80 80Z'} />
            </svg>
            {title} <span className="text-caption text-muted ml-auto font-normal">{meta}</span>
          </button>
        )}
      </InertControl>
      {open ? <div className="grid gap-3 py-3">{children}</div> : null}
    </section>
  );
}

const noop = () => {};

function GeographyFields() {
  return (
    <>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-caption text-ink-2">Map of</span>
        <span className="text-ink">US states</span>
        <InertControl>
          {(props) => (
            <button {...props} type="button" className="demo-option">
              Change
            </button>
          )}
        </InertControl>
      </div>
      <p className="text-caption text-muted">
        Source: US Census Bureau cartographic boundaries, via us-atlas
      </p>
      <SelectRow
        label="Places"
        value={PLACE}
        options={[{ value: PLACE, label: PLACE }]}
        onChange={noop}
        inert
      />
    </>
  );
}

/** The place a row did not match, with its near match, its region list and Leave off. */
function NotMatched({ place, rows, onUse }: { place: string; rows: number; onUse?: () => void }) {
  return (
    <div className="grid gap-2">
      <p className="flex justify-between text-sm">
        {place}
        <span className="text-caption text-muted">{rows === 1 ? '1 row' : `${rows} rows`}</span>
      </p>
      {onUse ? (
        <button type="button" className="demo-option justify-self-start" onClick={onUse}>
          Use {MEANT.name}
        </button>
      ) : null}
      <div className="flex gap-2">
        <InertControl>
          {(props) => (
            <input
              {...props}
              role="combobox"
              aria-expanded="false"
              aria-label={`Region for ${place}`}
              placeholder="Choose a region"
              className="demo-input"
              readOnly
            />
          )}
        </InertControl>
        <InertControl>
          {(props) => (
            <button
              {...props}
              type="button"
              aria-label={`Leave ${place} off the map`}
              className="demo-option shrink-0"
            >
              Leave off
            </button>
          )}
        </InertControl>
      </div>
    </div>
  );
}

function MatchFields({ map, onUseMeant }: { map: GeoMapSpec; onUseMeant: () => void }) {
  const { places, matched, unmatched } = matchCounts(map);
  if (unmatched.length === 0) return <p className="text-sm">All {places} places matched.</p>;
  const rowsOf = (place: string) =>
    (map.data as Record<string, unknown>[]).filter((row) => row[PLACE] === place).length;
  return (
    <>
      <output className="grid gap-1 text-sm">
        <p className="font-semibold">
          {matched} of {places} places matched.
        </p>
        <p>The rest are gray on the map. Choose a region for each, or leave it off the map.</p>
      </output>
      <h4 className="border-line flex justify-between border-b pb-1 text-sm font-semibold">
        Not matched <span className="text-caption text-muted font-normal">{unmatched.length}</span>
      </h4>
      {unmatched.map((place) => (
        <NotMatched
          key={place}
          place={place}
          rows={rowsOf(place)}
          onUse={place === MISSPELLED ? onUseMeant : undefined}
        />
      ))}
    </>
  );
}

function ColorFields({
  mode,
  onMode,
}: {
  mode: 'continuous' | 'stepped';
  onMode: (mode: 'continuous' | 'stepped') => void;
}) {
  return (
    <>
      <SelectRow
        label="Value"
        value={VALUE}
        options={[{ value: VALUE, label: VALUE }]}
        onChange={noop}
        inert
      />
      <SelectRow
        label="Palette"
        value="theme"
        options={[{ value: 'theme', label: 'Theme' }]}
        onChange={noop}
        inert
      />
      <span className="text-caption text-ink-2" aria-hidden="true">
        Scale
      </span>
      <SegmentedRow
        legend="Scale"
        framed
        value={mode}
        options={[
          { value: 'continuous', label: 'Continuous' },
          { value: 'stepped', label: 'Steps' },
        ]}
        onChange={onMode}
      />
      {mode === 'stepped' ? (
        <>
          <span className="text-caption text-ink-2" aria-hidden="true">
            Split by
          </span>
          <SegmentedRow
            legend="Split by"
            framed
            value="quantile"
            options={[
              { value: 'equal', label: 'Equal ranges' },
              { value: 'quantile', label: 'Equal counts' },
              { value: 'custom', label: 'Custom' },
            ]}
            onChange={noop}
            inert
          />
          <label className="flex items-center justify-between gap-2 text-caption text-ink-2">
            Number of steps
            <input
              className="demo-input w-16 text-right"
              value="5"
              readOnly
              aria-disabled="true"
              title="Try this in the editor."
            />
          </label>
        </>
      ) : null}
    </>
  );
}

/**
 * The Refine tab of the choropleth `map`. `onUseMeant` runs the near match's assignment and
 * `onMode` the Scale control's change.
 */
export function MapRefine({
  map,
  onUseMeant,
  onMode,
}: {
  map: GeoMapSpec;
  onUseMeant: () => void;
  onMode: (mode: 'continuous' | 'stepped') => void;
}) {
  const { places, matched } = matchCounts(map);
  const scale = colorScale(map);
  return (
    <>
      <Section title="Geography" meta="US states">
        <GeographyFields />
      </Section>
      <Section title="Match" meta={`${matched} of ${places}`}>
        <MatchFields map={map} onUseMeant={onUseMeant} />
      </Section>
      <Section title="Color" meta={scale.summary}>
        <ColorFields mode={scale.mode} onMode={onMode} />
      </Section>
      <Section title="Readers" meta="Tooltips and legend" open={false} />
    </>
  );
}
