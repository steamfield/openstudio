import { MAX_THEME_FONTS } from '@openstudio/core/theme/files';
import type { ThemeFont } from '@openstudio/core/theme/types';
import { type RefObject, useEffect, useRef, useState } from 'react';
import type { ThemeStore } from '../../store/theme-types';
import { BUNDLED_CHART_FAMILIES } from '../../themes/fonts';
import { uploadFont } from '../../themes/theme-library';
import { Button, Checkbox, Dropzone, Field, Select, TextField } from '../../ui';
import { themeFailure } from '../theme-failure';
import type { ThemeSectionProps } from './types';

function fileFace(name: string) {
  const stem = name.replace(/\.[^.]+$/, '');
  const words = stem
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ');
  const family = words
    .replace(
      /\b(?:Regular|Semi\s?Bold|Extra\s?Bold|Bold|Italic|Variable|VF|Light|Medium|Thin|Black)\b/gi,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
  const weight = /variable|\bVF\b/i.test(words)
    ? '100 900'
    : /semi\s?bold/i.test(words)
      ? '600'
      : /extra\s?bold/i.test(words)
        ? '800'
        : /bold/i.test(words)
          ? '700'
          : /medium/i.test(words)
            ? '500'
            : /light/i.test(words)
              ? '300'
              : /thin/i.test(words)
                ? '100'
                : /black/i.test(words)
                  ? '900'
                  : '400';
  const style: 'normal' | 'italic' = /italic/i.test(words) ? 'italic' : 'normal';
  return { family, weight, style };
}
export function fontFamilyError(family: string): string | undefined {
  if (BUNDLED_CHART_FAMILIES.some((bundled) => bundled.toLowerCase() === family.toLowerCase()))
    return `“${family}” is a font OpenStudio already includes. Name the uploaded font differently.`;
  if (!/^[A-Za-z0-9_-](?:[A-Za-z0-9 _-]{0,62}[A-Za-z0-9_-])?$/.test(family))
    return 'Use 1 to 64 letters, numbers, spaces, underscores or hyphens, without leading or trailing spaces.';
  return undefined;
}
export function FontUpload({
  theme,
  disabled,
  onChange,
  store,
  attested,
  onAttestedChange,
  uploadEpoch,
}: ThemeSectionProps & {
  store: ThemeStore;
  attested: boolean;
  onAttestedChange(value: boolean): void;
  uploadEpoch: RefObject<number>;
}) {
  const [error, setError] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const files = useRef(new WeakMap<ThemeFont, { name: string; size: number }>());
  const latest = useRef(theme);
  latest.current = theme;
  const queue = useRef(Promise.resolve());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  function accept(incoming: File[]) {
    if (!attested) {
      setError('Tick “I may embed this font in published charts” to upload fonts.');
      return;
    }
    const epoch = uploadEpoch.current;
    const active = () => alive.current && uploadEpoch.current === epoch;
    queue.current = queue.current.then(async () => {
      if (!active()) return;
      setUploading(true);
      try {
        setError(undefined);
        for (const file of incoming) {
          if (!active()) return;
          const current = latest.current;
          if (current.fonts.length >= MAX_THEME_FONTS) {
            setError(
              'A theme can hold up to four font files. Remove a font before uploading another.',
            );
            return;
          }
          const face = fileFace(file.name);
          const invalid = fontFamilyError(face.family);
          if (invalid) {
            setError(invalid);
            return;
          }
          try {
            const assetId = await uploadFont(store, file);
            if (!active()) return;
            const font = { ...face, assetId };
            files.current.set(font, { name: file.name, size: file.size });
            const next = { ...latest.current, fonts: [...latest.current.fonts, font] };
            latest.current = next;
            onChange(next);
          } catch (cause) {
            const message = themeFailure(cause);
            if (active()) setError(`${file.name}: ${message}`);
            return;
          }
        }
      } finally {
        if (alive.current) setUploading(false);
      }
    });
  }
  return (
    <>
      {uploading && <output className="type-caption text-muted">Uploading fonts</output>}
      <p className="type-label text-ink-2">Uploaded fonts, {theme.fonts.length} of 4</p>
      {theme.fonts.map((font, index) => {
        const file = files.current.get(font);
        const name = file?.name ?? font.family;
        function update(next: typeof font) {
          if (file) files.current.set(next, file);
          const selected = theme.config.fonts?.family?.startsWith(`"${font.family}"`);
          onChange({
            ...theme,
            fonts: theme.fonts.map((face, i) => (i === index ? next : face)),
            ...(selected && font.family !== next.family && !fontFamilyError(next.family)
              ? {
                  config: {
                    ...theme.config,
                    fonts: {
                      ...theme.config.fonts,
                      family: `"${next.family}", "Inter Variable", Inter, sans-serif`,
                    },
                  },
                }
              : {}),
          });
        }
        return (
          <fieldset
            aria-label={name}
            key={`${index}-${font.assetId}`}
            className="grid gap-2 border-y border-line py-2"
          >
            <div className="flex items-center gap-2">
              <span className="type-data min-w-0 flex-1 truncate">{name}</span>
              {file && (
                <span className="type-caption text-muted">{Math.ceil(file.size / 1024)} KB</span>
              )}
              <Button
                variant="text"
                isDisabled={disabled}
                onPress={() => {
                  const fonts = theme.fonts.filter((_, i) => i !== index);
                  const stillUsed = fonts.some((face) => face.family === font.family);
                  const selected = theme.config.fonts?.family?.startsWith(`"${font.family}"`);
                  onChange({
                    ...theme,
                    fonts,
                    ...(selected && !stillUsed
                      ? {
                          config: {
                            ...theme.config,
                            fonts: {
                              ...theme.config.fonts,
                              family: '"Inter Variable", Inter, sans-serif',
                            },
                          },
                        }
                      : {}),
                  });
                }}
              >
                Remove
              </Button>
            </div>
            <Field label="Family" layout="stack" error={fontFamilyError(font.family)}>
              <TextField
                label={`Family for ${name}`}
                value={font.family}
                isDisabled={disabled}
                onChange={(family) => update({ ...font, family })}
              />
            </Field>
            <Field label="Weight">
              <Select
                label={`Weight for ${name}`}
                value={font.weight}
                isDisabled={disabled}
                options={[
                  ...Array.from({ length: 9 }, (_, i) => ({
                    value: String((i + 1) * 100),
                    label: String((i + 1) * 100),
                  })),
                  { value: '100 900', label: 'Variable, 100 to 900' },
                ]}
                onChange={(weight) => update({ ...font, weight })}
              />
            </Field>
            <Field label="Style">
              <Select
                label={`Style for ${name}`}
                value={font.style}
                isDisabled={disabled}
                options={[
                  { value: 'normal', label: 'Normal' },
                  { value: 'italic', label: 'Italic' },
                ]}
                onChange={(style) => update({ ...font, style })}
              />
            </Field>
          </fieldset>
        );
      })}
      {!disabled && (
        <>
          <Dropzone
            title="Drop WOFF2 files here"
            accept={['.woff2']}
            chooseLabel="Choose files"
            onFiles={accept}
            error={error}
          >
            Up to 2 MB per file and four files per theme.
          </Dropzone>
          <Checkbox
            label="I may embed this font in published charts"
            value={attested}
            onChange={onAttestedChange}
          />
          <p className="type-caption text-muted">
            Fonts ship inside every export and embed. Uploading needs this box ticked.
          </p>
        </>
      )}
    </>
  );
}
