/** The ways a chart link itself can fail, apart from the spec it carries. */

/** Why a link could not be read, for callers that branch on it. */
export type ChartLinkReason =
  'empty' | 'base64' | 'deflate' | 'utf8' | 'too-large' | 'json' | 'version';

/** A link that holds no readable chart. The message is written to be shown as it is. */
export class ChartLinkError extends Error {
  override name = 'ChartLinkError';

  constructor(
    readonly reason: ChartLinkReason,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
