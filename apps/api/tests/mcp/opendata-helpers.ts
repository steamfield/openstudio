import { serve } from "@hono/node-server";
import type { Hono } from "hono";

interface TestServer {
  baseUrl: string;
  close: () => void;
}

export function startTestServer(app: Hono): Promise<TestServer> {
  return new Promise<TestServer>((resolve) => {
    const server = serve({ fetch: app.fetch, port: 0 }, (info) => {
      resolve({
        baseUrl: `http://127.0.0.1:${info.port}`,
        close: () => server.close(),
      });
    });
  });
}
