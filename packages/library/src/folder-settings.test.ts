import { builtInTheme } from '@openstudio/core/theme/built-in';
import { describe, expect, it } from 'vitest';
import {
  FolderOnServerError,
  FolderSettingsError,
  type FolderSettingsState,
  parseFolderSettings,
  readFolderSettingsState,
} from './folder-settings';

const complete = {
  theme: 'themes/labs.theme.json',
  width: 680,
  height: 500,
  place: '<ChartFigure chart="{id}" />',
};

describe('openstudio.json', () => {
  it('reads every setting, with a byte order mark and keys it does not know', () => {
    const text = `\uFEFF${JSON.stringify({ version: 1, ...complete, later: { a: 1 } })}`;
    expect(parseFolderSettings(text)).toEqual(complete);
  });

  it('leaves out what the file leaves out', () => {
    expect(parseFolderSettings('{}')).toEqual({});
    expect(parseFolderSettings('{"width":720}')).toEqual({ width: 720 });
  });

  it('refuses a folder on a server before reading anything else', () => {
    const text = JSON.stringify({ version: 9, server: 'https://charts.example', width: 'wide' });
    expect(() => parseFolderSettings(text)).toThrow(FolderOnServerError);
    expect(() => parseFolderSettings(text)).toThrow(
      "This folder's charts live on a server. Update OpenStudio.",
    );
  });

  it.each([
    ['{"width":', 'openstudio.json is not valid JSON.'],
    ['[]', 'openstudio.json: the file must hold a JSON object.'],
    [
      '{"version":2}',
      'openstudio.json: the file was written for a newer OpenStudio. Update to use its settings.',
    ],
    ['{"version":"1"}', 'openstudio.json: "version" must be 1.'],
    ['{"width":319}', 'openstudio.json: "width" must be a whole number from 320 to 2400.'],
    ['{"width":"680"}', 'openstudio.json: "width" must be a whole number from 320 to 2400.'],
    ['{"height":500.5}', 'openstudio.json: "height" must be a whole number from 200 to 2400.'],
    ['{"theme":"labs.json"}', 'openstudio.json: "theme" must be the path of a .theme.json file.'],
    ['{"place":"<Chart />"}', 'openstudio.json: "place" must be one line that contains {id}.'],
    ['{"place":"{id}\\n"}', 'openstudio.json: "place" must be one line that contains {id}.'],
  ])('refuses %s', (text, message) => {
    expect(() => parseFolderSettings(text)).toThrow(new FolderSettingsError(message));
  });
});

describe("the server's answer", () => {
  const theme = builtInTheme('broadsheet') ?? null;
  const state: FolderSettingsState = { settings: complete, theme, problem: null };

  it('comes through JSON unchanged', () => {
    expect(readFolderSettingsState(JSON.parse(JSON.stringify(state)))).toEqual(state);
    const damaged = { settings: {}, theme: null, problem: 'openstudio.json is not valid JSON.' };
    expect(readFolderSettingsState(damaged)).toEqual(damaged);
  });

  it.each([null, {}, { settings: {} }, { ...state, problem: 3 }, { ...state, settings: [] }])(
    'refuses %j',
    (value) => {
      expect(() => readFolderSettingsState(value)).toThrow(
        'OpenStudio sent folder settings this page could not read.',
      );
    },
  );
});
