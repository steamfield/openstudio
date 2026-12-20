/** Status and feedback primitives with interactive chart-tile specimens. */

import { resolveTheme } from '@opendata-ai/openchart-core';
import { chartTypeDef, GALLERY_GROUPS } from '@openstudio/core/chart-types/registry';
import type { GalleryTypeId } from '@openstudio/core/chart-types/types';
import { useState } from 'react';
import { ChartThumbnail } from '../shared/ChartThumbnail';
import { ScaleHistogram } from '../steps/visualize/refine/map/ScaleHistogram';
import {
  Badge,
  Button,
  CodeBlock,
  ColorChips,
  Dropzone,
  GridList,
  Loading,
  Meter,
  MultiSelect,
  Notice,
  PalettePicker,
  Skeleton,
  Tile,
  TileGrid,
  Tooltip,
  Working,
} from '../ui';
import { Echo, SpecimenSection } from './SpecimenSection';

const embed = `<div data-openstudio="https://example.org/unemployment-rate/"></div>
<script async src="https://example.org/unemployment-rate/embed.js"></script>`;

const bars = (
  <svg viewBox="0 0 88 56" aria-hidden="true" fill="currentColor">
    <rect x="8" y="30" width="14" height="22" />
    <rect x="28" y="18" width="14" height="34" />
    <rect x="48" y="8" width="14" height="44" />
    <rect x="68" y="24" width="14" height="28" />
  </svg>
);
const columns = (
  <svg viewBox="0 0 88 56" aria-hidden="true" fill="currentColor">
    <rect x="8" y="8" width="44" height="10" />
    <rect x="8" y="23" width="64" height="10" />
    <rect x="8" y="38" width="30" height="10" />
  </svg>
);
const stacked = (
  <svg viewBox="0 0 88 56" aria-hidden="true" fill="currentColor">
    <rect x="10" y="20" width="16" height="32" />
    <rect x="36" y="12" width="16" height="40" />
    <rect x="62" y="26" width="16" height="26" />
  </svg>
);

/**
 * Notice, Badge, Tooltip, Tile, TileGrid, Dropzone, CodeBlock and the scale histogram in their
 * states.
 * @throws {Error} When a gallery group lists a type missing from the registry.
 */
export function StatusSpecimens() {
  const [chartType, setChartType] = useState('column');
  const [file, setFile] = useState('none');

  return (
    <>
      <SpecimenSection title="Notice">
        <Notice title="Charts save in this browser">
          Download the project to move it to another computer.
        </Notice>
        <Notice
          tone="warning"
          title="Rate is read as text"
          actions={<Button>Read as number</Button>}
        >
          9 of 10 values look like numbers. Row 6 holds 8.1*.
        </Notice>
        <Notice
          tone="danger"
          title="The chart could not be drawn"
          actions={<Button>Undo last change</Button>}
        >
          The chart engine stopped after your last change. Your data is unchanged.
        </Notice>
      </SpecimenSection>

      <SpecimenSection title="Meter">
        {[0, 37, 100].map((value) => (
          <div key={value} className="grid gap-2">
            <p>{value}% used</p>
            <Meter label={`${value}% used`} value={value} />
          </div>
        ))}
      </SpecimenSection>

      <SpecimenSection title="Badge">
        <div className="flex flex-wrap gap-4">
          <Badge>Draft</Badge>
          <Badge tone="done">Saved</Badge>
          <Badge tone="warning">Unpublished changes</Badge>
          <Badge tone="danger">Not saved</Badge>
        </div>
      </SpecimenSection>

      <SpecimenSection title="Tooltip">
        <div>
          <Tooltip content="More actions">
            <Button variant="ghost" icon="overflow" aria-label="More actions" />
          </Tooltip>
        </div>
      </SpecimenSection>

      <SpecimenSection title="Tile">
        <div className="grid grid-cols-3 gap-2">
          <Tile
            name="Bar"
            thumbnail={columns}
            isSelected={chartType === 'bar'}
            onPress={() => setChartType('bar')}
          />
          <Tile
            name="Column"
            hint="Suggested"
            thumbnail={bars}
            isSelected={chartType === 'column'}
            onPress={() => setChartType('column')}
          />
          <Tile
            name="Stacked column"
            thumbnail={stacked}
            disabledReason="Needs two value columns"
          />
        </div>
        <Echo name="Chart type" value={chartType} />
      </SpecimenSection>

      <GridListSpecimen />
      <TileGridSpecimen />
      <MultiSelectSpecimen />
      <PalettePickerSpecimen />
      <SpecimenSection title="ColorChips">
        <ColorChips colors={resolveTheme().colors.categorical} />
      </SpecimenSection>

      <SpecimenSection title="Dropzone">
        <Dropzone
          title="Paste a table or drop a file"
          accept={[
            '.csv',
            '.tsv',
            '.json',
            'text/csv',
            'text/tab-separated-values',
            'application/json',
          ]}
          onFile={(chosen) => setFile(chosen.name)}
        >
          CSV, TSV or JSON data, up to 5 MB.
        </Dropzone>
        <Echo name="File" value={file} />
      </SpecimenSection>

      <SpecimenSection title="CodeBlock">
        <CodeBlock title="Embed code" code={embed} language="xml" />
      </SpecimenSection>
      {/* Keep these noninteractive samples after the keyboard specimens. */}
      <SpecimenSection title="Working indicator">
        <Working label="Searching public data" />
        <Working label="Checking the data" live={false} />
      </SpecimenSection>

      <SpecimenSection title="Skeleton">
        <Working label="Loading search results" />
        <div className="grid gap-2">
          <Skeleton className="h-5 w-3/5" />
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      </SpecimenSection>
      <SpecimenSection title="Loading">
        <Loading label="Opening theme" />
        <Loading label="Loading assistant" layout="text" />
        <Loading label="Reading settings" layout="settings" />
        <Loading label="Searching charts and projects" layout="list" />
        <Loading label="Loading members and invitations" layout="table" />
        <Loading label="Loading thumbnails" layout="tiles" />
      </SpecimenSection>
      <ScaleHistogramSpecimen />
    </>
  );
}

/** Shows the named palette strips with a selection echo. */
function PalettePickerSpecimen() {
  const [palette, setPalette] = useState('theme');
  return (
    <SpecimenSection title="Palette picker">
      <PalettePicker
        label="Palette"
        value={palette}
        onChange={setPalette}
        options={[
          {
            id: 'theme',
            name: 'Theme',
            colors: resolveTheme().colors.categorical,
          },
          { id: 'blue', name: 'Blues', colors: resolveTheme().colors.sequential.blue },
        ]}
      />
      <Echo name="Palette" value={palette} />
    </SpecimenSection>
  );
}

/** Shows five Values choices with three checked and a live selection echo. */
function MultiSelectSpecimen() {
  const companies = ['Apple', 'Microsoft', 'Alphabet', 'Amazon', 'Meta'];
  const [selected, setSelected] = useState(companies.slice(0, 3));
  return (
    <SpecimenSection title="MultiSelect">
      <MultiSelect
        label="Values"
        options={companies.map((name) => ({ id: name, name }))}
        selected={selected}
        onChange={setSelected}
        description="Choose several columns to draw one series for each."
      />
      <Echo name="Values" value={selected.join(', ') || 'none'} />
    </SpecimenSection>
  );
}

/** Shows all gallery groups with one selected tile and a focusable refusal. */
function TileGridSpecimen() {
  const [selected, setSelected] = useState<GalleryTypeId>('column');
  return (
    <SpecimenSection title="Tile grid">
      {GALLERY_GROUPS.map((group) => (
        <div key={group.name} className="grid gap-2">
          <h3 className="type-label-strong">{group.name}</h3>
          <TileGrid<GalleryTypeId>
            label={group.name}
            tiles={group.types.map((id) => {
              const definition = chartTypeDef(id);
              if (!definition) throw new Error(`Gallery type ${id} is missing from the registry.`);
              return {
                id,
                name: definition.name,
                thumbnail: <ChartThumbnail kind={id} colored />,
                disabledReason: id === 'point' ? 'Needs two numeric columns' : undefined,
              };
            })}
            selected={selected}
            onSelect={setSelected}
          />
        </div>
      ))}
      <Echo name="Gallery chart type" value={selected} />
    </SpecimenSection>
  );
}

/** A selectable list with row actions. */
function GridListSpecimen() {
  const [selected, setSelected] = useState('clarity');
  const [action, setAction] = useState('none');
  return (
    <SpecimenSection title="GridList">
      <GridList
        label="Themes"
        items={[
          { id: 'clarity', name: 'Clarity' },
          { id: 'wire', name: 'Wire' },
        ]}
        selectedKey={selected}
        onSelectionChange={setSelected}
        renderRow={(item) => item.name}
        rowMenu={(item) => [{ label: 'Edit theme', onAction: () => setAction(item.name) }]}
      />
      <Echo name="Theme" value={selected} />
      <Echo name="Edit theme" value={action} />
    </SpecimenSection>
  );
}

/** Twelve bins of a map's values counted 2 to 7 places each. */
const HISTOGRAM_BINS = [2, 4, 5, 7, 6, 5, 4, 4, 3, 3, 2, 5].map((count, index) => ({
  lower: 1.8 + index * 0.3,
  upper: 2.1 + index * 0.3,
  count,
}));

/** The scale histogram stepped at three breaks, centered on a midpoint, and with no values. */
function ScaleHistogramSpecimen() {
  return (
    <SpecimenSection title="Scale histogram">
      <ScaleHistogram
        bins={HISTOGRAM_BINS}
        breaks={[3, 4, 5]}
        sentences={['Places per step: 17, 13, 14, 6.', 'Under 3: 17 places. 5 and up: 6 places.']}
      />
      <ScaleHistogram
        bins={HISTOGRAM_BINS}
        breaks={[]}
        midpoint={4}
        sentences={['The dashed line is the midpoint: 30 places below 4, 20 at or above.']}
      />
      <ScaleHistogram
        bins={[]}
        breaks={[]}
        sentences={['No place has a Rate value, so the map has nothing to color.']}
      />
    </SpecimenSection>
  );
}
