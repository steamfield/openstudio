/**
 * Refine for a map made outside the map types (a `map` imported or authored as JSON): field
 * mappings, appearance and reader controls, and the live geographic join report.
 */

import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { visibleFields } from '@openstudio/core/composition';
import { type JSX, useMemo } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Checkbox, Field, Section, SectionMarkContext, Select } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';
import { fieldOptions, fromOption, toOption } from '../../field-options';
import { useChangeMark } from '../useChangeMark';
import { NumberFormatSelect } from './NumberFormatSelect';
import { joinReport, MAP_PALETTE_OPTIONS } from './table-map-options';

/** Props for {@link LegacyMapRefine}. */
export interface LegacyMapRefineProps {
  /** The map being refined. */
  spec: GeoMapSpec;
}

/** Map field mappings, appearance and reader controls, followed by the geographic join report. */
export function LegacyMapRefine({ spec }: LegacyMapRefineProps): JSX.Element {
  const { apply } = useEditor();
  const { section, mark } = useChangeMark();
  const fields = fieldOptions(spec.data, spec.fields, visibleFields(spec));
  const featureIdentifier = spec.geo.idField ?? 'id';
  const { color, key } = spec.encoding;
  const scheme = toOption(color?.scale?.scheme);
  const palettes = MAP_PALETTE_OPTIONS.some((option) => option.value === scheme)
    ? MAP_PALETTE_OPTIONS
    : [...MAP_PALETTE_OPTIONS, { value: scheme, label: scheme }];
  const report = useMemo(() => joinReport(spec), [spec]);

  return (
    <SectionMarkContext.Provider value={section === 'map' ? mark : null}>
      <Section title="Map data & appearance">
        <p className="type-caption text-muted">
          Use the map’s exact geographic identifiers. Resolve repeated places in Data with a filter
          or an explicit summary before publishing.
        </p>
        <Field label="Place identifier">
          <Select
            label="Place identifier"
            value={key?.field || null}
            options={fields}
            placeholder="Choose a field"
            onChange={(field) => apply({ name: 'map.setPlaceIdentifier', input: { field } })}
          />
        </Field>
        <Field label="Feature identifier">
          <DraftTextField
            label="Feature identifier"
            value={featureIdentifier}
            onCommit={(idField) => apply({ name: 'map.setFeatureIdentifier', input: { idField } })}
          />
        </Field>
        <Field label="Map measure">
          <Select
            label="Map measure"
            value={color?.field || null}
            options={fields}
            placeholder="Choose a field"
            onChange={(field) => apply({ name: 'map.setMeasure', input: { field } })}
          />
        </Field>
        {color?.type === 'quantitative' && (
          <>
            <Field label="Number format">
              <NumberFormatSelect
                spec={spec}
                field={color.field}
                value={color.format}
                onChange={(format) => apply({ name: 'map.setFormat', input: { format } })}
              />
            </Field>
            <Field label="Map palette">
              <Select
                label="Map palette"
                value={scheme}
                options={palettes}
                onChange={(value) =>
                  apply({ name: 'map.setPalette', input: { scheme: fromOption(value) } })
                }
              />
            </Field>
          </>
        )}
        <Checkbox
          label="Allow reader zoom & pan"
          value={!!spec.geo.zoom}
          onChange={(zoom) => apply({ name: 'map.setZoom', input: { zoom } })}
        />
        <section
          aria-label="Join report"
          className="type-caption grid gap-1 border-t border-line pt-2 text-muted"
        >
          <h3 className="type-label-strong text-ink">Join report</h3>
          {'error' in report ? (
            <p>{report.error}</p>
          ) : (
            <>
              <p>
                {report.rows} data rows · {report.features} geographic shapes
              </p>
              {report.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
              {report.warnings.length === 0 && <p>Every data key matched a feature.</p>}
            </>
          )}
        </section>
      </Section>
    </SectionMarkContext.Provider>
  );
}
