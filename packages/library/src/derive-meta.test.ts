import { parseProject, serializeProject } from '@openstudio/core/project';
import { CLARITY_SNAPSHOT } from '@openstudio/core/theme/built-in';
import { describe, expect, it } from 'vitest';
import { chartFixture, titledChart } from '../test/chart-fixtures';
import { recordFor, withThumbnail } from './chart-record';
import { deriveMeta } from './derive-meta';
import { thumbnailFor } from './thumbnail';

describe('derived metadata', () => {
  it('describes the parsed project and measures the given pretty UTF-8 text', () => {
    const project = titledChart('全年销售');
    const text = JSON.stringify(project, null, 2);
    const parsed = parseProject(text);
    expect(deriveMeta('from-file', text, null, 200)).toEqual({
      ...withThumbnail(recordFor(parsed, null, 200), thumbnailFor(parsed.spec)),
      id: 'from-file',
      bytes: new TextEncoder().encode(text).length,
    });
    expect(deriveMeta('from-file', text, null, 200).bytes).not.toBe(
      new TextEncoder().encode(serializeProject(parsed)).length,
    );
  });

  it('retains creation time and revision while replacing metadata from the previous body', () => {
    const previous = chartFixture('old-id', { revision: 8, createdAt: 10 }).meta;
    const project = titledChart('Revised');
    const text = serializeProject(project);
    expect(deriveMeta('file-id', text, previous, 300)).toEqual({
      ...withThumbnail(recordFor(parseProject(text), previous, 300), thumbnailFor(project.spec)),
      id: 'file-id',
      bytes: new TextEncoder().encode(text).length,
    });
  });

  it.each([
    [
      'explicit reference',
      { ...titledChart('Theme'), theme: { ref: { id: 'custom', name: 'Custom' } } },
      'custom',
    ],
    [
      'legacy Clarity',
      {
        ...titledChart('Theme'),
        spec: { ...titledChart('Theme').spec, theme: CLARITY_SNAPSHOT },
        theme: undefined,
      },
      'clarity',
    ],
    [
      'no reference',
      {
        ...titledChart('Theme'),
        spec: { ...titledChart('Theme').spec, theme: undefined },
        theme: undefined,
      },
      undefined,
    ],
  ])('takes themeId from the project: %s', (_, project, themeId) => {
    const text = serializeProject(project);
    const parsed = parseProject(text);
    expect(deriveMeta('theme', text, null, 100)).toEqual({
      ...withThumbnail(recordFor(parsed, null, 100), thumbnailFor(parsed.spec)),
      id: 'theme',
      bytes: new TextEncoder().encode(text).length,
      themeId,
    });
  });

  it.each(['', '{broken'])('lists invalid JSON %j as damaged without a thumbnail', (text) => {
    expect(deriveMeta('broken', text, null, 200)).toEqual({
      id: 'broken',
      title: 'Untitled chart',
      typeLabel: 'Custom chart',
      createdAt: 200,
      updatedAt: 200,
      revision: 0,
      bytes: new TextEncoder().encode(text).length,
      formatVersion: null,
      status: 'damaged',
      statusReason: "This chart's file is damaged and cannot be opened here.",
    });
  });

  it('keeps the readable envelope version and parse refusal for a damaged project', () => {
    const previous = chartFixture('broken', { revision: 4, thumbnail: '<svg />' }).meta;
    const text = JSON.stringify({ ...titledChart('Broken'), source: null });
    expect(() => parseProject(text)).toThrow('The project source data is invalid.');
    expect(deriveMeta('broken', text, previous, 200)).toEqual({
      id: 'broken',
      title: previous.title,
      typeLabel: previous.typeLabel,
      createdAt: previous.createdAt,
      updatedAt: 200,
      revision: 4,
      bytes: new TextEncoder().encode(text).length,
      formatVersion: 2,
      status: 'damaged',
      statusReason: 'The project source data is invalid.',
    });
  });

  it.each([null, '2', {}])(
    'has no readable version for an invalid envelope version %j',
    (version) => {
      const text = JSON.stringify({ format: 'openchart-studio', version });
      const rendered =
        typeof version === 'string'
          ? JSON.stringify(version)
          : version === null
            ? 'null'
            : 'an object';
      expect(deriveMeta('broken', text, null, 200)).toEqual({
        id: 'broken',
        title: 'Untitled chart',
        typeLabel: 'Custom chart',
        createdAt: 200,
        updatedAt: 200,
        revision: 0,
        bytes: new TextEncoder().encode(text).length,
        formatVersion: null,
        status: 'damaged',
        statusReason: `This Studio project version is not supported: ${rendered}.`,
      });
    },
  );

  it.each([
    [undefined, 'Saved by a newer OpenStudio. Update this install to open it.'],
    ['9.0.0', 'Saved by OpenStudio 9.0.0. Update this install to open it.'],
  ])('lists version 6 as newer, with writer %j and no thumbnail', (writtenBy, reason) => {
    const text = JSON.stringify({ format: 'openchart-studio', version: 6, writtenBy });
    expect(deriveMeta('future', text, null, 200)).toEqual({
      id: 'future',
      title: 'Untitled chart',
      typeLabel: 'Custom chart',
      createdAt: 200,
      updatedAt: 200,
      revision: 0,
      bytes: new TextEncoder().encode(text).length,
      formatVersion: 6,
      status: 'newer',
      statusReason: reason,
    });
  });
});
