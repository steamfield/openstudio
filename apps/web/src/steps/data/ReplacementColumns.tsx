/** Match columns and review the result of the same operation that will commit the import. */

import type { ImportedData } from '@openstudio/core/document';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { StudioProject } from '@openstudio/core/project';
import { cellText } from '@openstudio/core/reading/cells';
import { numberText, PLAIN_NUMBER } from '@openstudio/core/reading/numbers';
import { replacementTargets } from '@openstudio/core/replace-source';
import {
  headingChange,
  type ReplacementInput,
  reviewReplacement,
} from '@openstudio/core/replacement-review';
import { useMemo, useState } from 'react';
import { applyWithBoundaries, OPERATION_CONTEXT } from '../../editor/commands/run-operation';
import { Checkbox, Field, Notice, RadioGroup, Select } from '../../ui';

interface Choices {
  mapping: Record<string, string>;
  keepExtra: string[];
  headings: Map<string, 'keep' | 'rename'>;
}
const INITIAL: Choices = { mapping: {}, keepExtra: [], headings: new Map() };

/** Run on the editor's snapshot without dispatching, saving or creating an undo entry. */
function preview(project: StudioProject, imported: ImportedData, choices: Choices) {
  const { mapping, keepExtra, headings } = choices;
  const { paired, repairs } = replacementTargets(project, imported, mapping);
  const fields = [...paired, ...repairs];
  const used = new Set(fields.map(([, column]) => column));
  const extras = paired.length ? Object.keys(imported.fields).filter((key) => !used.has(key)) : [];
  const aliases = fields.filter(([field, column]) => column && field !== column);
  const undecided = aliases.some(
    ([field, column]) => headingChange(field, column) && !headings.has(field),
  );
  const input: ReplacementInput = {
    imported,
    mapping,
    keepExtra,
    renameMapped: aliases
      .filter(([field]) => headings.get(field) === 'rename')
      .map(([field]) => field),
  };
  const result = applyWithBoundaries(project, () =>
    applyOperation(project, { name: 'data.replaceData', input }, OPERATION_CONTEXT),
  );
  if (!result.ok && result.reason === 'unexpected')
    console.error('Could not preview the replacement.', result.cause);
  const review = result.ok ? reviewReplacement(project, result.project, input, 'editor') : null;
  return {
    fields,
    aliases,
    extras,
    input,
    ready: result.ok && !undecided,
    review,
    error: result.ok ? null : result.message,
  };
}

/** The first rows of a mapped column beside a label from the same incoming table. */
function Sample({ imported, column }: { imported: ImportedData; column: string }) {
  const label = Object.keys(imported.fields).find(
    (key) => key !== column && imported.fields[key] === 'text',
  );
  const keys = label ? [label, column] : [column];
  return (
    <table aria-label={`Sample from ${column}`} className="type-data w-full table-fixed text-left">
      <thead>
        <tr>
          {keys.map((key) => (
            <th scope="col" key={key} className="type-label text-muted">
              {key}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {imported.rows.slice(0, 3).map((row) => (
          <tr key={String(row[imported.key])}>
            {keys.map((key) => {
              const format = imported.columns?.[key]?.format;
              const value = row[key];
              const display =
                typeof value === 'number' && (!format || format.type === 'number')
                  ? numberText(value, {
                      ...(format?.number ?? PLAIN_NUMBER),
                      group: format?.number.group || (format?.number.decimal === ',' ? '.' : ','),
                    })
                  : cellText(value, format);
              return <td key={key}>{display}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The decisions that still apply to `imported`: those about a column it has. */
function applicable({ mapping, keepExtra, headings }: Choices, imported: ImportedData): Choices {
  const has = (column: string) => Object.hasOwn(imported.fields, column);
  const kept = Object.entries(mapping).filter(([, column]) => has(column));
  const matched = new Set(kept.map(([field]) => field));
  return {
    mapping: Object.fromEntries(kept),
    keepExtra: keepExtra.filter(has),
    headings: new Map(
      [...headings].filter(([field]) => matched.has(field) || !Object.hasOwn(mapping, field)),
    ),
  };
}

/**
 * Holds the author's column decisions for the chart being replaced. Correcting the pasted text
 * keeps each decision whose column is still there, and brings one back when its heading returns.
 * Another chart, or an emptied source, starts over.
 */
export function useReplacement(
  project: StudioProject,
  imported: ImportedData | undefined,
  hasSource: boolean,
) {
  const [draft, setDraft] = useState<{
    project: StudioProject;
    choices: Choices;
  }>();
  const current = draft && draft.project === project && hasSource;
  if (draft && !current) setDraft(undefined);
  const held = current ? draft.choices : INITIAL;
  const choices = useMemo(() => (imported ? applicable(held, imported) : held), [held, imported]);
  const candidate = useMemo(
    () => imported && preview(project, imported, choices),
    [project, imported, choices],
  );
  if (!candidate || !imported) return null;
  const { input, ready, error, review } = candidate;
  const update = (change: Partial<Choices>) =>
    setDraft({ project, choices: { ...choices, ...change } });
  return {
    input,
    ready,
    error,
    controls: <ReplacementColumns candidate={candidate} choices={choices} update={update} />,
    effects: review && (
      <Notice tone={review.codes.length ? 'warning' : 'info'} title="Replacement preview">
        <ul aria-label="Replacement preview" className="grid gap-2">
          {[...new Set(review.lines)].map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Notice>
    ),
  };
}

function ReplacementColumns({
  candidate,
  choices,
  update,
}: {
  candidate: ReturnType<typeof preview>;
  choices: Choices;
  update(change: Partial<Choices>): void;
}) {
  const {
    fields,
    aliases,
    extras,
    input: { imported },
  } = candidate;
  const { mapping, keepExtra, headings } = choices;
  const options = Object.keys(imported.fields).map((column) => ({ value: column, label: column }));
  if (!fields.length)
    return (
      <p className="type-body">Incoming columns: {Object.keys(imported.fields).join(', ')}.</p>
    );

  function mapColumn(field: string, column: string) {
    const next = new Map(headings);
    next.delete(field);
    update({
      mapping: { ...mapping, [field]: column },
      headings: next,
      keepExtra: keepExtra.filter((key) => key !== column),
    });
  }

  return (
    <div className="grid min-w-0 content-start gap-3">
      <fieldset className="grid min-w-0 gap-2">
        <legend className="type-label-strong text-ink">Match replacement columns</legend>
        <p className="type-body">
          Match each existing field to an incoming column. The recipe runs on the new rows.
        </p>
        {fields.map(([field, chosen]) => (
          <Field key={field} label={field}>
            <Select
              label={field}
              options={options}
              value={chosen || null}
              placeholder="Choose replacement column"
              onChange={(column) => mapColumn(field, column)}
            />
          </Field>
        ))}
        {aliases.map(([field, column]) => {
          const required = headingChange(field, column);
          return (
            <div key={field} className="grid min-w-0 gap-1 border-t border-line pt-2">
              <p className="type-body-strong text-ink">{`Use ${column} for ${field}`}</p>
              <Sample imported={imported} column={column} />
              {required && <p className="type-body">The {required} changed. Choose a heading.</p>}
              <RadioGroup
                label={`Heading for ${field}`}
                value={headings.get(field) ?? (required ? '' : 'keep')}
                options={[
                  { value: 'keep', label: `Keep ${field}` },
                  { value: 'rename', label: `Rename to ${column}` },
                ]}
                onChange={(value) => {
                  if (value) update({ headings: new Map(headings).set(field, value) });
                }}
              />
            </div>
          );
        })}
      </fieldset>
      {extras.length > 0 && (
        <fieldset className="grid min-w-0 gap-1 border-t border-line">
          <legend className="type-label-strong text-ink">Extra columns</legend>
          {extras.map((column) => (
            <Checkbox
              key={column}
              label={`Keep ${column} in Data`}
              value={keepExtra.includes(column)}
              onChange={(keep) =>
                update({
                  keepExtra: keep
                    ? [...keepExtra, column]
                    : keepExtra.filter((key) => key !== column),
                })
              }
            />
          ))}
        </fieldset>
      )}
    </div>
  );
}
