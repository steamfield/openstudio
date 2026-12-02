import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import type { Hono } from "hono";

/**
 * The inbound HTTP request's abort signal must reach the backend calls a tool
 * makes, on both protocol legs: app.ts hands it to createMcpServer, which
 * gives it to the per-request OpenDataAPIClient. Driven through app.fetch so a
 * refactor that drops the signal on either leg fails here.
 */
describe("request abort reaches the backend call", () => {
  let app: Hono;
  const originalNodeEnv = process.env.NODE_ENV;
  let backendCalled: () => void;
  let backendSignal: AbortSignal | undefined;

  beforeAll(async () => {
    process.env.NODE_ENV = "development";
    vi.stubGlobal(
      "fetch",
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          backendSignal = init?.signal ?? undefined;
          backendCalled();
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError"))
          );
        })
    );
    vi.resetModules();
    ({ app } = (await import("../src/app.js")).createApp());
  });

  afterAll(() => {
    vi.unstubAllGlobals();
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    vi.resetModules();
  });

  const ENVELOPE = {
    "io.modelcontextprotocol/protocolVersion": "2026-07-28",
    "io.modelcontextprotocol/clientCapabilities": {},
    "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0" },
  };

  const legs = [
    {
      leg: "legacy",
      headers: {},
      params: { name: "list_categories", arguments: {} },
    },
    {
      leg: "modern (2026-07-28)",
      headers: {
        "Mcp-Protocol-Version": "2026-07-28",
        "Mcp-Method": "tools/call",
        "Mcp-Name": "list_categories",
      },
      params: { name: "list_categories", arguments: {}, _meta: ENVELOPE },
    },
  ];

  it.each(legs)("$leg leg", async ({ headers, params }) => {
    backendSignal = undefined;
    const called = new Promise<void>((resolve) => {
      backendCalled = resolve;
    });
    const inbound = new AbortController();
    const response = app.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          ...headers,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params,
        }),
        signal: inbound.signal,
      })
    );

    await called;
    expect(backendSignal?.aborted).toBe(false);
    inbound.abort();
    await Promise.resolve(response).catch(() => undefined);

    expect(backendSignal?.aborted).toBe(true);
  });
});
