/** Prepares uploaded font faces and edits the theme's font families. */
import type { ThemeConfig } from '@opendata-ai/openchart-core';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { MAX_THEME_FONTS, themeFamilies } from '@openstudio/core/theme/files';
import type { StudioTheme, ThemeFont } from '@openstudio/core/theme/types';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { useChartStore } from '../../app/StoreProvider';
import { CHART_FONT_CHOICES, RESERVED_UPLOAD_FAMILIES } from '../../themes/fonts';
import { prepareFont } from '../../themes/theme-library';
import { Button, Checkbox, Dropzone, Field, Select, type SelectOption, TextField } from '../../ui';
import { themeFailure } from '../theme-failure';
import type { ThemeSectionProps } from './types';

function fileFace(name: string) {
  const stem = name.replace(/\.[^.]+$/, '');
  const words = stem
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ');
  const weights: readonly [RegExp, string][] = [
    [/\b(?:Variable|VF)\b/i, '100 900'],
    [/\b(?:Extra|Ultra)\s?Light\b/i, '200'],
    [/\bSemi\s?Bold\b/i, '600'],
    [/\b(?:Extra|Ultra)\s?Bold\b/i, '800'],
    [/\bBold\b/i, '700'],
    [/\bMedium\b/i, '500'],
    [/\bLight\b/i, '300'],
    [/\bThin\b/i, '100'],
    [/\bBlack\b/i, '900'],
  ];
  const family = weights
    .reduce((family, [word]) => family.replace(word, ''), words)
    .replace(/\b(?:Regular|Italic)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const weight = weights.find(([word]) => word.test(words))?.[1] ?? '400';
  const style: 'normal' | 'italic' = /\bItalic\b/i.test(words) ? 'italic' : 'normal';
  return { family, weight, style };
}
/** Explains an invalid or reserved uploaded family name. */
export function fontFamilyError(family: string): string | undefined {
  if (RESERVED_UPLOAD_FAMILIES.some((bundled) => bundled.toLowerCase() === family.toLowerCase()))
    return `“${family}” is a font OpenStudio already includes. Name the uploaded font differently.`;
  if (!/^[A-Za-z0-9_-](?:[A-Za-z0-9 _-]{0,62}[A-Za-z0-9_-])?$/.test(family))
    return 'Use 1 to 64 letters, numbers, spaces, underscores or hyphens, without leading or trailing spaces.';
  return undefined;
}

/** The bundled Font and Title font options, without any family the theme uploads its own faces for: that upload's option replaces it. */
export function bundledFontOptions(theme: StudioTheme): SelectOption<string>[] {
  const own = new Set(theme.fonts.map((font) => font.family.toLowerCase()));
  return CHART_FONT_CHOICES.filter(({ label }) => !own.has(label.toLowerCase())).map(
    ({ label, stack, kind }) => ({ value: stack, label, meta: kind }),
  );
}

/** Builds a font stack with the uploaded family and bundled fallbacks. */
export function uploadedStack(family: string): string {
  return `"${family}", "Inter Variable", Inter, sans-serif`;
}

function retargetFamily(config: ThemeConfig, previousFamily: string, nextFamily?: string) {
  function matches(stack: string | undefined) {
    return (
      themeFamilies({ fonts: { family: stack } })[0]?.toLowerCase() === previousFamily.toLowerCase()
    );
  }
  const next: ThemeConfig = { ...config };
  if (matches(config.fonts?.family))
    next.fonts = {
      ...config.fonts,
      family: nextFamily ? uploadedStack(nextFamily) : BUILT_IN_THEMES[0].config.fonts?.family,
    };
  if (config.chrome) {
    const chrome = { ...config.chrome };
    for (const key of ['eyebrow', 'title', 'subtitle', 'source', 'byline', 'footer'] as const) {
      if (!matches(chrome[key]?.fontFamily)) continue;
      const text = { ...chrome[key] };
      if (nextFamily) text.fontFamily = uploadedStack(nextFamily);
      else delete text.fontFamily;
      if (Object.keys(text).length) chrome[key] = text;
      else delete chrome[key];
    }
    if (Object.keys(chrome).length) next.chrome = chrome;
    else delete next.chrome;
  }
  return next;
}
/** Edits uploaded faces and reports file or storage refusals for the active library.
 * @throws Error when rendered without a store provider.
 */
export function FontUpload({
  theme,
  disabled,
  onChange,
  store,
  attested,
  onAttestedChange,
  uploadEpoch,
  onUploadingChange,
  pendingFonts,
  onPendingFont,
}: ThemeSectionProps & {
  store: ThemeStore;
  pendingFonts: ReadonlyMap<string, Uint8Array>;
  onPendingFont(id: string, bytes: Uint8Array): void;
  attested: boolean;
  onAttestedChange(value: boolean): void;
  uploadEpoch: RefObject<number>;
  onUploadingChange(value: boolean): void;
}) {
  const { location } = useChartStore();
  const [errors, setErrors] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  // Keep the selected stack linked through an invalid in-progress family edit.
  const lastValid = useRef(new WeakMap<ThemeFont, string>());
  const [sizes, setSizes] = useState<ReadonlyMap<string, number>>(new Map());
  const sizeCache = useRef(new Map<string, number>());
  const assetKey = [...new Set(theme.fonts.map((font) => font.assetId))].sort().join(',');
  useEffect(() => {
    let active = true;
    void Promise.all(
      assetKey
        .split(',')
        .filter(Boolean)
        .map(async (id) => {
          if (sizeCache.current.has(id)) return;
          const pending = pendingFonts.get(id);
          if (pending) {
            sizeCache.current.set(id, pending.byteLength);
            return;
          }
          const asset = await store.getAsset(id);
          if (asset) sizeCache.current.set(id, asset.size);
        }),
    ).then(
      () => {
        if (active) setSizes(new Map(sizeCache.current));
      },
      (cause) => {
        if (active) setErrors([themeFailure(cause, location)]);
      },
    );
    return () => {
      active = false;
    };
  }, [assetKey, pendingFonts, store, location]);
  const latest = useRef(theme);
  latest.current = theme;
  const queue = useRef(Promise.resolve());
  const pendingUploads = useRef(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      onUploadingChange(false);
    };
  }, [onUploadingChange]);
  function accept(incoming: File[]) {
    if (!attested) {
      setErrors(
        incoming.map(
          (file) =>
            `${file.name}: Tick “I may embed this font in published charts” to upload fonts.`,
        ),
      );
      return;
    }
    const epoch = uploadEpoch.current;
    const active = () => alive.current && uploadEpoch.current === epoch;
    pendingUploads.current++;
    setUploading(true);
    onUploadingChange(true);
    queue.current = queue.current.then(async () => {
      try {
        if (!active()) return;
        setErrors([]);
        for (const file of incoming) {
          if (!active()) return;
          if (latest.current.fonts.length >= MAX_THEME_FONTS) {
            setErrors((previous) => [
              ...previous,
              `${file.name}: A theme can hold up to four font files. Remove a font before uploading another.`,
            ]);
            continue;
          }
          try {
            const { assetId, bytes } = await prepareFont(file);
            if (!active()) return;
            onPendingFont(assetId, bytes);
            sizeCache.current.set(assetId, file.size);
            setSizes(new Map(sizeCache.current));
            const font = { ...fileFace(file.name), assetId };
            const next = { ...latest.current, fonts: [...latest.current.fonts, font] };
            latest.current = next;
            onChange(next);
          } catch (cause) {
            const message = themeFailure(cause, location);
            if (active()) setErrors((previous) => [...previous, `${file.name}: ${message}`]);
          }
        }
      } finally {
        pendingUploads.current--;
        if (alive.current && pendingUploads.current === 0) {
          setUploading(false);
          onUploadingChange(false);
        }
      }
    });
  }
  return (
    <>
      {uploading && <output className="type-caption text-muted">Uploading fonts</output>}
      <p className="type-label text-ink-2">Uploaded fonts, {theme.fonts.length} of 4</p>
      {theme.fonts.map((font, index) => {
        const name = `font ${index + 1}`;
        const previousFamily = lastValid.current.get(font) ?? font.family;
        function update(next: typeof font) {
          lastValid.current.set(next, fontFamilyError(next.family) ? previousFamily : next.family);
          onChange({
            ...theme,
            fonts: theme.fonts.map((face, i) => (i === index ? next : face)),
            ...(font.family !== next.family && !fontFamilyError(next.family)
              ? {
                  config: retargetFamily(theme.config, previousFamily, next.family),
                }
              : {}),
          });
        }
        return (
          <fieldset
            aria-label={`Uploaded ${name}`}
            key={`${index}-${font.assetId}`}
            className="grid gap-2 border-y border-line py-2"
          >
            <div className="flex items-center gap-2">
              <span className="type-data min-w-0 flex-1 truncate">
                {font.family || 'Unnamed font'}
              </span>
              {sizes.has(font.assetId) && (
                <span className="type-caption text-muted">
                  {Math.ceil((sizes.get(font.assetId) ?? 0) / 1024)} KB
                </span>
              )}
              <Button
                variant="text"
                isDisabled={disabled}
                onPress={() => {
                  const fonts = theme.fonts.filter((_, i) => i !== index);
                  const stillUsed = fonts.some((face) => face.family === previousFamily);
                  onChange({
                    ...theme,
                    fonts,
                    ...(!stillUsed
                      ? {
                          config: retargetFamily(theme.config, previousFamily),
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
      {errors.slice(disabled ? 0 : 1).map((error, index) => (
        <p key={`${index}-${error}`} role="alert" className="type-caption text-danger">
          {error}
        </p>
      ))}
      {!disabled && (
        <>
          <Dropzone
            title="Drop WOFF2 files here"
            accept={['.woff2']}
            chooseLabel="Choose files"
            onFiles={accept}
            error={errors[0]}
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
