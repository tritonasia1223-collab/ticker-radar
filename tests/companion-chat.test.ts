import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import express from "express";
import { createServer, request } from "node:http";
import { registerCompanionChatRoutes } from "../server/companion-chat";

const app = express();
app.use(express.json());
registerCompanionChatRoutes(app);
const server = createServer(app);
let port = 0;
const oldKey = process.env.OPENAI_API_KEY;

beforeAll(async () => {
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test port");
  port = address.port;
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  if (oldKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = oldKey;
});
beforeEach(() => { process.env.OPENAI_API_KEY = "test-only-key"; });
afterEach(() => { vi.unstubAllGlobals(); });

function post(body: unknown, origin?: string): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = request({ hostname: "127.0.0.1", port, path: "/api/companion/chat", method: "POST", headers: {
      "content-type": "application/json", "content-length": Buffer.byteLength(data), ...(origin ? { origin } : {}),
    } }, res => {
      const chunks: Buffer[] = [];
      res.on("data", chunk => chunks.push(Buffer.from(chunk)));
      res.on("end", () => resolve({ status: res.statusCode || 0, body: JSON.parse(Buffer.concat(chunks).toString()) }));
    });
    req.on("error", reject); req.end(data);
  });
}

it("forwards only the supplied chat turns, with storage and tools disabled", async () => {
  const upstream = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ output: [
    { type: "message", role: "assistant", content: [{ type: "output_text", text: "안녕하세요!" }] },
  ] }) });
  vi.stubGlobal("fetch", upstream);
  const result = await post({ messages: [{ role: "user", content: "안녕" }] });
  expect(result).toEqual({ status: 200, body: { reply: "안녕하세요!" } });
  const [url, options] = upstream.mock.calls[0];
  expect(url).toBe("https://api.openai.com/v1/responses");
  expect(options.headers.Authorization).toBe("Bearer test-only-key");
  const forwarded = JSON.parse(options.body);
  expect(forwarded.input).toEqual([{ role: "user", content: "안녕" }]);
  expect(forwarded.store).toBe(false);
  expect(forwarded.tools).toEqual([]);
  expect(forwarded).not.toHaveProperty("page");
  expect(forwarded).not.toHaveProperty("database");
});

it("rejects added app context instead of forwarding it", async () => {
  const upstream = vi.fn(); vi.stubGlobal("fetch", upstream);
  expect((await post({ messages: [{ role: "user", content: "안녕" }], pageText: "internal data" })).status).toBe(400);
  expect(upstream).not.toHaveBeenCalled();
});

it("reports missing server configuration without contacting OpenAI", async () => {
  delete process.env.OPENAI_API_KEY;
  const upstream = vi.fn(); vi.stubGlobal("fetch", upstream);
  const result = await post({ messages: [{ role: "user", content: "안녕" }] });
  expect(result.status).toBe(503);
  expect(result.body.error).toMatch(/설정/);
  expect(upstream).not.toHaveBeenCalled();
});
