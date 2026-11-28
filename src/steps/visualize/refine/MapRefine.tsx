import type { EncodingChannel, GeoMapSpec } from '@opendata-ai/openchart-core';
import { type JSX, useMemo } from 'react';
import { fieldChannel, visibleFields } from '../../../core/composition';
import { Checkbox, Field, Section, Select } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';
import { fieldOptions, fromOption, toOption } from '../../field-options';
import { NumberFormatSelect } from './NumberFormatSelect';
import { joinReport, MAP_PALETTE_OPTIONS } from './table-map-options';

/** Props for {@link MapRefine}. */
export interface MapRefineProps {
  /** The map being refined. */
  spec: GeoMapSpec;
  /** Commits the edited map as one undoable change. */
  onChange(spec: GeoMapSpec): void;
}

/** Map field mappings, appearance and reader controls, followed by the geographic join report. */
export function MapRefine({ spec, onChange }: MapRefineProps): JSX.Element {
  const fields = fieldOptions(spec.data, spec.fields, visibleFields(spec));
  const featureIdentifier = spec.geo.idField ?? 'id';
  const { color, key } = spec.encoding;
  const scheme = toOption(color?.scale?.scheme);
  const palettes = MAP_PALETTE_OPTIONS.some((option) => option.value === scheme)
    ? MAP_PALETTE_OPTIONS
    : [...MAP_PALETTE_OPTIONS, { value: scheme, label: scheme }];
  const setColor = (next: EncodingChannel) =>
    onChange({ ...spec, encoding: { ...spec.encoding, color: next } });
  const report = useMemo(() => joinReport(spec), [spec]);

  return (
    <Section title="Map data & appearance">
      <p className="type-caption text-muted">
        Use the map’s exact geographic identifiers. Resolve repeated places in Data with a filter or
        an explicit summary before publishing.
      </p>
      <Field label="Place identifier">
        <Select
          label="Place identifier"
          value={key?.field || null}
          options={fields}
          placeholder="Choose a field"
          onChange={(field) =>
            onChange({ ...spec, encoding: { ...spec.encoding, key: { field, type: 'nominal' } } })
          }
        />
      </Field>
      <Field label="Feature identifier">
        <DraftTextField
          label="Feature identifier"
          value={featureIdentifier}
          onCommit={(value) => {
            const idField = value.trim();
            if (idField && idField !== featureIdentifier)
              onChange({ ...spec, geo: { ...spec.geo, idField } });
          }}
        />
      </Field>
      <Field label="Map measure">
        <Select
          label="Map measure"
          value={color?.field || null}
          options={fields}
          placeholder="Choose a field"
          onChange={(field) => setColor(fieldChannel(spec, field, color))}
        />
      </Field>
      {color?.type === 'quantitative' && (
        <>
          <Field label="Number format">
            <NumberFormatSelect
              value={color.format}
              onChange={(format) => setColor({ ...color, format })}
            />
          </Field>
          <Field label="Map palette">
            <Select
              label="Map palette"
              value={scheme}
              options={palettes}
              onChange={(value) =>
                setColor({
                  ...color,
                  scale: { ...color.scale, scheme: fromOption(value), range: undefined },
                })
              }
            />
          </Field>
        </>
      )}
      <Checkbox
        label="Allow reader zoom & pan"
        value={!!spec.geo.zoom}
        onChange={(zoom) => onChange({ ...spec, geo: { ...spec.geo, zoom } })}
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
  );
}
