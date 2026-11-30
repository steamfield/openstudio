/** Authored tooltip columns with labels and display formats. */
import type { ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import { encodingFields } from '@openstudio/core/composition';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { namesText } from '@openstudio/core/replace-notice';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, Menu, Section } from '../../../ui';
import { DraftTextField } from '../../DraftTextField';

type TooltipField = { field: string; title?: string; format?: string };

function TooltipRow({
  channel,
  update,
  operation,
  remove,
}: {
  channel: EncodingChannel;
  update: (changes: Partial<TooltipField>) => void;
  operation: (changes: Partial<TooltipField>) => TypedOperationCall;
  remove: () => void;
}) {
  const { field, title, format } = channel;
  return (
    <div className="grid min-w-0 gap-1">
      <div className="flex min-w-0 items-center gap-2">
        <span className="type-label w-16 shrink-0 truncate text-ink-2">{field}</span>
        <DraftTextField
          label={`${field} label in the tooltip`}
          value={title ?? field}
          operation={(value) => operation({ title: value === field ? undefined : value })}
        />
        <div className="w-16 shrink-0">
          <DraftTextField
            label={`${field} format in the tooltip`}
            value={format ?? ''}
            isMono
            onCommit={(format) => update({ format })}
          />
        </div>
      </div>
      <div className="justify-self-end">
        <Button variant="text" aria-label={`Remove ${field} from the tooltip`} onPress={remove}>
          Remove
        </Button>
      </div>
    </div>
  );
}

function useTooltipFields(chart: ChartSpec) {
  const { apply } = useEditor();
  const tooltip = chart.encoding.tooltip;
  const channels = tooltip ? (Array.isArray(tooltip) ? tooltip : [tooltip]) : [];
  const fields = channels.map(({ field, title, format }) => ({ field, title, format }));
  const set = (fields: TooltipField[]) => apply({ name: 'tooltip.set', input: { fields } });
  const available = encodingFields(chart).filter(
    (field) => !fields.some((chosen) => chosen.field === field),
  );
  return { channels, fields, set, available };
}

function AddColumnMenu({ fields, set, available }: ReturnType<typeof useTooltipFields>) {
  return (
    <div>
      <Menu
        label="Add a column"
        trigger={
          <Button variant="text" isDisabled={!available.length}>
            Add a column
          </Button>
        }
        sections={[
          {
            id: 'columns',
            items: available.map((field) => ({
              id: field,
              label: field,
              onAction: () => set([...fields, { field }]),
            })),
          },
        ]}
      />
    </div>
  );
}

/** The tooltip's complete ordered field list. @throws Never. */
export function TooltipsSection({ chart }: { chart: ChartSpec }) {
  const tooltip = useTooltipFields(chart);
  const { channels, fields, set } = tooltip;
  return (
    <Section
      title="Tooltips"
      defaultExpanded={false}
      meta={fields.length ? namesText(fields.map(({ field }) => field)) : 'Default'}
    >
      <div className="type-caption flex gap-2 text-ink-2">
        <span className="w-16 shrink-0">Column</span>
        <span className="min-w-0 flex-1">Label</span>
        <span className="w-16 shrink-0">Format</span>
      </div>
      {channels.map((channel) => (
        <TooltipRow
          key={channel.field}
          channel={channel}
          operation={(changes) => ({
            name: 'tooltip.set',
            input: {
              fields: fields.map((field) =>
                field.field === channel.field ? { ...field, ...changes } : field,
              ),
            },
          })}
          update={(changes) =>
            set(
              fields.map((field) =>
                field.field === channel.field ? { ...field, ...changes } : field,
              ),
            )
          }
          remove={() => set(fields.filter(({ field }) => field !== channel.field))}
        />
      ))}
      <AddColumnMenu {...tooltip} />
      <p className="type-caption text-muted">
        Readers see these when they hover the published chart.
      </p>
    </Section>
  );
}
