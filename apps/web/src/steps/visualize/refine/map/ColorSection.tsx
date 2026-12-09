/**
 * Refine's Color section for a choropleth: the measure, the palette and the color scale over the
 * measure's histogram. Its state is read from the spec on every render (`readColorScale`), so Undo,
 * Redo and outside changes always show; only refused custom breaks are held while they are fixed.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { readColorScale } from '@openstudio/core/geography/color-scale';
import type { MapDataIssue } from '@openstudio/core/geography/data-checks';
import type { OperationName } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import { type JSX, useMemo } from 'react';
import { useEditor } from '../../../../editor/EditorProvider';
import { Button, Field, PalettePicker, Section, Select } from '../../../../ui';
import {
  categoryPalette,
  measureOptions,
  paletteOptions,
  schemeOf,
  THEME_PALETTE,
} from './color-options';
import { DataCheckNotice } from './DataCheckNotice';
import { ScaleControls } from './ScaleControls';
import { ScaleHistogram } from './ScaleHistogram';
import { measureValues } from './scale-reading';
import { categoriesSentence, noValuesSentence, scaleSummary } from './scale-wording';
import { type ColorEdits, useColorEdits } from './use-color-edits';
import { useMapData } from './use-map-data';

/** Props for {@link ColorSection}. */
export interface ColorSectionProps {
  /** The map's project, whose spec holds the measure and scale. */
  project: StudioProject;
  /** The operations the map type lists for this section. */
  operations: readonly OperationName[];
}

/** The distinct filled values of a text measure, which each take a color. */
function distinctValues(map: GeoMapSpec, field: string): number {
  const filled = map.data
    .map((row) => row[field])
    .filter((value) => value !== null && value !== undefined && String(value).trim() !== '');
  return new Set(filled.map(String)).size;
}

/** The palette select: the palettes for a number measure, or the theme's colors, disabled, for text. */
function PaletteField({
  map,
  numeric,
  edits,
}: {
  map: GeoMapSpec;
  numeric: boolean;
  edits: ColorEdits;
}) {
  const options = numeric ? paletteOptions(map) : [categoryPalette(map)];
  const field = map.encoding.color?.field;
  const categories = !numeric && field !== undefined && distinctValues(map, field) > 0;
  return (
    <Field
      label="Palette"
      help={categories ? 'Text values take the theme’s category colors.' : undefined}
    >
      <PalettePicker
        label="Palette"
        options={options}
        value={numeric ? (schemeOf(map) ?? THEME_PALETTE) : THEME_PALETTE}
        isDisabled={!numeric}
        onChange={(id) =>
          edits.change({
            name: 'map.setPalette',
            input: id === THEME_PALETTE ? {} : { scheme: id },
          })
        }
      />
    </Field>
  );
}

/** What sits under the palette: the scale controls, or why there is no scale. */
function ColorBody({
  map,
  issues,
  edits,
}: {
  map: GeoMapSpec;
  issues: readonly MapDataIssue[];
  edits: ColorEdits;
}) {
  const { navigate } = useEditor();
  const model = useMemo(() => readColorScale(map), [map]);
  const values = useMemo(() => measureValues(map), [map]);
  const field = map.encoding.color?.field ?? '';
  const textCheck = issues.find(({ code }) => code === 'value-is-text');
  if (textCheck) return <DataCheckNotice issue={textCheck} />;
  if (model && values.length > 0)
    return <ScaleControls map={map} model={model} values={values} issues={issues} edits={edits} />;
  const distinct = model ? 0 : distinctValues(map, field);
  if (distinct > 0)
    return <p className="type-caption text-muted">{categoriesSentence(field, distinct)}</p>;
  return (
    <>
      <ScaleHistogram bins={[]} breaks={[]} sentences={[noValuesSentence(field)]} />
      <div>
        <Button onPress={() => navigate({ name: 'data' })}>Go to Data</Button>
      </div>
    </>
  );
}

/** The head's summary: the scale, Categories for text, or No values when nothing is filled in. */
function summaryOf(map: GeoMapSpec, edits: ColorEdits): string {
  const field = map.encoding.color?.field;
  const model = readColorScale(map);
  const empty = model
    ? measureValues(map).length === 0
    : !field || distinctValues(map, field) === 0;
  return empty ? 'No values' : scaleSummary(model, edits.breakDraft !== undefined);
}

/**
 * The Value select (`map.setMeasure`), the Palette (`map.setPalette`), and the scale, Continuous
 * or Steps with its split, step count, breaks and midpoint (`map.setColorScale`), over the
 * measure's histogram.
 */
export function ColorSection({ project }: ColorSectionProps): JSX.Element {
  const map = mapOf(project.spec);
  const { issues } = useMapData(project);
  const edits = useColorEdits();
  if (!map) return <Section title="Color">{null}</Section>;
  const field = map.encoding.color?.field;
  const numeric = readColorScale(map) !== undefined;
  return (
    <Section title="Color" meta={summaryOf(map, edits)}>
      <Field label="Value">
        <Select
          label="Value"
          value={field ?? null}
          options={measureOptions(project, map)}
          placeholder="Choose a column"
          onChange={(next) => edits.change({ name: 'map.setMeasure', input: { field: next } })}
        />
      </Field>
      <PaletteField map={map} numeric={numeric} edits={edits} />
      <ColorBody map={map} issues={issues} edits={edits} />
      {edits.refusal && (
        <p role="alert" className="type-caption text-danger">
          {edits.refusal}
        </p>
      )}
    </Section>
  );
}
