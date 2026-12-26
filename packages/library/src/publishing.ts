/** The server owns publication state independently of autosaved chart bodies. */
export const publishRefusals = {
  publish_quota: {
    status: 429,
    message: "You've reached today's publishing limit on this server.",
  },
  publish_storage: { status: 507, message: 'Publishing is full on this server. Ask an admin.' },
  publish_writes: { status: 429, message: 'This server has reached its monthly publishing limit.' },
  publish_size: { status: 413, message: 'The chart is too large to publish.' },
  publish_off: { status: 403, message: 'An admin has turned off publishing on this server.' },
  publish_failed: {
    status: 503,
    message:
      'Published files could not be updated. Try again. If it keeps failing, ask an admin to check the server log.',
  },
  publish_render: {
    status: 422,
    message: 'The chart image could not be rendered. Check the chart and try again.',
  },
  publish_live: { status: 409, message: 'Unpublish this chart before deleting it.' },
} as const;

export type PublishReason = keyof typeof publishRefusals;

/** A safe reason that the editor can display verbatim. */
export class PublishRefusedError extends Error {
  override name = 'PublishRefusedError';
  constructor(
    readonly reason: PublishReason,
    message: string = publishRefusals[reason].message,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** Another publisher already changed the public version or its availability. */
export class StaleVersionError extends Error {
  override name = 'StaleVersionError';
  constructor(
    readonly version: number,
    options?: ErrorOptions,
  ) {
    super(`Republished elsewhere as version ${version}. Republish again to replace it.`, options);
  }
}

/** The revision is a chart-store precondition. The version counts publications only. */
export interface PublicationSummary {
  chartId: string;
  version: number;
  published: boolean;
  fingerprint: string | null;
  publishedBy: string | null;
  publisher: string | null;
  publishedAt: number | null;
  title: string;
  url: string | null;
  noindex: boolean;
}

export interface PublishStatus extends PublicationSummary {
  enabled: boolean;
  changed: boolean;
  canUnpublish: boolean;
  heightChanged: boolean;
  snippets: { responsive: string; iframe: string; image: string } | null;
  versions: { version: number; url: string; createdAt: number }[];
}

export interface PublishInput {
  expectedVersion: number;
  noindex: boolean;
}
