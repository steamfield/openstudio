import { ProjectFormatError } from '@openstudio/core/errors';
import { publishedFingerprint } from '@openstudio/core/published-folder';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { StaleWriteError, StoreFullError, StoreUnavailableError } from '@openstudio/library/errors';
import {
  PublishRefusedError,
  type PublishStatus,
  StaleVersionError,
} from '@openstudio/library/publishing';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { ThemeAssetMissingError } from '@openstudio/library/theme-errors';
import { errorFor, statusFor } from '@openstudio/library/wire';
import { describe, expect, it, vi } from 'vitest';
import { publicationBadge, publishFailure, publishingMessage } from './publish';

const project = pastedProject(dataTable([{ Year: '2024', Rate: 4.2 }]));

function status(changes: Partial<PublishStatus>): PublishStatus {
  return {
    chartId: 'rents',
    version: 0,
    published: false,
    fingerprint: null,
    publishedBy: null,
    publisher: null,
    publishedAt: null,
    title: 'Household rents',
    url: null,
    noindex: false,
    enabled: true,
    changed: false,
    canUnpublish: false,
    heightChanged: false,
    snippets: null,
    versions: [],
    ...changes,
  };
}

describe('publicationBadge', () => {
  it('says Not published only while publishing is allowed', () => {
    expect(publicationBadge(status({}), project)).toBe('Not published');
    expect(publicationBadge(status({ enabled: false }), project)).toBeNull();
  });

  it('shows nothing while the live version matches the project', () => {
    const live = status({
      published: true,
      version: 1,
      fingerprint: publishedFingerprint(project),
    });
    expect(publicationBadge(live, project)).toBeNull();
    expect(publicationBadge({ ...live, enabled: false }, project)).toBeNull();
  });

  it('shows Unpublished changes once the project differs from the live version', () => {
    const edited = pastedProject(dataTable([{ Year: '2024', Rate: 4.3 }]));
    const live = status({
      published: true,
      version: 1,
      fingerprint: publishedFingerprint(project),
    });
    expect(publicationBadge(live, edited)).toBe('Unpublished changes');
  });
});

describe('publishFailure', () => {
  it('sends an unseen save to the conflict notice with the store’s metadata', () => {
    const current = chartFixture('rents', { revision: 2 }).meta;
    expect(publishFailure(new StaleWriteError('This chart has changed.', current))).toEqual({
      kind: 'conflict',
      current,
    });
  });

  it('explains a deleted chart instead of a conflict', () => {
    expect(publishFailure(new StaleWriteError('This chart has changed.', null))).toEqual({
      kind: 'failed',
      message: 'This chart was deleted, so it cannot be published.',
    });
  });

  it('asks for a refresh when the publication moved on', () => {
    expect(publishFailure(new StaleVersionError(4))).toEqual({
      kind: 'stale-version',
      message: 'Republished elsewhere as version 4. Republish again to replace it.',
    });
  });

  it('shows a server refusal in its own words', () => {
    expect(publishFailure(new PublishRefusedError('publish_size'))).toEqual({
      kind: 'failed',
      message: 'The chart is too large to publish.',
    });
  });

  it.each([
    {
      reason: 'an oversized fallback image',
      error: new ProjectFormatError(
        'This chart is too large to publish: its fallback image is over 10 MB. Make the chart smaller.',
      ),
      message:
        'This chart is too large to publish: its fallback image is over 10 MB. Make the chart smaller.',
    },
    {
      reason: 'a missing uploaded font',
      error: new ThemeAssetMissingError(['headline-font']),
      message: 'This theme uses a font file that is no longer stored. Upload the font again.',
    },
    {
      reason: 'a full store',
      error: new StoreFullError('The chart folder is full. Free some space and try again.'),
      message: 'The chart folder is full. Free some space and try again.',
    },
  ])('shows the server’s remedy for $reason after a wire round trip', ({ error, message }) => {
    const wire = statusFor(error, { conditional: true });
    if (!wire) throw new Error('Expected a typed server refusal.', { cause: error });

    const { status, ...failure } = wire;
    const body: unknown = JSON.parse(
      JSON.stringify({ error: { ...failure, requestId: 'request-1' } }),
    );

    expect(publishFailure(errorFor(status, body))).toEqual({
      kind: 'failed',
      message,
    });
  });
});

describe('publishingMessage', () => {
  it('keeps a store failure’s own sentence', () => {
    expect(publishingMessage(new StoreUnavailableError('The server is restarting.'))).toBe(
      'The server is restarting.',
    );
  });

  it('logs an unexpected error and shows a fixed sentence', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = new TypeError('response.json is not a function');
    expect(publishingMessage(cause)).toBe('The server did not finish. Try again.');
    expect(logged).toHaveBeenCalledWith('Could not reach the chart’s publication.', cause);
    logged.mockRestore();
  });
});
