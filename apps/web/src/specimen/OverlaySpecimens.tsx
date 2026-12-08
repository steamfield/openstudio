import { useState } from 'react';
import {
  Button,
  Combobox,
  Dialog,
  HoverCard,
  Menu,
  Popover,
  Select,
  type SelectOption,
} from '../ui';
import { Echo, SpecimenSection } from './SpecimenSection';

type Column = 'year' | 'rate' | 'note' | 'region' | 'custom';

const columns: readonly SelectOption<Column>[] = [
  { value: 'year', label: 'Year', icon: 'calendar-blank' },
  { value: 'rate', label: 'Rate', icon: 'hash', meta: '3.6 to 8.1' },
  { value: 'note', label: 'Note', icon: 'text-t' },
  { value: 'region', label: 'Region', icon: 'text-t' },
  { value: 'custom', label: 'Custom order (retained)', isDisabled: true },
];

/** Select, Combobox, Menu, Popover, HoverCard and Dialog in their states. */
export function OverlaySpecimens() {
  const [measure, setMeasure] = useState<Column | null>(null);
  const [found, setFound] = useState<Column | null>(null);
  const [action, setAction] = useState('none');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const act = (name: string) => () => setAction(name);

  return (
    <>
      <SpecimenSection title="Select">
        <Select
          label="Measure"
          options={columns}
          value={measure}
          onChange={setMeasure}
          placeholder="Choose a field"
        />
        <Select label="Category" options={columns} value="year" onChange={() => {}} isDisabled />
        <Echo name="Measure" value={measure ?? 'none'} />
      </SpecimenSection>

      <SpecimenSection title="Combobox">
        <Combobox
          label="Find a column"
          options={columns}
          value={found}
          onChange={setFound}
          placeholder="Column name"
        />
        <Echo name="Found column" value={found ?? 'none'} />
      </SpecimenSection>

      <SpecimenSection title="Menu">
        <Menu
          label="Unemployment rate"
          header={
            <div>
              <p className="type-body-strong">Ada</p>
              <p className="type-caption text-muted">ada@example.org</p>
              <p className="type-caption text-muted">Admin of Metro Desk</p>
            </div>
          }
          trigger={
            <Button variant="ghost" aria-label="Unemployment rate, document menu">
              Unemployment rate
            </Button>
          }
          sections={[
            {
              id: 'document',
              items: [
                { id: 'duplicate', label: 'Duplicate', onAction: act('Duplicate') },
                {
                  id: 'download',
                  label: 'Download project',
                  meta: '.studio.json',
                  onAction: act('Download project'),
                },
              ],
            },
            {
              id: 'leave',
              title: 'Leave',
              items: [
                { id: 'library', label: 'Back to all charts', onAction: act('Back to all charts') },
                {
                  id: 'delete',
                  label: 'Delete chart',
                  isDanger: true,
                  onAction: act('Delete chart'),
                },
              ],
            },
          ]}
        />
        <Echo name="Menu action" value={action} />
      </SpecimenSection>

      <SpecimenSection title="Popover">
        <Popover label="About this chart" trigger={<Button>About this chart</Button>}>
          <p className="text-ink-2">Data from the Bureau of Labor Statistics, monthly.</p>
        </Popover>
        <Popover
          label="Chart actions"
          trigger={<Button>Chart actions</Button>}
          isOpen={popoverOpen}
          onOpenChange={setPopoverOpen}
        >
          <Button variant="ghost" onPress={() => setPopoverOpen(false)}>
            Download project
          </Button>
        </Popover>
        <Echo name="Chart actions" value={popoverOpen ? 'open' : 'closed'} />
      </SpecimenSection>

      <SpecimenSection title="HoverCard">
        <HoverCard
          content={
            <>
              <p className="type-label-strong">Number</p>
              <p className="text-ink-2">From 135000000 to 1463000000</p>
            </>
          }
        >
          <Button variant="ghost">population</Button>
        </HoverCard>
      </SpecimenSection>

      <SpecimenSection title="Dialog">
        <div>
          <Button onPress={() => setDialogOpen(true)}>Import data</Button>
        </div>
        <Dialog
          title="Start with your data"
          isOpen={dialogOpen}
          onOpenChange={setDialogOpen}
          actions={
            <>
              <Button onPress={() => setDialogOpen(false)}>Cancel</Button>
              <Button variant="primary" onPress={() => setDialogOpen(false)}>
                Preview your data
              </Button>
            </>
          }
        >
          <p>Paste a table or choose a file. Your data stays in this browser.</p>
        </Dialog>
        <Echo name="Dialog" value={dialogOpen ? 'open' : 'closed'} />
      </SpecimenSection>
    </>
  );
}
