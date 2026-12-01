import {
  adaptTheme,
  resolveTheme,
  type ThemeConfig,
  type TokenValue,
} from '@opendata-ai/openchart-core';
import { paletteFlags } from '@openstudio/core/theme/checks';
import { useMemo, useRef, useState } from 'react';
import {
  Button,
  ColorField,
  type ColorFieldProps,
  Dialog,
  Field,
  PalettePicker,
  ReorderList,
  Section,
  Segmented,
  TextArea,
} from '../../ui';
import { PaletteChecks } from './PaletteChecks';
import type { ThemeSectionProps } from './types';
export function ColorsSection({ theme, disabled, onChange }: ThemeSectionProps) {
  const resolved = resolveTheme(theme.config);
  const colorConfig = Array.isArray(theme.config.colors)
    ? { categorical: theme.config.colors }
    : theme.config.colors;
  const palette = colorConfig?.categorical ?? resolved.colors.categorical;
  const flags = paletteFlags(theme.config.colors);
  const ramps = { ...resolved.colors.sequential, ...colorConfig?.sequential };
  const defaultRamp = resolved.colors.defaultSequential;
  const stops = ramps[defaultRamp] ?? [];
  const customDark = stops.some((stop) => typeof stop !== 'string');
  const darkStops = adaptTheme(resolved).colors.sequential[defaultRamp] ?? [];
  const origins = useRef({
    id: theme.id,
    ramps: new Map<string, { hadRamp: boolean; hadColors: boolean }>(),
  });
  if (origins.current.id !== theme.id) origins.current = { id: theme.id, ramps: new Map() };
  function changeRamp(next: TokenValue[] | undefined) {
    const sequential = { ...colorConfig?.sequential };
    if (next) sequential[defaultRamp] = next;
    else delete sequential[defaultRamp];
    const colors = { ...colorConfig };
    if (Object.keys(sequential).length) colors.sequential = sequential;
    else delete colors.sequential;
    const config: ThemeConfig = { ...theme.config, colors };
    if (!Object.keys(colors).length && origins.current.ramps.get(defaultRamp)?.hadColors === false)
      delete config.colors;
    onChange({ ...theme, config });
  }
  const defaultColors = { ...colorConfig };
  delete defaultColors.defaultSequential;
  const inheritedDefault = resolveTheme({ ...theme.config, colors: defaultColors }).colors
    .defaultSequential;
  const paletteKey = JSON.stringify(palette);
  const [rowState, setRowState] = useState<{ key: string; ids: string[] }>(() => ({
    key: paletteKey,
    ids: palette.map(() => crypto.randomUUID()),
  }));
  if (rowState.key !== paletteKey)
    setRowState({ key: paletteKey, ids: palette.map(() => crypto.randomUUID()) });
  const [paste, setPaste] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  function colors(categorical: typeof palette, ids: string[] = rowState.ids) {
    setRowState({
      key: JSON.stringify(categorical),
      ids: categorical.map((_, index) => ids[index] ?? crypto.randomUUID()),
    });
    onChange({
      ...theme,
      config: {
        ...theme.config,
        colors: { ...colorConfig, categorical, categoricalFill: undefined },
      },
    });
  }
  function pasteColors() {
    const tokens = text
      .trim()
      .split(/[\s,;]+/)
      .filter(Boolean);
    const invalid = tokens.find((token) => !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(token));
    if (invalid !== undefined) {
      setError(`“${invalid}” is not a hex color like #1d4e89.`);
      return;
    }
    if (tokens.length < 2 || tokens.length > 12) {
      setError('A palette needs 2 to 12 colors.');
      return;
    }
    colors(
      tokens.map((token) =>
        token.length === 4
          ? `#${token
              .slice(1)
              .split('')
              .map((c) => c + c)
              .join('')}`.toLowerCase()
          : token.toLowerCase(),
      ),
      [],
    );
    setPaste(false);
    setError(undefined);
  }
  return (
    <Section
      title="Colors"
      meta={`${palette.length} categorical${flags.length ? `, ${flags.length} flag${flags.length === 1 ? '' : 's'}` : ''}`}
    >
      {(
        [
          ['Background', 'background'],
          ['Text', 'text'],
          ['Grid lines', 'gridline'],
          ['Muted', 'muted'],
        ] as const
      ).map(([label, key]) => (
        <Field label={label} key={key}>
          <ThemeColorField
            label={label}
            value={resolved.colors[key]}
            isDisabled={disabled}
            onChange={(value) =>
              onChange({
                ...theme,
                config: { ...theme.config, colors: { ...colorConfig, [key]: value } },
              })
            }
          />
        </Field>
      ))}
      <div className="[&_[role=row]]:items-start">
        <ReorderList
          label="Categorical palette, in order"
          items={palette.map((color, index) => ({ color, index, id: rowState.ids[index] }))}
          getKey={(item) => item.id}
          getTextValue={(item) => `Color ${item.index + 1}`}
          getHandleLabel={(item) => `Move color ${item.index + 1}`}
          isDraggable={() => !disabled}
          onReorder={(from, to) => {
            const next = [...palette];
            const [color] = next.splice(from, 1);
            next.splice(to, 0, color);
            const ids = [...rowState.ids];
            const [id] = ids.splice(from, 1);
            ids.splice(to, 0, id);
            colors(next, ids);
          }}
        >
          {(item) => (
            <PaletteChecks
              index={item.index}
              flags={flags.filter((flag) => flag.index === item.index)}
            >
              <ThemeColorField
                label={`Color ${item.index + 1}`}
                value={typeof item.color === 'string' ? item.color : item.color.light}
                isDisabled={disabled}
                onChange={(value) =>
                  colors(palette.map((color, index) => (index === item.index ? value : color)))
                }
              />
              <Button
                variant="ghost"
                icon="close"
                aria-label={`Remove color ${item.index + 1}`}
                isDisabled={disabled || palette.length <= 2}
                onPress={() =>
                  colors(
                    palette.filter((_, index) => index !== item.index),
                    rowState.ids.filter((_, index) => index !== item.index),
                  )
                }
              />
            </PaletteChecks>
          )}
        </ReorderList>
      </div>
      <p className="type-caption text-muted">
        Drag a handle to reorder. With the keyboard: Enter, then the arrow keys, then Enter.
      </p>
      <div className="flex gap-3">
        <Button
          variant="text"
          isDisabled={disabled || palette.length >= 12}
          onPress={() => {
            const defaults = resolveTheme().colors.categorical;
            colors(
              palette.length === 0
                ? defaults.slice(0, 2)
                : [...palette, defaults[palette.length % defaults.length]],
            );
          }}
        >
          Add a color
        </Button>
        <Button
          variant="text"
          isDisabled={disabled}
          onPress={() => {
            setText('');
            setError(undefined);
            setPaste(true);
          }}
        >
          Paste hex values
        </Button>
      </div>
      <Field label="Categorical dark variant">
        <span className="type-body text-ink-2">Made from these colors</span>
      </Field>
      <Field label="Default ramp" layout="stack">
        <PalettePicker
          label="Default ramp"
          value={defaultRamp}
          isDisabled={disabled}
          options={Object.entries(ramps).map(([name, ramp]) => ({
            id: name,
            name,
            colors: ramp.map((stop) => (typeof stop === 'string' ? stop : stop.light)),
            meta: ramp.some((stop) => typeof stop !== 'string') ? 'Custom dark' : undefined,
          }))}
          onChange={(name) => {
            if (!Object.hasOwn(ramps, name)) return;
            const colors = { ...colorConfig };
            if (name === inheritedDefault) delete colors.defaultSequential;
            else colors.defaultSequential = name;
            const config: ThemeConfig = { ...theme.config, colors };
            if (!Object.keys(colors).length) delete config.colors;
            onChange({ ...theme, config });
          }}
        />
      </Field>
      <Field label="Sequential dark variant" layout="stack">
        <Segmented
          label="Sequential dark variant"
          value={customDark ? 'custom' : 'derived'}
          options={[
            { value: 'derived', label: 'Made from these colors' },
            { value: 'custom', label: 'Custom' },
          ]}
          isDisabled={disabled || stops.length === 0}
          wrap
          onChange={(mode) => {
            if (mode === 'custom')
              origins.current.ramps.set(defaultRamp, {
                hadRamp: Object.hasOwn(colorConfig?.sequential ?? {}, defaultRamp),
                hadColors: theme.config.colors !== undefined,
              });
            const hadRamp =
              origins.current.ramps.get(defaultRamp)?.hadRamp ??
              Object.hasOwn(colorConfig?.sequential ?? {}, defaultRamp);
            changeRamp(
              mode === 'derived' && !hadRamp
                ? undefined
                : stops.map((stop, index) => {
                    const light = typeof stop === 'string' ? stop : stop.light;
                    return mode === 'derived'
                      ? light
                      : { light, dark: typeof stop === 'string' ? darkStops[index] : stop.dark };
                  }),
            );
          }}
        />
      </Field>
      {customDark &&
        stops.map((stop, index) => (
          <Field label={`Dark stop ${index + 1}`} key={index}>
            <ThemeColorField
              label={`Dark stop ${index + 1}`}
              value={typeof stop === 'string' ? darkStops[index] : stop.dark}
              isDisabled={disabled}
              onChange={(dark) =>
                changeRamp(
                  stops.map((current, position) =>
                    position === index
                      ? { light: typeof current === 'string' ? current : current.light, dark }
                      : current,
                  ),
                )
              }
            />
          </Field>
        ))}
      <Dialog
        title="Paste hex values"
        isOpen={paste}
        onOpenChange={setPaste}
        actions={
          <>
            <Button onPress={() => setPaste(false)}>Cancel</Button>
            <Button variant="primary" onPress={pasteColors}>
              Use colors
            </Button>
          </>
        }
      >
        <Field label="Hex values" layout="stack" error={error}>
          <TextArea label="Hex values" value={text} onChange={setText} />
        </Field>
      </Dialog>
    </Section>
  );
}

/** Stored themes accept CSS colors; the hex control receives an RGB view without rewriting them. */
function ThemeColorField({ value, ...props }: ColorFieldProps) {
  const hex = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d');
    if (!context) return resolveTheme().colors.text;
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    const channels = context.getImageData(0, 0, 1, 1).data;
    return `#${Array.from(channels.slice(0, 3), (channel) => channel.toString(16).padStart(2, '0')).join('')}`;
  }, [value]);
  return <ColorField {...props} value={hex} />;
}
