import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { startTestServer } from "./helpers.js";

// HTTP-level behavior around /mcp that the protocol tests don't reach: CORS
// for 2026-07-28 browser clients and the request body ceiling.

describe("MCP HTTP hardening", () => {
  let baseUrl: string;
  let close: () => void;

  beforeAll(async () => {
    vi.resetModules();
    const { createApp } = await import("../src/app.js");
    ({ baseUrl, close } = await startTestServer(createApp().app));
  });

  afterAll(() => {
    close();
    vi.resetModules();
  });

  // The 2026-07-28 client sends Mcp-Method and Mcp-Name on every modern POST.
  // A browser preflight that doesn't allow them never reaches us.
  it("allows the 2026-07-28 request headers in a CORS preflight", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:6274",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers":
          "content-type,mcp-protocol-version,mcp-method,mcp-name",
      },
    });
    const allowed = (
      res.headers.get("access-control-allow-headers") ?? ""
    ).toLowerCase();
    for (const h of ["mcp-protocol-version", "mcp-method", "mcp-name"]) {
      expect(allowed).toContain(h);
    }
  });

  it("exposes WWW-Authenticate so browser clients can read the 401 challenge", async () => {
    const res = await fetch(`${baseUrl}/health`, {
      headers: { Origin: "http://localhost:6274" },
    });
    expect(
      (res.headers.get("access-control-expose-headers") ?? "").toLowerCase()
    ).toContain("www-authenticate");
  });

  it("rejects a body over 4 MiB with 413 before parsing it", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: { pad: "x".repeat(5 * 1024 * 1024) },
      }),
    });
    expect(res.status).toBe(413);
    const body = await res.json();
    expect(body.error?.message).toContain("too large");
  });
});
