/** Recognizes a provider refusing a request because the model can't take image input. */

import type { ProviderError } from './model-client';

const IMAGE = /\b(image|image_url|vision|multimodal|multi-modal)\b/i;
const NOT_SUPPORTED =
  /\b(not supported|unsupported|does not support|doesn't support|do not support|only supported|no endpoints found|cannot accept|can't accept|does not accept)\b/i;

/**
 * Whether `error` explicitly says the model refused image input, as opposed to any other bad
 * request, so only that failure is retried without the image.
 */
export function isImageInputRefusal(error: ProviderError): boolean {
  return (
    error.kind === 'badRequest' && IMAGE.test(error.message) && NOT_SUPPORTED.test(error.message)
  );
}
