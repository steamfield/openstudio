/** Captures and displays SSE at the network boundary for SDK and fetch runs. */
import type { Observer } from './conversation';
import { object } from './conversation';
import type { Recording } from './recording';
import { credentialHeader, redactText } from './recording';

/** A provider HTTP failure retaining its status and original response text. */
export class HttpFailure extends Error {
  /** Builds a visible status plus provider message without losing the response. */
  constructor(status: number, body: string) {
    super(`HTTP ${status}: ${body}`, { cause: { status, body } });
  }
}

async function readEvents(body: ReadableStream<Uint8Array>, emit: (frame: string) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffered = '';
  while (true) {
    const chunk = await reader.read();
    buffered += decoder.decode(chunk.value, { stream: !chunk.done });
    if (chunk.done) break;
    let boundary = /\r\n\r\n|\n\n|\r\r/.exec(buffered);
    while (boundary) {
      const end = boundary.index + boundary[0].length;
      emit(buffered.slice(0, end));
      buffered = buffered.slice(end);
      boundary = /\r\n\r\n|\n\n|\r\r/.exec(buffered);
    }
  }
  if (buffered.trim()) emit(buffered);
}

function recordExchange(request: Request, response: Response, body: unknown): Recording {
  const headers: Record<string, string> = {};
  request.headers.forEach((value, name) => {
    if (!credentialHeader(name)) headers[name] = value;
  });
  return { url: request.url, status: response.status, request: body, headers, events: [] };
}

function recordFrame(
  frame: string,
  recording: Recording,
  observer: Observer,
  payloads: Record<string, unknown>[],
  display: (payload: Record<string, unknown>) => void,
) {
  const event: Recording['events'][number] = { frame };
  recording.events.push(event);
  observer.event(frame);
  const text = frame
    .replace(/\r\n|\r/g, '\n')
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n');
  if (!text || text === '[DONE]') return;
  const payload = object(JSON.parse(text));
  event.payload = payload;
  if (payload.error || payload.type === 'error') {
    throw new Error(
      `HTTP ${recording.status} stream error: ${JSON.stringify(payload.error ?? payload)}`,
    );
  }
  payloads.push(payload);
  display(payload);
}

function teeResponse(
  response: Response,
  recording: Recording,
  observer: Observer,
  payloads: Record<string, unknown>[],
  captures: Promise<PromiseSettledResult<void>>[],
  display: (payload: Record<string, unknown>) => void,
) {
  if (!response.body) throw new Error('The provider returned no SSE body.');
  const [consumer, capture] = response.body.tee();
  const reading = readEvents(capture, (frame) =>
    recordFrame(frame, recording, observer, payloads, display),
  );
  // Observe failures immediately and rethrow them at finish, including SDK-consumption failures.
  captures.push(Promise.allSettled([reading]).then(([settled]) => settled));
  return new Response(consumer, { status: response.status, headers: response.headers });
}

/** Creates a fetch boundary whose second branch records SSE while its caller consumes.
 * @throws {HttpFailure} When a provider responds with a non-success HTTP status.
 * @throws {Error} When the response has no body, contains an error event or drops.
 */
export function createTransport(
  key: string,
  observer: Observer,
  recordings: Recording[],
  display: (payload: Record<string, unknown>) => void,
) {
  const payloads: Record<string, unknown>[] = [];
  let httpFailure: HttpFailure | undefined;
  let exchange: Recording | undefined;
  const captures: Promise<PromiseSettledResult<void>>[] = [];
  const capturedFetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const body: unknown = JSON.parse(await request.clone().text());
    observer.request(
      redactText(
        JSON.stringify(
          body,
          (name, value: unknown) => (credentialHeader(name) ? undefined : value),
          2,
        ),
        key,
      ),
    );
    const response = await fetch(request);
    const recording = recordExchange(request, response, body);
    exchange = recording;
    recordings.push(recording);
    observer.event(`HTTP ${response.status}`);
    if (!response.ok) {
      const errorBody = await response.clone().text();
      recording.events.push({ frame: errorBody });
      httpFailure = new HttpFailure(response.status, errorBody);
      return response;
    }
    return teeResponse(response, recording, observer, payloads, captures, display);
  };
  return {
    fetch: capturedFetch,
    payloads,
    get recording() {
      return exchange;
    },
    async finish() {
      if (httpFailure) throw httpFailure;
      for (const capture of captures) {
        const settled = await capture;
        if (settled.status === 'rejected') throw settled.reason;
      }
    },
  };
}

/** Consumes a raw fetch response while the transport captures its tee.
 * @throws {Error} When the request or either stream branch fails.
 */
export async function fetchTurn(
  transport: ReturnType<typeof createTransport>,
  url: string,
  headers: Record<string, string>,
  body: unknown,
) {
  const response = await transport.fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new HttpFailure(response.status, await response.text());
  await response.arrayBuffer();
}
