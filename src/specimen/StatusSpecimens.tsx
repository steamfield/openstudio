import { useState } from 'react';
import { Badge, Button, CodeBlock, Dropzone, Notice, Tile, Tooltip } from '../ui';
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

/** Notice, Badge, Tooltip, Tile, Dropzone and CodeBlock in their states. */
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
        <CodeBlock title="Embed code" code={embed} />
      </SpecimenSection>
    </>
  );
}
