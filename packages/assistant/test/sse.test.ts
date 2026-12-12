import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import { ANTHROPIC_ORIGIN } from '@openstudio/test-network/anthropic';
import { GEMINI_ORIGIN } from '@openstudio/test-network/gemini';
import { network } from '@openstudio/test-network/node';
import { logOpenAi, OPENAI_BASE, OPENROUTER_BASE } from '@openstudio/test-network/openai';
import OpenAI from 'openai';
import { describe, expect, it } from 'vitest';
import { type Recording, replayRecording, sseResponse } from './sse';

const RECORDINGS = path.join(import.meta.dirname, 'recordings');

function loadRecording(relativePath: string): Recording {
  return JSON.parse(readFileSync(path.join(RECORDINGS, relativePath), 'utf8')) as Recording;
}

/** Answers the origin or base `url` with the recording for the rest of the test. */
function replay(url: string, recording: Recording): void {
  network.use(replayRecording(`${url}/*`, recording));
}

async function readChunks(response: Response): Promise<string[]> {
  if (!response.body) return [];
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(decoder.decode(value));
  }
  return chunks;
}

describe('replayRecording and sseResponse', () => {
  it('records a documentation URL for every documented fixture', () => {
    const files = readdirSync(RECORDINGS, { recursive: true, encoding: 'utf8' }).filter((name) =>
      name.endsWith('.json'),
    );
    const records = files.map((name) => ({ name, recording: loadRecording(name) }));
    expect(
      records.map(({ name, recording }) => ({
        name,
        valid:
          recording.source === undefined ||
          (recording.source === 'documented' &&
            typeof recording.docs === 'string' &&
            recording.docs.startsWith('https://')),
      })),
    ).toEqual(files.map((name) => ({ name, valid: true })));
  });

  it('replays the live DeepSeek recording through the OpenAI SDK and records both request bodies', async () => {
    const recording = loadRecording('openrouter/sdk-deepseek-v4.1-flash-tool-call.json');
    replay(OPENROUTER_BASE, recording);
    const sent = logOpenAi(network, [OPENROUTER_BASE]);
    const client = new OpenAI({
      apiKey: 'test',
      baseURL: OPENROUTER_BASE,
      maxRetries: 0,
      dangerouslyAllowBrowser: true,
    });

    const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
      {
        type: 'function',
        function: {
          name: 'set_title',
          description: 'Set the chart title.',
          parameters: {
            type: 'object',
            properties: { title: { type: 'string' } },
            required: ['title'],
            additionalProperties: false,
          },
        },
      },
    ];

    const firstMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      {
        role: 'user',
        content:
          'Call set_title exactly once with title "Provider spike". After receiving the tool result, confirm the title in one sentence. Do not call another tool.',
      },
    ];

    const turn1Stream = await client.chat.completions.create({
      model: 'deepseek/deepseek-v4.1-flash-1017',
      messages: firstMessages,
      stream: true,
      stream_options: { include_usage: true },
      tools,
    });

    let callId = '';
    let callName = '';
    let rawArgs = '';
    let finishReason1: string | null = null;
    let usage1: unknown;

    for await (const chunk of turn1Stream) {
      const choice = chunk.choices[0];
      const toolDelta = choice?.delta.tool_calls?.[0];
      if (toolDelta?.id) callId = toolDelta.id;
      if (toolDelta?.function?.name) callName = toolDelta.function.name;
      if (toolDelta?.function?.arguments) rawArgs += toolDelta.function.arguments;
      if (choice?.finish_reason) finishReason1 = choice.finish_reason;
      if (chunk.usage) usage1 = chunk.usage;
    }

    expect({
      id: callId,
      name: callName,
      arguments: JSON.parse(rawArgs),
      finishReason: finishReason1,
      usage: usage1,
    }).toEqual({
      id: 'redacted-id-2',
      name: 'set_title',
      arguments: { title: 'Provider spike' },
      finishReason: 'tool_calls',
      usage: {
        prompt_tokens: 321,
        completion_tokens: 40,
        total_tokens: 361,
        cost: 0.000036075,
        is_byok: false,
        prompt_tokens_details: {
          cached_tokens: 0,
          cache_write_tokens: 0,
          audio_tokens: 0,
          video_tokens: 0,
        },
        cost_details: {
          upstream_inference_cost: 0.000036075,
          upstream_inference_prompt_cost: 0.000024075,
          upstream_inference_completions_cost: 0.000012,
        },
        completion_tokens_details: {
          reasoning_tokens: 0,
          image_tokens: 0,
          audio_tokens: 0,
        },
      },
    });

    const secondMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      ...firstMessages,
      {
        role: 'assistant',
        content: '',
        tool_calls: [
          {
            id: callId,
            type: 'function',
            function: { name: callName, arguments: rawArgs },
          },
        ],
      },
      {
        role: 'tool',
        tool_call_id: callId,
        content: 'Title set',
      },
    ];

    const turn2Stream = await client.chat.completions.create({
      model: 'deepseek/deepseek-v4.1-flash-1017',
      messages: secondMessages,
      stream: true,
      stream_options: { include_usage: true },
      tools,
    });

    let answer = '';
    let finishReason2: string | null = null;
    for await (const chunk of turn2Stream) {
      const choice = chunk.choices[0];
      if (choice?.delta.content) answer += choice.delta.content;
      if (choice?.finish_reason) finishReason2 = choice.finish_reason;
    }

    expect(answer).toBe('The chart title has been set to "Provider spike".');
    expect(finishReason2).toBe('stop');

    const requests = await sent.sent();
    expect(requests).toHaveLength(2);
    expect(requests[0].url).toBe(`${OPENROUTER_BASE}/chat/completions`);
    expect(requests[0].headers.authorization).toBe('Bearer test');
    expect(requests[0].body).toEqual({
      model: 'deepseek/deepseek-v4.1-flash-1017',
      messages: firstMessages,
      stream: true,
      stream_options: { include_usage: true },
      tools,
    });
    expect(requests[1].url).toBe(`${OPENROUTER_BASE}/chat/completions`);
    expect(requests[1].headers.authorization).toBe('Bearer test');
    expect(requests[1].body).toEqual({
      model: 'deepseek/deepseek-v4.1-flash-1017',
      messages: secondMessages,
      stream: true,
      stream_options: { include_usage: true },
      tools,
    });
  });

  it('delivers each recorded frame as its own stream chunk and serves exchanges in order', async () => {
    const recording = loadRecording('openrouter/sdk-deepseek-v4.1-flash-tool-call.json');
    replay(OPENROUTER_BASE, recording);
    const frames = (index: number) => recording.exchanges[index].events.map((event) => event.frame);

    const first = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ turn: 1 }),
    });
    expect(first.status).toBe(200);
    expect(await first.text()).toBe(frames(0).join(''));

    const second = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ turn: 2 }),
    });
    expect(second.status).toBe(200);
    expect(await second.text()).toBe(frames(1).join(''));

    // Chunk boundaries are read from the response `replayRecording` builds each exchange from:
    // over the network a loaded host may merge chunks, so only this read is deterministic.
    for (const exchange of recording.exchanges) {
      const exchangeFrames = exchange.events.map((event) => event.frame);
      expect(await readChunks(sseResponse(exchangeFrames, exchange.status))).toEqual(
        exchangeFrames,
      );
    }
  });

  it('throws an error naming the exchange count when called beyond the recorded exchanges', async () => {
    const recording = loadRecording('openrouter/sdk-deepseek-v4.1-flash-tool-call.json');
    replay(OPENROUTER_BASE, recording);
    const post = () => fetch(`${OPENROUTER_BASE}/chat/completions`, { method: 'POST' });

    await post();
    await post();

    const exhausted = await post();
    expect(exhausted.status).toBe(500);
    expect(await exhausted.text()).toMatch(/2 exchange/);
  });

  it('builds hand-crafted SSE and HTTP JSON error responses through sseResponse', async () => {
    const frames = ['data: {"step":1}\n\n', 'data: {"step":2}\n\n', 'data: [DONE]\n\n'];
    const ok = sseResponse(frames);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
    expect(await readChunks(ok)).toEqual(frames);

    const errorBody = '{"error":{"message":"Overloaded"}}';
    const failed = sseResponse([errorBody], 529);
    expect(failed.status).toBe(529);
    expect(failed.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(await failed.json()).toEqual({ error: { message: 'Overloaded' } });
  });

  it('replays documented Anthropic, Gemini, OpenAI and OpenRouter fixtures cleanly through the official SDKs', async () => {
    const anthropicThinking = loadRecording('anthropic/tool-call-thinking.json');
    expect(anthropicThinking.source).toBe('documented');
    expect(anthropicThinking.docs).toMatch(/^https:\/\//);
    replay(ANTHROPIC_ORIGIN, anthropicThinking);
    const anthropic = new Anthropic({
      apiKey: 'test',
      maxRetries: 0,
      dangerouslyAllowBrowser: true,
    });
    const antTurn1 = await anthropic.messages.create({
      model: 'claude-sonnet-5-5',
      max_tokens: 4096,
      stream: true,
      messages: [{ role: 'user', content: 'Set the chart title to Quarterly Revenue.' }],
    });
    const antEvents: string[] = [];
    let antJson = '';
    let antSignature = '';
    for await (const event of antTurn1) {
      antEvents.push(event.type);
      if (event.type === 'content_block_delta') {
        if (event.delta.type === 'input_json_delta') antJson += event.delta.partial_json;
        if (event.delta.type === 'signature_delta') antSignature += event.delta.signature;
      }
    }
    expect(antEvents).toContain('message_stop');
    expect(JSON.parse(antJson)).toEqual({ field: 'title', value: 'Quarterly Revenue' });
    expect(antSignature).toBe('EqQBCgIYAhIMredactedThinkingSignature1');

    replay(ANTHROPIC_ORIGIN, loadRecording('anthropic/error-overloaded.json'));
    const antErrorClient = new Anthropic({
      apiKey: 'test',
      maxRetries: 0,
      dangerouslyAllowBrowser: true,
    });
    await expect(
      antErrorClient.messages.create({
        model: 'claude-sonnet-5-5',
        max_tokens: 4096,
        stream: true,
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    ).rejects.toMatchObject({ status: 529 });

    const geminiFixture = loadRecording('gemini/tool-call-thought-signature.json');
    expect(geminiFixture.source).toBe('documented');
    expect(geminiFixture.docs).toMatch(/^https:\/\//);
    replay(GEMINI_ORIGIN, geminiFixture);
    const gemini = new GoogleGenAI({
      apiKey: 'test',
      httpOptions: { apiVersion: 'v1beta', retryOptions: { attempts: 1 } },
    });
    const gemStream = await gemini.models.generateContentStream({
      model: 'gemini-3.8-flash',
      contents: [{ role: 'user', parts: [{ text: 'Set the chart title to Quarterly Revenue.' }] }],
    });
    const gemParts: unknown[] = [];
    for await (const chunk of gemStream) {
      gemParts.push(...(chunk.candidates?.[0]?.content?.parts ?? []));
    }
    expect(gemParts).toEqual([
      {
        functionCall: {
          name: 'text_set',
          args: { field: 'title', value: 'Quarterly Revenue' },
        },
        thoughtSignature: 'EjQKQnVpbHQtaW4tdGhvdWdodC1zaWduYXR1cmUtcmVkYWN0ZWQtMQ==',
      },
    ]);

    const openaiParallel = loadRecording('openai/two-parallel-calls.json');
    expect(openaiParallel.source).toBe('documented');
    replay(OPENAI_BASE, openaiParallel);
    const openai = new OpenAI({
      apiKey: 'test',
      maxRetries: 0,
      dangerouslyAllowBrowser: true,
    });
    const oaiStream = await openai.chat.completions.create({
      model: 'gpt-6.1-sol',
      stream: true,
      stream_options: { include_usage: true },
      messages: [{ role: 'user', content: 'Set titles' }],
    });
    const argsByIndex = new Map<number, string>();
    for await (const chunk of oaiStream) {
      for (const call of chunk.choices[0]?.delta.tool_calls ?? []) {
        argsByIndex.set(
          call.index,
          (argsByIndex.get(call.index) ?? '') + (call.function?.arguments ?? ''),
        );
      }
    }
    expect(JSON.parse(argsByIndex.get(0) ?? '')).toEqual({
      field: 'title',
      value: 'Quarterly Revenue',
    });
    expect(JSON.parse(argsByIndex.get(1) ?? '')).toEqual({
      axis: 'y',
      title: 'USD (millions)',
    });

    replay(OPENROUTER_BASE, loadRecording('openrouter/error-402.json'));
    const orClient = new OpenAI({
      apiKey: 'test',
      baseURL: 'https://openrouter.ai/api/v1',
      maxRetries: 0,
      dangerouslyAllowBrowser: true,
    });
    await expect(
      orClient.chat.completions.create({
        model: 'deepseek/deepseek-v4.1-flash-1017',
        stream: true,
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    ).rejects.toMatchObject({ status: 402 });
  });
});
