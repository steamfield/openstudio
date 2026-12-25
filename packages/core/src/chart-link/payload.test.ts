/** Decoding a link's payload to spec text, and the damaged or oversized ones it refuses. */
import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import vectors from '../../test/fixtures/chart-links.json';
import { ChartLinkError } from './errors';
import { linkedChart } from './linked-chart';
import { decodeJsonPayload, decodeSpecPayload, MAX_LINK_BYTES } from './payload';

const DAMAGED =
  'This link is damaged or incomplete, often because an app cut it short. Copy the whole link and open it again.';
const TOO_LARGE = "This link's chart is larger than 5 MB, the most Studio opens from a link.";
const [BAR_CHART, ACCENTED_CHART] = vectors;

/** `content` as a tool writes it in a link: raw deflate, then base64url. */
function specPayload(content: string | Buffer): string {
  return deflateRawSync(content).toString('base64url');
}

/** The refusal `decode` ends in, as what a caller branches on and shows. */
async function refusalOf(decode: () => string | Promise<string>) {
  try {
    await decode();
  } catch (error) {
    if (!(error instanceof ChartLinkError)) throw error;
    return { reason: error.reason, message: error.message };
  }
  throw new Error('The payload was decoded.');
}

describe('decoding a spec payload', () => {
  it.each(
    vectors.flatMap(({ name, text, payloads }) =>
      Object.entries(payloads).map(([encoder, payload]) => ({ name, encoder, payload, text })),
    ),
  )('reads $name written by $encoder', async ({ payload, text }) => {
    expect(await decodeSpecPayload(payload)).toBe(text);
  });

  it('reads standard base64 with and without its padding', async () => {
    const { text, payloads } = ACCENTED_CHART;
    const unpadded = payloads.node.replaceAll('-', '+').replaceAll('_', '/');
    const padded = unpadded.padEnd(Math.ceil(unpadded.length / 4) * 4, '=');
    expect(padded).toMatch(/^(?=.*\+)(?=.*\/).*=$/);

    expect(await decodeSpecPayload(padded)).toBe(text);
    expect(await decodeSpecPayload(unpadded)).toBe(text);
  });

  it('reads base64url with padding', async () => {
    const payload = BAR_CHART.payloads.node;
    const padded = payload.padEnd(Math.ceil(payload.length / 4) * 4, '=');
    expect(padded).toMatch(/=$/);

    expect(await decodeSpecPayload(padded)).toBe(BAR_CHART.text);
  });

  it('opens a chart whose text starts with a byte-order mark', async () => {
    const text = await decodeSpecPayload(specPayload(`\ufeff${BAR_CHART.text}`));

    expect(linkedChart(text).spec).toEqual(JSON.parse(BAR_CHART.text));
  });

  const whole = BAR_CHART.payloads.node;
  it.each([
    ['characters outside base64', 'base64', 'q1Yq!'],
    ['escaped base64', 'base64', 'q1Yq%2B'],
    ['a length no encoder produces', 'base64', 'q1Yqa'],
    ['its last character cut', 'base64', whole.slice(0, -1)],
    ['its last two characters cut', 'deflate', whole.slice(0, -2)],
    ['its second half cut', 'deflate', whole.slice(0, whole.length / 2)],
    ['bytes that are not deflate', 'deflate', Buffer.from('{"mark":"bar"}').toString('base64url')],
    ['text that is not UTF-8', 'utf8', specPayload(Buffer.from([0x7b, 0xff, 0x7d]))],
  ])('refuses a payload with %s as damaged', async (_name, reason, payload) => {
    expect(await refusalOf(() => decodeSpecPayload(payload))).toEqual({ reason, message: DAMAGED });
  });

  it('keeps the original error as the cause of a refusal', async () => {
    const refusal = decodeSpecPayload(whole.slice(0, -2));

    await expect(refusal).rejects.toMatchObject({ reason: 'deflate', cause: expect.any(Error) });
  });
});

describe('the size a spec payload may inflate to', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens text of exactly 5 MB and refuses one byte more', async () => {
    const largest = 'x'.repeat(MAX_LINK_BYTES);

    expect((await decodeSpecPayload(specPayload(largest))) === largest).toBe(true);
    expect(await refusalOf(() => decodeSpecPayload(specPayload(`${largest}x`)))).toEqual({
      reason: 'too-large',
      message: TOO_LARGE,
    });
  });

  it('stops inflating at 5 MB when a small payload holds far more', async () => {
    // Stopping early shows only in what the platform's stream was asked for, so this wraps the real
    // one to count the bytes read from it and to see it cancelled.
    const inflated = { bytes: 0, cancelled: false };
    const Platform = DecompressionStream;
    class WatchedDecompressionStream {
      readonly writable;
      readonly readable;
      constructor(format: CompressionFormat) {
        const real = new Platform(format);
        const reader = real.readable.getReader();
        this.writable = real.writable;
        this.readable = new ReadableStream<Uint8Array>(
          {
            async pull(controller) {
              const { done, value } = await reader.read();
              if (done) return controller.close();
              inflated.bytes += value.byteLength;
              controller.enqueue(value);
            },
            cancel(reason) {
              inflated.cancelled = true;
              return reader.cancel(reason);
            },
          },
          { highWaterMark: 0 },
        );
      }
    }
    const payload = specPayload(Buffer.alloc(50_000_000, ' '));
    expect(payload.length).toBeLessThan(100_000);
    vi.stubGlobal('DecompressionStream', WatchedDecompressionStream);

    const refusal = await refusalOf(() => decodeSpecPayload(payload));

    expect(refusal).toEqual({ reason: 'too-large', message: TOO_LARGE });
    expect(inflated.cancelled).toBe(true);
    expect(inflated.bytes).toBeGreaterThan(MAX_LINK_BYTES);
    expect(inflated.bytes).toBeLessThan(MAX_LINK_BYTES + 1_000_000);
  });

  it('says the chart is too large even when the bytes after the limit are damaged', async () => {
    // Node's stream can fail between the last read and the cancel, depending on where its chunks
    // fall. This stands in for the platform's stream to make that happen on every run.
    class FailingDecompressionStream {
      readonly writable = new WritableStream();
      readonly readable = new ReadableStream<Uint8Array>(
        {
          start: (controller) => controller.enqueue(new Uint8Array(MAX_LINK_BYTES + 1)),
          // Ends after one chunk, so a decoder with no limit fails this test instead of reading on.
          pull: (controller) => controller.close(),
          cancel: () => Promise.reject(new TypeError('Trailing junk')),
        },
        { highWaterMark: 0 },
      );
    }
    vi.stubGlobal('DecompressionStream', FailingDecompressionStream);

    expect(await refusalOf(() => decodeSpecPayload(BAR_CHART.payloads.node))).toEqual({
      reason: 'too-large',
      message: TOO_LARGE,
    });
  });
});

describe('decoding a json payload', () => {
  const text = '{"title":"R+D, café & 100% = 😀"}';

  it.each([
    ['fully encoded', encodeURIComponent(text), text],
    ['with only its quotes encoded', '{%22title%22:%22R+D%22}', '{"title":"R+D"}'],
    ['with a bare % beside encoded quotes', '{%22title%22:%22100%%22}', '{"title":"100%"}'],
    ['with escapes no character has', '%22%ED%A0%80%', '"%ED%A0%80%'],
    ['with %FF, which is not UTF-8', '{%22title%22:%22%FF caf%C3%A9%22}', '{"title":"%FF café"}'],
    ['written by URLSearchParams', new URLSearchParams({ json: text }).toString().slice(5), text],
    [
      // urlencode({'json': json.dumps({'mark': 'bar', 'title': 'R+D up 100%'})})
      "written by Python's urlencode",
      '%7B%22mark%22%3A+%22bar%22%2C+%22title%22%3A+%22R%2BD+up+100%25%22%7D',
      '{"mark": "bar", "title": "R+D up 100%"}',
    ],
    [
      // The same text from a triple-quoted string, which starts with a line break.
      'form-encoded after whitespace',
      '%0A++%7B%22title%22%3A+%22R%2BD+up%22%7D',
      '\n  {"title": "R+D up"}',
    ],
    ['that starts with a raw brace, keeping its +', '{"title":"R+D"}', '{"title":"R+D"}'],
  ])('reads a value %s', (_name, payload, decoded) => {
    expect(decodeJsonPayload(payload)).toBe(decoded);
  });

  it('reads form-encoded spaces after a byte-order mark', () => {
    const payload = new URLSearchParams({ json: `\ufeff${BAR_CHART.text}` }).toString().slice(5);
    expect(payload).toContain('Life+expectancy');

    expect(linkedChart(decodeJsonPayload(payload)).spec).toEqual(JSON.parse(BAR_CHART.text));
  });

  it('counts the 5 MB limit in bytes of decoded text', async () => {
    const largest = 'é'.repeat(MAX_LINK_BYTES / 2);

    expect(decodeJsonPayload(largest) === largest).toBe(true);
    expect(await refusalOf(() => decodeJsonPayload(`${largest}x`))).toEqual({
      reason: 'too-large',
      message: TOO_LARGE,
    });
  });
});
