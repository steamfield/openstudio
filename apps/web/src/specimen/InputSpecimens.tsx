import { useState } from 'react';
import {
  Checkbox,
  ColorField,
  NumberField,
  RadioGroup,
  ReorderList,
  Slider,
  Switch,
  TextArea,
  TextField,
} from '../ui';
import { Echo, SpecimenSection } from './SpecimenSection';

const importActions = [
  { value: 'new', label: 'Start a new document' },
  { value: 'replace', label: 'Replace data and keep this design' },
] as const;

const shown = (value: number | null) => (value === null ? 'empty' : String(value));

/** A row of the ReorderList specimen; a hidden row cannot be dragged and sits last. */
interface SpecimenColumn {
  name: string;
  hidden: boolean;
}

const specimenColumns: readonly SpecimenColumn[] = [
  { name: 'Ticker', hidden: false },
  { name: 'Company', hidden: false },
  { name: 'Price', hidden: false },
  { name: 'Region', hidden: true },
];

/** `items` with the one at `from` moved to `to`. */
function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** The text, number, choice, slider and color inputs and the reorder list, in their states. */
export function InputSpecimens() {
  const [title, setTitle] = useState('');
  const [password, setPassword] = useState('');
  const [notes, setNotes] = useState('');
  const [maximum, setMaximum] = useState<number | null>(9);
  const [ticks, setTicks] = useState<number | null>(3);
  const [separator, setSeparator] = useState(false);
  const [labels, setLabels] = useState(true);
  const [action, setAction] = useState<(typeof importActions)[number]['value']>('new');
  const [spacing, setSpacing] = useState(56);
  const [color, setColor] = useState('#8a8f98');
  const [columns, setColumns] = useState(specimenColumns);
  const [moves, setMoves] = useState<string[]>([]);
  const [chosen, setChosen] = useState('Price');
  const reorder = (from: number, to: number) => {
    setColumns((current) => moved(current, from, to));
    setMoves((current) => [...current, `${from} to ${to}`]);
  };

  return (
    <>
      <SpecimenSection title="TextField">
        <TextField label="Title" value={title} onChange={setTitle} placeholder="Name the chart" />
        <TextField label="Text after the number" value="%" onChange={() => {}} width="short" />
        <TextField label="Chart id" value="unemployment-rate" onChange={() => {}} isDisabled />
        <TextField
          label="Provider key"
          type="password"
          value={password}
          onChange={setPassword}
          placeholder="Paste a key"
        />
        <Echo name="Title" value={title} />
      </SpecimenSection>

      <SpecimenSection title="TextArea">
        <TextArea label="Notes" value={notes} onChange={setNotes} rows={3} />
        <Echo name="Notes" value={notes} />
      </SpecimenSection>

      <SpecimenSection title="NumberField">
        <NumberField label="Range maximum" value={maximum} onChange={setMaximum} unit="%" />
        <Echo name="Range maximum" value={shown(maximum)} />
        <NumberField
          label="Tick count"
          value={ticks}
          onChange={setTicks}
          minValue={1}
          maxValue={10}
          isRequired
        />
        <Echo name="Tick count" value={shown(ticks)} />
      </SpecimenSection>

      <SpecimenSection title="Checkbox">
        <Checkbox label="Thousands separator" value={separator} onChange={setSeparator} />
        <Checkbox label="Allow sorting" value onChange={() => {}} isDisabled />
        <Echo name="Thousands separator" value={separator ? 'on' : 'off'} />
      </SpecimenSection>

      <SpecimenSection title="Switch">
        <Switch label="Show value labels" value={labels} onChange={setLabels} />
        <Echo name="Show value labels" value={labels ? 'on' : 'off'} />
      </SpecimenSection>

      <SpecimenSection title="RadioGroup">
        <RadioGroup
          label="Import action"
          options={importActions}
          value={action}
          onChange={setAction}
        />
        <Echo name="Import action" value={action} />
      </SpecimenSection>

      <SpecimenSection title="Slider">
        <Slider
          label="Bar spacing"
          value={spacing}
          onChange={setSpacing}
          minValue={0}
          maxValue={80}
          unit="%"
        />
        <Echo name="Bar spacing" value={String(spacing)} />
      </SpecimenSection>

      <SpecimenSection title="ColorField">
        <ColorField label="Bar color" value={color} onChange={setColor} />
        <Echo name="Bar color" value={color} />
      </SpecimenSection>

      <SpecimenSection title="ReorderList">
        <ReorderList
          label="Columns"
          items={columns}
          getKey={(column) => column.name}
          isDraggable={(column) => !column.hidden}
          selectedKey={chosen}
          onSelect={(column) => setChosen(column.name)}
          onReorder={reorder}
        >
          {(column) => (
            <span className={column.hidden ? 'text-muted' : undefined}>{column.name}</span>
          )}
        </ReorderList>
        <Echo name="Column order" value={columns.map((column) => column.name).join(', ')} />
        <Echo name="Moves" value={moves.join('; ') || 'none'} />
        <Echo name="Chosen" value={chosen} />
      </SpecimenSection>
    </>
  );
}
