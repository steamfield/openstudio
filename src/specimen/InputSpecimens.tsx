import { useState } from 'react';
import {
  Checkbox,
  ColorField,
  NumberField,
  RadioGroup,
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

/** The text, number, choice, slider and color inputs in their states. */
export function InputSpecimens() {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [maximum, setMaximum] = useState<number | null>(9);
  const [ticks, setTicks] = useState<number | null>(3);
  const [separator, setSeparator] = useState(false);
  const [labels, setLabels] = useState(true);
  const [action, setAction] = useState<(typeof importActions)[number]['value']>('new');
  const [spacing, setSpacing] = useState(56);
  const [color, setColor] = useState('#8a8f98');

  return (
    <>
      <SpecimenSection title="TextField">
        <TextField label="Title" value={title} onChange={setTitle} placeholder="Name the chart" />
        <TextField label="Text after the number" value="%" onChange={() => {}} width="short" />
        <TextField label="Chart id" value="unemployment-rate" onChange={() => {}} isDisabled />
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
    </>
  );
}
