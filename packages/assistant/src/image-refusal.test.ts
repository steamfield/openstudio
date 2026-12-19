/** Which provider errors count as a model refusing image input. */
import { expect, it } from 'vitest';
import { isImageInputRefusal } from './image-refusal';
import { ProviderError, type ProviderErrorKind } from './model-client';

it.each([
  ['badRequest', 'No endpoints found that support image input', true],
  ['badRequest', 'Invalid content type. image_url is only supported by certain models.', true],
  ['badRequest', 'This model does not support image input.', true],
  ['badRequest', 'Multimodal input is not supported for this model.', true],
  ['badRequest', 'Invalid schema for function text_set.', false],
  ['badRequest', 'The image exceeds 5 MB.', false],
  ['rateLimit', 'Image input is not supported at this rate.', false],
] as const)('%s "%s" is an image refusal: %s', (kind: ProviderErrorKind, message, refusal) => {
  expect(isImageInputRefusal(new ProviderError(kind, 'openrouter', message, 400))).toBe(refusal);
});
