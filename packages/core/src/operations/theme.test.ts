import { describe, expect, it } from 'vitest';
import { referencePatterns, revenueSpec } from '../../samples/patterns';
import { newProject, updateSpec } from '../project';
import { isSupported } from '../spec-kind';
import { parseTheme, ThemeFormatError } from '../theme/parse';
import type { ThemeInput } from '../theme/types';
import { applyOperation } from './apply';
import { operations } from './registry';
import { OperationInputError, OperationRefusedError } from './types';

const context = { now: () => 0, newId: () => 'id-1' };
const overridden = structuredClone(revenueSpec);
const color = overridden.encoding.color;
if (!color || !('field' in color) || !color.scale) throw new Error('Missing sample colors');
color.scale.range = ['#124567', '#abcd12', '#336655', '#aaaabb', '#009999'];
const project = { ...newProject(overridden), theme: { darkMode: 'force' } };
const herald: ThemeInput = {
  id: 'herald',
  name: 'Herald',
  config: { fonts: { family: 'Herald' } },
  footer: { attribution: false },
};

describe('theme.apply', () => {
  it('clears a single mark color and leaves the line settings and quantitative palette alone', () => {
    const spec = structuredClone(revenueSpec);
    spec.mark = { type: 'line', strokeWidth: 4, stroke: '#112233' };
    spec.encoding.color = { field: 'revenue', type: 'quantitative', scale: { scheme: 'blue' } };
    const original = newProject(spec);
    expect(
      applyOperation(original, { name: 'theme.apply', input: { theme: herald } }, context),
    ).toEqual({
      ok: true,
      label: 'Apply theme “Herald”',
      project: {
        ...original,
        theme: { ref: { id: 'herald', name: 'Herald' } },
        spec: {
          ...spec,
          mark: { type: 'line', strokeWidth: 4 },
          theme: herald.config,
          watermark: false,
        },
      },
    });
  });

  it('applies a resolved theme with its label and keeps forced dark mode', () => {
    expect(
      applyOperation(project, { name: 'theme.apply', input: { theme: herald } }, context),
    ).toEqual({
      ok: true,
      project: {
        ...project,
        theme: { darkMode: 'force', ref: { id: 'herald', name: 'Herald' } },
        spec: { ...revenueSpec, theme: { fonts: { family: 'Herald' } }, watermark: false },
      },
      label: 'Apply theme “Herald”',
    });
  });

  it('applying a different branded theme keeps the output locale and hidden logo', () => {
    const branded = {
      ...herald,
      config: {
        ...herald.config,
        locale: 'fr-FR',
        logo: {
          src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
          height: 16,
          alt: 'Herald',
        },
      },
    };
    const current = updateSpec(project, {
      ...project.spec,
      locale: 'de-DE',
      chrome: { ...project.spec.chrome, logo: false },
    });
    const before = structuredClone(current);
    expect(
      applyOperation(current, { name: 'theme.apply', input: { theme: branded } }, context),
    ).toEqual({
      ok: true,
      project: {
        ...current,
        theme: { ...current.theme, ref: { id: 'herald', name: 'Herald' } },
        spec: {
          ...current.spec,
          encoding: revenueSpec.encoding,
          theme: branded.config,
          watermark: false,
        },
      },
      label: 'Apply theme “Herald”',
    });
    expect(current).toEqual(before);
  });

  it('applying a theme without a logo removes the hidden flag and keeps other chrome', () => {
    const current = updateSpec(project, {
      ...project.spec,
      chrome: { ...project.spec.chrome, logo: false },
    });
    const before = structuredClone(current);
    expect(
      applyOperation(current, { name: 'theme.apply', input: { theme: herald } }, context),
    ).toEqual({
      ok: true,
      project: {
        ...current,
        theme: { ...current.theme, ref: { id: 'herald', name: 'Herald' } },
        spec: { ...revenueSpec, theme: herald.config, watermark: false },
      },
      label: 'Apply theme “Herald”',
    });
    expect(current).toEqual(before);
  });

  it('applying a theme without a logo removes chrome when the hidden flag was its only key', () => {
    const { chrome: _chrome, ...spec } = project.spec;
    const current = updateSpec(project, { ...spec, chrome: { logo: false } });
    const before = structuredClone(current);
    expect(
      applyOperation(current, { name: 'theme.apply', input: { theme: herald } }, context),
    ).toEqual({
      ok: true,
      project: {
        ...current,
        theme: { ...current.theme, ref: { id: 'herald', name: 'Herald' } },
        spec: { ...spec, encoding: revenueSpec.encoding, theme: herald.config, watermark: false },
      },
      label: 'Apply theme “Herald”',
    });
    expect(current).toEqual(before);
  });

  it('wraps a theme format refusal with the same field message', () => {
    const bad = { ...herald, name: '' };
    let message = '';
    try {
      parseTheme({ ...bad, format: 'openstudio-theme', version: 1, fonts: [] });
    } catch (error) {
      if (!(error instanceof ThemeFormatError)) throw error;
      message = error.message;
    }
    expect(message).toBe('The theme\'s "name" field must be nonempty text.');
    const result = applyOperation(project, { name: 'theme.apply', input: { theme: bad } }, context);
    expect(result).toEqual({ ok: false, reason: 'input', message });
    expect(!result.ok && result.cause).toBeInstanceOf(OperationInputError);
  });

  it('refuses a config rejected by OpenChart without changing the project', () => {
    const before = structuredClone(project);
    const result = applyOperation(
      project,
      {
        name: 'theme.apply',
        input: { theme: { ...herald, config: { chrome: { title: '#ffffff' } } } },
      },
      context,
    );
    expect(result).toEqual({
      ok: false,
      reason: 'input',
      message:
        'The theme\'s "config.chrome.title" field was removed in v9. Use a { color } object. Run migrateSpecV8 on older documents before compiling.',
    });
    expect(!result.ok && result.cause).toBeInstanceOf(OperationInputError);
    expect(project).toEqual(before);
  });
});

describe('theme.setDarkMode', () => {
  it.each([
    ['off', 'Light'],
    ['force', 'Dark'],
    ['auto', 'Reader’s device'],
  ])('sets %s with the author-facing label', (mode, label) => {
    expect(
      applyOperation(project, { name: 'theme.setDarkMode', input: { mode } }, context),
    ).toEqual({
      ok: true,
      project: { ...project, theme: { ...project.theme, darkMode: mode } },
      label: `Set dark mode to ${label}`,
    });
  });

  it('refuses an unknown mode with an input error naming mode', () => {
    const result = applyOperation(
      project,
      { name: 'theme.setDarkMode', input: { mode: 'dim' } },
      context,
    );
    expect(result).toEqual({
      ok: false,
      reason: 'input',
      message: '“mode” must be one of off, force, auto; received "dim".',
    });
    expect(!result.ok && result.cause).toBeInstanceOf(OperationInputError);
  });
});

describe('theme.setLocale', () => {
  const specs = ['chart', 'table', 'map'].map((kind) => {
    const spec =
      kind === 'chart' ? revenueSpec : referencePatterns.find(({ id }) => id === kind)?.spec;
    if (!spec || !isSupported(spec)) throw new Error(`Missing ${kind} sample`);
    return { kind, spec };
  });

  it.each(specs)('sets, replaces and clears the output locale on a $kind', ({ spec }) => {
    let current = newProject(spec);
    const original = current;
    const before = structuredClone(current);
    for (const [locale, label] of [
      ['en-GB', 'Set output locale to English (United Kingdom)'],
      ['de-DE', 'Set output locale to German (Germany)'],
      [null, 'Use the theme’s locale'],
    ] as const) {
      const { locale: _locale, ...rest } = current.spec;
      const nextSpec = locale === null ? rest : { ...rest, locale };
      const result = applyOperation(
        current,
        { name: 'theme.setLocale', input: { locale } },
        context,
      );
      expect(result).toEqual({ ok: true, project: updateSpec(current, nextSpec), label });
      if (!result.ok) throw new Error(result.message);
      current = result.project;
    }
    expect(original).toEqual(before);
  });

  it.each(['de', 'DE-de', 'de-de'])('stores the canonical locale and label for %s', (locale) => {
    const current = updateSpec(project, { ...project.spec, locale: 'fr-FR' });
    const before = structuredClone(current);
    expect(
      applyOperation(current, { name: 'theme.setLocale', input: { locale } }, context),
    ).toEqual({
      ok: true,
      project: updateSpec(current, { ...current.spec, locale: 'de-DE' }),
      label: 'Set output locale to German (Germany)',
    });
    expect(current).toEqual(before);
  });

  it.each(['', ' \t '])('asks for an output locale when %j is blank', (locale) => {
    const message = '“locale” must not be blank. Choose an output locale.';
    const parsed = operations['theme.setLocale'].parse({ locale });
    expect(parsed).toBe(locale);
    expect(() => operations['theme.setLocale'].run(project, parsed, context)).toThrowError(
      new OperationInputError(message),
    );
    expect(
      applyOperation(project, { name: 'theme.setLocale', input: { locale } }, context),
    ).toEqual({ ok: false, reason: 'input', message });
  });

  it('refuses an unavailable locale with its tag and a typed sentence', () => {
    const message = '“de-CH” is not available yet. Choose another locale.';
    const locale = operations['theme.setLocale'].parse({ locale: 'de-CH' });
    expect(locale).toBe('de-CH');
    expect(() => operations['theme.setLocale'].run(project, locale, context)).toThrowError(
      new OperationRefusedError(message),
    );
    expect(
      applyOperation(project, { name: 'theme.setLocale', input: { locale: 'de-CH' } }, context),
    ).toEqual({ ok: false, reason: 'refused', message });
  });

  it.each([42, undefined, {}, false])('names locale when %j is not text', (locale) => {
    const message = '“locale” must be text.';
    expect(() => operations['theme.setLocale'].parse({ locale })).toThrowError(
      new OperationInputError(message),
    );
    expect(
      applyOperation(project, { name: 'theme.setLocale', input: { locale } }, context),
    ).toEqual({ ok: false, reason: 'input', message });
  });
});
