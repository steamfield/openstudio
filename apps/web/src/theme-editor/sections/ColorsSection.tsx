import { resolveTheme } from '@opendata-ai/openchart-core';
import { useMemo, useState } from 'react';
import {
  Button,
  ColorField,
  type ColorFieldProps,
  Dialog,
  Field,
  ReorderList,
  Section,
  TextArea,
} from '../../ui';
import type { ThemeSectionProps } from './types';
export function ColorsSection({ theme, disabled, onChange }: ThemeSectionProps) {
  const resolved = resolveTheme(theme.config);
  const colorConfig = Array.isArray(theme.config.colors)
    ? { categorical: theme.config.colors }
    : theme.config.colors;
  const palette = colorConfig?.categorical ?? resolved.colors.categorical;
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
    <Section title="Colors" meta={`${palette.length} categorical`}>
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
          <>
            <span className="type-data text-muted">{item.index + 1}</span>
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
          </>
        )}
      </ReorderList>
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
      <Field label="Dark variant">
        <span className="type-body text-ink-2">Made from these colors</span>
      </Field>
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
