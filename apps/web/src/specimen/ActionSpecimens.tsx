import { useState } from 'react';
import {
  Button,
  Disclosure,
  Field,
  Section,
  Segmented,
  Splitter,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  TextField,
} from '../ui';
import { Echo, SpecimenSection } from './SpecimenSection';

const widths = [
  { value: 'phone', label: 'Phone' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'desktop', label: 'Desktop' },
] as const;

const tabs = [
  { id: 'chart-type', label: 'Chart type' },
  { id: 'refine', label: 'Refine' },
  { id: 'annotate', label: 'Annotate' },
  { id: 'layout', label: 'Layout' },
] as const;

/** Button, Segmented, Tabs, Section, Field, Disclosure and Splitter in their states. @throws Never. */
export function ActionSpecimens() {
  const [press, setPress] = useState({ name: 'none', count: 0 });
  const pressed = (name: string) => () =>
    setPress((last) => ({ name, count: last.name === name ? last.count + 1 : 1 }));
  const [width, setWidth] = useState<(typeof widths)[number]['value']>('desktop');
  const [tab, setTab] = useState<(typeof tabs)[number]['id']>('refine');
  const [headline, setHeadline] = useState('Unemployment fell to 3.6%');
  const [format, setFormat] = useState('0.0%%');
  const [panelWidth, setPanelWidth] = useState(160);

  return (
    <>
      <SpecimenSection title="Button">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onPress={pressed('Publish')}>
            Publish
          </Button>
          <Button onPress={pressed('Export')}>Export</Button>
          <Button variant="ghost" onPress={pressed('Replay')}>
            Replay
          </Button>
          <Button variant="text" onPress={pressed('Write a custom format')}>
            Write a custom format
          </Button>
          <Button variant="text" aria-current="true" onPress={pressed('Current change')}>
            Set the title
          </Button>
          <Button isDisabled onPress={pressed('Delete chart')}>
            Delete chart
          </Button>
          <Button variant="ghost" icon="undo" aria-label="Undo" onPress={pressed('Undo')} />
          <Button variant="ghost" href="#/specimen">
            Open library
          </Button>
        </div>
        <Echo name="Last press" value={press.count ? `${press.name} ${press.count}` : 'none'} />
      </SpecimenSection>

      <SpecimenSection title="Segmented">
        <Segmented label="Preview width" options={widths} value={width} onChange={setWidth} />
        <Field label="Equal segments" layout="stack">
          <Segmented
            label="Equal preview widths"
            options={widths}
            value={width}
            onChange={setWidth}
            fullWidth
          />
        </Field>
        <Field label="Wrapping segments" layout="stack">
          <div className="w-40">
            <Segmented
              label="Wrapping preview widths"
              options={widths}
              value={width}
              onChange={setWidth}
              fullWidth
              wrap
            />
          </div>
        </Field>
        <Field label="Compact padding" layout="stack">
          <Segmented
            label="Compact preview widths"
            options={widths}
            value={width}
            onChange={setWidth}
            compact
          />
        </Field>
        <Echo name="Preview width" value={width} />
      </SpecimenSection>

      <SpecimenSection title="Tabs">
        <Tabs value={tab} onChange={setTab}>
          <TabList aria-label="Visualize">
            {tabs.map(({ id, label }) => (
              <Tab key={id} id={id}>
                {label}
              </Tab>
            ))}
          </TabList>
          {tabs.map(({ id, label }) => (
            <TabPanel key={id} id={id}>
              <p className="py-3 text-ink-2">The {label} panel.</p>
            </TabPanel>
          ))}
        </Tabs>
        <Echo name="Visualize tab" value={tab} />
      </SpecimenSection>

      <SpecimenSection title="Section">
        <Section title="Vertical axis">
          <p className="text-ink-2">Range, ticks and number format.</p>
        </Section>
        <Section title="Sorting" meta="Data order" defaultExpanded={false}>
          <p className="text-ink-2">Sort the bars by value or by name.</p>
        </Section>
      </SpecimenSection>

      <SpecimenSection title="Field">
        <Field label="Headline" help="Shown above the chart.">
          <TextField label="Headline" value={headline} onChange={setHeadline} />
        </Field>
        <Field
          label="Number format"
          layout="stack"
          error={format.includes('%%') ? 'Use one percent sign, as in 0.0%.' : undefined}
        >
          <TextField label="Number format" value={format} onChange={setFormat} isMono />
        </Field>
      </SpecimenSection>

      <SpecimenSection title="Disclosure">
        <Disclosure label="Details">“transforms[0].filter” has 2 tests (gt, lt).</Disclosure>
      </SpecimenSection>

      <SpecimenSection title="Splitter">
        <div
          className="grid h-24 border border-line"
          style={{ gridTemplateColumns: `${panelWidth}px 1fr` }}
        >
          <div
            className="border-r border-line-strong bg-panel"
            style={{ gridColumn: 1, gridRow: 1 }}
          />
          <Splitter
            label="Resize panel"
            value={panelWidth}
            min={120}
            max={240}
            direction={1}
            edge="right"
            column={1}
            row={1}
            onChange={setPanelWidth}
            onCommit={setPanelWidth}
            onReset={() => setPanelWidth(160)}
          />
        </div>
        <Echo name="Panel width" value={String(panelWidth)} />
      </SpecimenSection>
    </>
  );
}
