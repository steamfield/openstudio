/** The reply loop's render_chart tool: where it is offered, what each turn sees and what history keeps. */
import type { StudioProject } from '@openstudio/core/project';
import { describe, expect, it } from 'vitest';
import { buildTurnRequest, type ReplyOptions, runReply } from './loop';
import { call, done, history, REFUSAL_WARNING, setup } from './loop.test-support';
import {
  failingClient,
  fencedSvg,
  PNG,
  RENDER_DEFINITION,
  renderTool,
} from './loop-render.test-support';
import { type NativeMessage, ProviderError, type ToolResult } from './model-client';
import { MAX_TURN_BODY_BYTES, turnBodyBytes } from './proxy-wire';
import { InvalidRenderOutputError } from './render-output';

const RECEIPT =
  'The rendered chart was shown on the turn after this call and is not kept. Call render_chart again after a change to see the chart as it is then.';
const NO_IMAGES =
  'This model can\'t take image input, so the PNG was not shown. Call render_chart with format "svg" to read the chart as markup instead.';
const UNKNOWN = `render_chart failed: Unknown tool. Call one of the tools in this request.${REFUSAL_WARNING}`;
const MIB = 1024 * 1024;
// The figure depends on the tool schemas sent alongside, so only its first digit is pinned.
const OVERSIZE =
  /^render_chart output was not sent: with it the next request is 5\.\d MiB and the limit is 4 MiB\. Ask for format "svg" or "png" alone, or render one target per turn\.$/;

const user: NativeMessage = { provider: 'openai', message: { role: 'user', content: 'Check it' } };
const tools = (results: ToolResult[]): NativeMessage => ({
  provider: 'openai',
  message: { role: 'tool', results },
});
const native = (turn: number): NativeMessage => ({
  provider: 'openai',
  message: { role: 'assistant', turn },
});
const ok = (id: string, name: string, content: string, pngBase64?: string): ToolResult => ({
  id,
  name,
  content,
  isError: false,
  ...(pngBase64 === undefined ? {} : { pngBase64 }),
});
const refusal = (id: string, name: string, content: string): ToolResult => ({
  id,
  name,
  content,
  isError: true,
});

function renderSetup(
  turns: Parameters<typeof setup>[0],
  render: ReplyOptions['renderChart'],
  overrides: Partial<ReplyOptions> = {},
) {
  const s = setup(turns, 'Check it');
  Object.assign(s.options, { renderChart: render, ...overrides });
  return s;
}

/** The chart title as text, whether the spec stores it as a string or as a text object. */
function titleOf(project: StudioProject): string {
  const title: unknown = project.spec.chrome?.title;
  if (typeof title === 'string') return title;
  if (typeof title === 'object' && title !== null && 'text' in title) return String(title.text);
  return '';
}

/** The render tool answering with SVG of the current title, and a PNG when the format asks. */
function titleRenderer(project: () => StudioProject) {
  return renderTool((input) => {
    const format = (input as { format: string }).format;
    const title = titleOf(project());
    return {
      ok: true,
      content: format === 'png' ? 'PNG of the chart, 640 by 400.' : fencedSvg(title),
      ...(format === 'svg' ? {} : { pngBase64: PNG }),
    };
  });
}

describe('where render_chart is offered', () => {
  it.each([
    ['edit', true],
    ['opendata-edit', true],
    ['candidates', false],
    ['quick-candidates', false],
    ['find-data', false],
  ] as const)('%s mode offers it: %s', (mode, offered) => {
    const s = renderSetup(
      [],
      renderTool(() => ({ ok: true, content: '' })),
      { mode },
    );
    const names = buildTurnRequest(s.options, []).tools.map((tool) => tool.name);
    expect(names.includes(RENDER_DEFINITION.name)).toBe(offered);
  });

  it.each(['candidates', 'find-data'] as const)(
    'refuses a render_chart call in %s mode without running it',
    async (mode) => {
      const render = renderTool(() => ({ ok: true, content: fencedSvg('x') }));
      const s = renderSetup(
        [[call('r1', 'render_chart', { format: 'svg' }), done(1, 'toolCalls')], [done(2)]],
        render,
        { mode, hostTools: [] },
      );
      const result = await runReply(s.options);
      expect(render.inputs).toEqual([]);
      expect(s.client.requests[1].messages.at(-1)).toEqual(
        tools([refusal('r1', 'render_chart', UNKNOWN)]),
      );
      expect(result.ending).toEqual({ kind: 'done' });
    },
  );
});

describe('what each turn sees', () => {
  it('sends the exact SVG to the next turn only and keeps a receipt in history', async () => {
    const svg = fencedSvg('Revenue ```` fenced');
    const render = renderTool(() => ({ ok: true, content: svg }));
    const s = renderSetup(
      [
        [
          call('t1', 'text_set', { key: 'title', text: 'Annual revenue' }),
          call('r1', 'render_chart', { format: 'svg' }),
          done(1, 'toolCalls'),
        ],
        [call('t2', 'text_set', { key: 'title', text: 'Revenue by year' }), done(2, 'toolCalls')],
        [done(3)],
      ],
      render,
    );
    const result = await runReply(s.options);
    const label = 'Set the title to “Annual revenue”';
    const second = 'Set the title to “Revenue by year”';
    const full = tools([ok('t1', 'text_set', label), ok('r1', 'render_chart', svg)]);
    const kept = tools([ok('t1', 'text_set', label), ok('r1', 'render_chart', RECEIPT)]);
    expect(s.client.requests.map((request) => request.messages)).toEqual([
      [...history, user],
      [...history, user, native(1), full],
      [...history, user, native(1), kept, native(2), tools([ok('t2', 'text_set', second)])],
    ]);
    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [
        ...history,
        user,
        native(1),
        kept,
        native(2),
        tools([ok('t2', 'text_set', second)]),
        native(3),
      ],
      changes: [
        { operation: 'text.set', label },
        { operation: 'text.set', label: second },
      ],
    });
  });

  it('sends a PNG with its call to the next turn and no image or markup afterwards', async () => {
    const render = renderTool(() => ({ ok: true, content: fencedSvg('Revenue'), pngBase64: PNG }));
    const s = renderSetup(
      [
        [call('r1', 'render_chart', { format: 'both' }), done(1, 'toolCalls')],
        [call('t1', 'text_set', { key: 'title', text: 'Annual revenue' }), done(2, 'toolCalls')],
        [done(3)],
      ],
      render,
    );
    const result = await runReply(s.options);
    const label = tools([ok('t1', 'text_set', 'Set the title to “Annual revenue”')]);
    const kept = tools([ok('r1', 'render_chart', RECEIPT)]);
    expect(s.client.requests.slice(1).map((request) => request.messages)).toEqual([
      [...history, user, native(1), tools([ok('r1', 'render_chart', fencedSvg('Revenue'), PNG)])],
      [...history, user, native(1), kept, native(2), label],
    ]);
    expect(result.messages).toEqual([
      ...history,
      user,
      native(1),
      kept,
      native(2),
      label,
      native(3),
    ]);
  });

  it('renders again after an edit and each next turn sees its own drawing', async () => {
    let s: ReturnType<typeof renderSetup> | undefined;
    const render = titleRenderer(() => {
      if (!s) throw new Error('Render ran before setup.');
      return s.options.project();
    });
    s = renderSetup(
      [
        [call('r1', 'render_chart', { format: 'svg' }), done(1, 'toolCalls')],
        [call('t1', 'text_set', { key: 'title', text: 'Annual revenue' }), done(2, 'toolCalls')],
        [call('r2', 'render_chart', { format: 'svg' }), done(3, 'toolCalls')],
        [done(4)],
      ],
      render,
    );
    const before = titleOf(s.options.project());
    const result = await runReply(s.options);
    const edit = tools([ok('t1', 'text_set', 'Set the title to “Annual revenue”')]);
    expect(render.inputs).toEqual([{ format: 'svg' }, { format: 'svg' }]);
    expect(s.client.requests[1].messages.at(-1)).toEqual(
      tools([ok('r1', 'render_chart', fencedSvg(before))]),
    );
    expect(s.client.requests[3].messages).toEqual([
      ...history,
      user,
      native(1),
      tools([ok('r1', 'render_chart', RECEIPT)]),
      native(2),
      edit,
      native(3),
      tools([ok('r2', 'render_chart', fencedSvg('Annual revenue'))]),
    ]);
    expect(result.messages.at(-2)).toEqual(tools([ok('r2', 'render_chart', RECEIPT)]));
  });

  it('keeps a receipt when an OpenData handoff ends the reply after a render', async () => {
    const render = renderTool(() => ({ ok: true, content: fencedSvg('Revenue'), pngBase64: PNG }));
    const s = renderSetup(
      [
        [call('r1', 'render_chart', { format: 'both' }), done(1, 'toolCalls')],
        [call('q', 'revise_opendata', { question: 'Add 2024' }), done(2, 'toolCalls')],
      ],
      render,
      { mode: 'opendata-edit' },
    );
    const result = await runReply(s.options);
    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [
        ...history,
        user,
        native(1),
        tools([ok('r1', 'render_chart', RECEIPT)]),
        {
          provider: 'openai',
          message: { role: 'assistant', content: 'I’ll check OpenData for a revised table.' },
        },
      ],
      changes: [],
      dataQuestion: 'Add 2024',
    });
  });
});

describe('refused and failed renders', () => {
  it('passes the host refusal back as a tool error and keeps it in history', async () => {
    const message = 'Unknown target "poster". Use one of: preview, instagram-square.';
    const render = renderTool(() => ({ ok: false, message }));
    const s = renderSetup(
      [
        [call('r1', 'render_chart', { format: 'png', target: 'poster' }), done(1, 'toolCalls')],
        [done(2)],
      ],
      render,
    );
    const result = await runReply(s.options);
    const refused = tools([
      refusal('r1', 'render_chart', `render_chart failed: ${message}${REFUSAL_WARNING}`),
    ]);
    expect(s.client.requests[1].messages.at(-1)).toEqual(refused);
    expect(result.messages).toEqual([...history, user, native(1), refused, native(2)]);
  });

  it('refuses arguments that are not JSON without rendering', async () => {
    const render = renderTool(() => ({ ok: true, content: fencedSvg('x') }));
    const s = renderSetup(
      [[call('r1', 'render_chart', '{"format":'), done(1, 'toolCalls')], [done(2)]],
      render,
    );
    await runReply(s.options);
    expect(render.inputs).toEqual([]);
    expect(s.client.requests[1].messages.at(-1)).toEqual(
      tools([
        refusal(
          'r1',
          'render_chart',
          `render_chart failed: Invalid JSON arguments. Send one JSON object that matches the tool's input schema.${REFUSAL_WARNING}`,
        ),
      ]),
    );
  });

  it('stops without another request when the reply is aborted during a render', async () => {
    let s: ReturnType<typeof renderSetup> | undefined;
    const render = renderTool((_input, signal) => {
      s?.controller.abort();
      expect(signal.aborted).toBe(true);
      return { ok: true, content: fencedSvg('late'), pngBase64: PNG };
    });
    s = renderSetup(
      [[call('r1', 'render_chart', { format: 'both' }), done(1, 'toolCalls')]],
      render,
    );
    const result = await runReply(s.options);
    expect(result).toEqual({ ending: { kind: 'stopped' }, messages: history, changes: [] });
    expect(s.client.requests).toHaveLength(1);
  });

  it('rejects the reply when the host returns a PNG that is a data URL', async () => {
    const render = renderTool(() => ({
      ok: true,
      content: '',
      pngBase64: `data:image/png;base64,${PNG}`,
    }));
    const s = renderSetup(
      [[call('r1', 'render_chart', { format: 'png' }), done(1, 'toolCalls')]],
      render,
    );
    const reply = runReply(s.options);
    await expect(reply).rejects.toBeInstanceOf(InvalidRenderOutputError);
    await expect(reply).rejects.toThrow(
      'render_chart returned an unusable PNG: it is a data URL. Send base64 without a data URL prefix.',
    );
  });
});

describe('the request size ceiling', () => {
  const big = 'A'.repeat(2.5 * MIB);

  it('refuses the last render when the next request would pass 4 MiB', async () => {
    const render = renderTool(() => ({ ok: true, content: '', pngBase64: big }));
    const s = renderSetup(
      [
        [
          call('r1', 'render_chart', { format: 'png' }),
          call('r2', 'render_chart', { format: 'png', target: 'instagram-square' }),
          done(1, 'toolCalls'),
        ],
        [done(2)],
      ],
      render,
    );
    const result = await runReply(s.options);
    const oversize = expect.stringMatching(OVERSIZE);
    const sent = s.client.requests[1];
    expect(sent.messages.at(-1)).toEqual(
      tools([ok('r1', 'render_chart', '', big), refusal('r2', 'render_chart', oversize)]),
    );
    expect(turnBodyBytes('openai', sent)).toBeLessThanOrEqual(MAX_TURN_BODY_BYTES);
    expect(result.messages.at(-2)).toEqual(
      tools([ok('r1', 'render_chart', RECEIPT), refusal('r2', 'render_chart', oversize)]),
    );
  });

  it('sends the same size alone after it did not fit beside another render', async () => {
    const render = renderTool(() => ({ ok: true, content: '', pngBase64: big }));
    const request = { format: 'png', targetId: 'builtin:instagram-square' };
    const s = renderSetup(
      [
        [
          call('r1', 'render_chart', { format: 'png' }),
          call('r2', 'render_chart', request),
          done(1, 'toolCalls'),
        ],
        [call('retry', 'render_chart', request), done(2, 'toolCalls')],
        [done(3)],
      ],
      render,
    );
    await runReply(s.options);
    expect(s.client.requests[2].messages.at(-1)).toEqual(
      tools([ok('retry', 'render_chart', '', big)]),
    );
  });

  it('refuses a single render that cannot fit any request', async () => {
    const render = renderTool(() => ({ ok: true, content: '', pngBase64: big + big }));
    const s = renderSetup(
      [[call('r1', 'render_chart', { format: 'png' }), done(1, 'toolCalls')], [done(2)]],
      render,
    );
    await runReply(s.options);
    expect(s.client.requests[1].messages.at(-1)).toEqual(
      tools([refusal('r1', 'render_chart', expect.stringMatching(OVERSIZE))]),
    );
  });
});

describe('a model that refuses image input', () => {
  const imageRefusal = new ProviderError(
    'badRequest',
    'openrouter',
    'No endpoints found that support image input',
    404,
  );

  it('retries the failed turn once without the PNG, then asks for SVG instead of later PNGs', async () => {
    const render = renderTool((input) => ({
      ok: true,
      content: (input as { format: string }).format === 'both' ? fencedSvg('Revenue') : 'PNG only',
      pngBase64: PNG,
    }));
    const client = failingClient([
      [call('r1', 'render_chart', { format: 'both' }), done(1, 'toolCalls')],
      { error: imageRefusal },
      [call('r2', 'render_chart', { format: 'png' }), done(2, 'toolCalls')],
      [done(3)],
    ]);
    const s = renderSetup([], render, { client });
    const result = await runReply(s.options);
    const svgOnly = tools([ok('r1', 'render_chart', fencedSvg('Revenue'))]);
    const noImage = tools([ok('r1', 'render_chart', RECEIPT)]);
    const second = tools([refusal('r2', 'render_chart', NO_IMAGES)]);
    expect(client.requests.map((request) => request.messages)).toEqual([
      [...history, user],
      [...history, user, native(1), tools([ok('r1', 'render_chart', fencedSvg('Revenue'), PNG)])],
      [...history, user, native(1), svgOnly],
      // The second render ran after the refusal, so its PNG is never sent.
      [...history, user, native(1), noImage, native(2), second],
    ]);
    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [...history, user, native(1), noImage, native(2), second, native(3)],
      changes: [],
    });
  });

  it.each([
    [
      'an unrelated bad request',
      new ProviderError('badRequest', 'openai', 'Invalid schema for function text_set.', 400),
      undefined,
    ],
    [
      'a rate limit that mentions images',
      new ProviderError('rateLimit', 'openai', 'Image input is not supported at this rate.', 429),
      undefined,
    ],
    [
      'an image refusal after text streamed',
      imageRefusal,
      [{ type: 'text' as const, delta: 'Looking' }],
    ],
  ])('does not retry %s', async (_name, error, before) => {
    const render = renderTool(() => ({ ok: true, content: '', pngBase64: PNG }));
    const client = failingClient([
      [call('r1', 'render_chart', { format: 'png' }), done(1, 'toolCalls')],
      { error, ...(before ? { before } : {}) },
    ]);
    const s = renderSetup([], render, { client });
    const result = await runReply(s.options);
    expect(result).toEqual({
      ending: { kind: 'providerError', error },
      messages: history,
      changes: [],
    });
    expect(client.requests).toHaveLength(2);
  });

  it('does not retry an image refusal when the turn carried no PNG', async () => {
    const render = renderTool(() => ({ ok: true, content: fencedSvg('Revenue') }));
    const client = failingClient([
      [call('r1', 'render_chart', { format: 'svg' }), done(1, 'toolCalls')],
      { error: imageRefusal },
    ]);
    const s = renderSetup([], render, { client });
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'providerError', error: imageRefusal });
    expect(client.requests).toHaveLength(2);
  });
});

it('refuses an identical render once the model has seen it on the same project', async () => {
  const request = { format: 'png' };
  const s = renderSetup(
    [
      [call('seen', 'render_chart', request), done(1, 'toolCalls')],
      [call('again', 'render_chart', request), done(2, 'toolCalls')],
      [done(3)],
    ],
    renderTool(() => ({ ok: true, content: '', pngBase64: PNG })),
  );
  await runReply(s.options);
  expect(s.client.requests[2].messages.at(-1)).toEqual(
    tools([
      refusal(
        'again',
        'render_chart',
        `render_chart failed: You already made that exact call in this reply. Make a different change or finish.${REFUSAL_WARNING}`,
      ),
    ]),
  );
});
