import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { newProject } from '../project';
import { withTheme } from '../theme/chart-theme';
import { parseTheme, ThemeFormatError } from '../theme/parse';
import type { ThemeInput } from '../theme/types';
import { applyOperation } from './apply';
import { OperationInputError } from './types';

const context = { now: () => 0, newId: () => 'id-1' };
const project = { ...newProject(revenueSpec), theme: { darkMode: 'force' } };
const herald: ThemeInput = {
  id: 'herald',
  name: 'Herald',
  config: { fonts: { family: 'Herald' } },
  footer: { attribution: false },
};

describe('theme.apply', () => {
  it('applies a resolved theme with its label and keeps forced dark mode', () => {
    expect(
      applyOperation(project, { name: 'theme.apply', input: { theme: herald } }, context),
    ).toEqual({ ok: true, project: withTheme(project, herald), label: 'Apply theme “Herald”' });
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

  it('refuses a config rejected by OpenChart for the chart', () => {
    const result = applyOperation(
      project,
      {
        name: 'theme.apply',
        input: { theme: { ...herald, config: { chrome: { title: '#ffffff' } } } },
      },
      context,
    );
    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
    expect(!result.ok && result.message).toContain('theme');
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
      message: '“mode” must be one of off, force, auto.',
    });
    expect(!result.ok && result.cause).toBeInstanceOf(OperationInputError);
  });
});
