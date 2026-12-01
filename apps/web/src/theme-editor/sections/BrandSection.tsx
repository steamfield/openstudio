import type { ThemeLogo } from '@opendata-ai/openchart-core';
import { checkThemeLogo, MAX_LOGO_BYTES, ThemeFormatError } from '@openstudio/core/theme/parse';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { Button, Dropzone, Field, NumberField, Section, Select, TextField } from '../../ui';
import type { ThemeSectionProps } from './types';

const LOGO_REFUSAL =
  'This file is not a PNG or SVG logo, or it is over 200 KB. Upload a PNG or SVG up to 200 KB.';

function logoType(bytes: Uint8Array): string | undefined {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (signature.every((byte, index) => bytes[index] === byte)) return 'image/png';
  const svg = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'image/svg+xml');
  if (
    svg.documentElement.localName === 'svg' &&
    svg.documentElement.namespaceURI === 'http://www.w3.org/2000/svg' &&
    !svg.querySelector('parsererror')
  )
    return 'image/svg+xml';
  return undefined;
}

export function BrandSection({
  theme,
  disabled,
  onChange,
  onUploadingChange,
  uploadEpoch,
}: ThemeSectionProps & {
  uploadEpoch: RefObject<number>;
  onUploadingChange(value: boolean): void;
}) {
  const [error, setError] = useState<string>();
  const alive = useRef(true);
  const sequence = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      onUploadingChange(false);
    };
  }, [onUploadingChange]);
  const latest = useRef(theme);
  latest.current = theme;
  const prefix = theme.config.chrome?.source?.prefix ?? '';
  const [prefixDraft, setPrefixDraft] = useState({ value: prefix, text: prefix.trimEnd() });
  if (prefixDraft.value !== prefix) setPrefixDraft({ value: prefix, text: prefix.trimEnd() });
  async function upload(file: File) {
    const epoch = uploadEpoch.current;
    const request = ++sequence.current;
    const active = () =>
      alive.current && uploadEpoch.current === epoch && sequence.current === request;
    setError(undefined);
    onUploadingChange(true);
    try {
      if (file.size > MAX_LOGO_BYTES) {
        setError(LOGO_REFUSAL);
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!active()) return;
      const type = logoType(bytes);
      if (!type) {
        setError(LOGO_REFUSAL);
        return;
      }
      const src = `data:${type};base64,${btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))}`;
      const current = latest.current;
      const uploaded: ThemeLogo = {
        ...(current.config.logo ?? { height: 24, position: 'bottom-right', alt: current.name }),
        src,
      };
      const next = {
        ...current,
        config: {
          ...current.config,
          logo: uploaded,
        },
      };
      checkThemeLogo(src);
      onChange(next);
    } catch (cause) {
      if (!active()) return;
      if (!(cause instanceof ThemeFormatError)) console.error('The logo could not be read.', cause);
      setError(
        cause instanceof ThemeFormatError
          ? LOGO_REFUSAL
          : 'This logo could not be read. Choose the file again.',
      );
    } finally {
      if (alive.current && sequence.current === request) onUploadingChange(false);
    }
  }
  const logo = theme.config.logo;
  function updateLogo(change: Partial<ThemeLogo>) {
    if (logo) onChange({ ...theme, config: { ...theme.config, logo: { ...logo, ...change } } });
  }
  return (
    <Section
      title="Brand"
      meta={[logo ? 'Logo' : '', prefix.trim()].filter(Boolean).join(', ') || 'No logo'}
    >
      {!disabled && (
        <Dropzone
          title="Drop a PNG or SVG logo here"
          chooseLabel="Choose logo"
          accept={['.png', '.svg', 'image/png', 'image/svg+xml']}
          onFile={(file) => void upload(file)}
          error={error}
        >
          PNG or SVG, up to 200 KB.
        </Dropzone>
      )}
      {logo && (
        <>
          <img
            src={logo.src}
            alt={logo.alt ?? theme.name}
            height={logo.height}
            className="max-h-24 max-w-full object-contain"
          />
          <Button
            variant="text"
            isDisabled={disabled}
            onPress={() => {
              setError(undefined);
              const config = { ...theme.config };
              delete config.logo;
              onChange({ ...theme, config });
            }}
          >
            Remove logo
          </Button>
        </>
      )}
      <Field label="Position">
        <Select
          label="Position"
          value={logo?.position ?? 'bottom-right'}
          isDisabled={disabled || !logo}
          options={[
            { value: 'top-left', label: 'Top left' },
            { value: 'top-right', label: 'Top right' },
            { value: 'bottom-left', label: 'Bottom left' },
            { value: 'bottom-right', label: 'Bottom right' },
          ]}
          onChange={(position) => updateLogo({ position })}
        />
      </Field>
      <Field label="Height">
        <NumberField
          label="Height"
          unit="px"
          minValue={8}
          maxValue={96}
          isRequired
          value={logo?.height ?? 24}
          isDisabled={disabled || !logo}
          onChange={(height) => {
            if (height !== null) updateLogo({ height });
          }}
        />
      </Field>
      <Field
        label="Logo description"
        layout="stack"
        error={logo && !logo.alt?.trim() ? 'Describe the logo.' : undefined}
      >
        <TextField
          label="Logo description"
          value={logo?.alt ?? ''}
          isDisabled={disabled || !logo}
          onChange={(alt) => updateLogo({ alt })}
        />
      </Field>
      <Field label="Source prefix" layout="stack" help="Up to 24 characters.">
        <TextField
          label="Source prefix"
          value={prefixDraft.text}
          isDisabled={disabled}
          onChange={(value) => {
            const text = value.slice(0, 24);
            const trimmed = text.trim();
            const canonical = trimmed ? `${trimmed} ` : '';
            setPrefixDraft({ value: canonical, text });
            const source = { ...theme.config.chrome?.source };
            if (canonical) source.prefix = canonical;
            else delete source.prefix;
            const chrome = { ...theme.config.chrome };
            if (Object.keys(source).length) chrome.source = source;
            else delete chrome.source;
            const config = { ...theme.config };
            if (Object.keys(chrome).length) config.chrome = chrome;
            else delete config.chrome;
            onChange({ ...theme, config });
          }}
        />
      </Field>
    </Section>
  );
}
