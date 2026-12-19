/** Checks the image a host's `render_chart` run returned before it reaches a provider. */

import type { HostToolOutcome } from './loop';

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** A host's render result carried a `pngBase64` no provider can read as an image. */
export class InvalidRenderOutputError extends Error {
  /** Names the tool and what was wrong with its image. */
  constructor(tool: string, problem: string) {
    super(`${tool} returned an unusable PNG: ${problem}. Send base64 without a data URL prefix.`);
    this.name = 'InvalidRenderOutputError';
  }
}

/**
 * Returns the outcome unchanged when its PNG, if any, is plain non-empty base64.
 * @throws {InvalidRenderOutputError} When a successful outcome's `pngBase64` is empty, carries a
 * data URL prefix or is not padded base64. The host owns the renderer, so this is its bug.
 */
export function checkRenderOutput(tool: string, outcome: HostToolOutcome): HostToolOutcome {
  if (!outcome.ok || outcome.pngBase64 === undefined) return outcome;
  const png = outcome.pngBase64;
  if (png.length === 0) throw new InvalidRenderOutputError(tool, 'it is empty');
  if (png.startsWith('data:')) throw new InvalidRenderOutputError(tool, 'it is a data URL');
  if (png.length % 4 !== 0 || !BASE64.test(png)) {
    throw new InvalidRenderOutputError(tool, 'it is not base64');
  }
  return outcome;
}
