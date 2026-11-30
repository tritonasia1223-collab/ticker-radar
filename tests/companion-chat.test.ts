import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import express from "express";
import { createServer, request } from "node:http";
import { registerCompanionChatRoutes } from "../server/companion-chat";

const app = express();
app.use(express.json());
const services = {
  search: vi.fn(async () => []),
  read: vi.fn(async () => { throw new Error("unused"); }),
  propose: vi.fn(async () => { throw new Error("unused"); }),
  apply: vi.fn(async () => ({ resource: "intl:test", version: 2, backupId: "backup-id", operation: "operation-id" })),
  backup: vi.fn(async () => ({ resource: "intl:test", doc: { body: "원문" } })),
};
registerCompanionChatRoutes(app, services as any);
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
beforeEach(() => { process.env.OPENAI_API_KEY = "test-only-key"; vi.clearAllMocks(); });
afterEach(() => { vi.unstubAllGlobals(); });

function post(body: unknown, origin?: string, path = "/api/companion/chat"): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = request({ hostname: "127.0.0.1", port, path, method: "POST", headers: {
      "content-type": "application/json", "content-length": Buffer.byteLength(data), ...(origin ? { origin } : {}),
    } }, res => {
      const chunks: Buffer[] = [];
      res.on("data", chunk => chunks.push(Buffer.from(chunk)));
      res.on("end", () => resolve({ status: res.statusCode || 0, body: JSON.parse(Buffer.concat(chunks).toString()) }));
    });
    req.on("error", reject); req.end(data);
  });
}

it("forwards only the supplied chat turns and exposes bounded app tools", async () => {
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
  expect(forwarded.tools.map((tool: any) => tool.name)).toEqual(["search_app", "read_app_field", "propose_text_edit"]);
  expect(forwarded.parallel_tool_calls).toBe(false);
  expect(forwarded).not.toHaveProperty("page");
  expect(forwarded).not.toHaveProperty("database");
});

it("searches stored app data before answering and returns source links", async () => {
  const hit = { resource: "intl:oil", path: ["body"], title: "오일쇼크", section: "국제 연표", excerpt: "1973년 원유 가격", href: "/#/international-timeline", editable: true };
  services.search.mockResolvedValueOnce([hit]);
  const upstream = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ output: [{ type: "function_call", call_id: "call_search", name: "search_app", arguments: '{"query":"오일쇼크"}' }] }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "국제 연표에 있어요." }] }] }) });
  vi.stubGlobal("fetch", upstream);
  const result = await post({ messages: [{ role: "user", content: "오일쇼크 자료 어디 있어?" }] });
  expect(result.status).toBe(200);
  expect(result.body.sources).toEqual([hit]);
  expect(services.search).toHaveBeenCalledWith("오일쇼크");
  const second = JSON.parse(upstream.mock.calls[1][1].body);
  expect(second.input).toContainEqual({ type: "function_call_output", call_id: "call_search", output: JSON.stringify([hit]) });
});

it("prepares an edit without writing, then applies only on the separate user action", async () => {
  const proposal = { id: "da251526-0460-4bb0-bb4b-073d189928b0", resource: "intl:oil", path: ["body"], title: "오일쇼크", section: "국제 연표", href: "/#/international-timeline", version: 1, text: "원문", before: "원문", after: "수정문", find: "원문", replace: "수정문" };
  services.propose.mockResolvedValueOnce(proposal as any);
  const upstream = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ output: [{ type: "function_call", call_id: "call_edit", name: "propose_text_edit", arguments: '{"resource":"intl:oil","path":["body"],"find":"원문","replace":"수정문"}' }] }) });
  vi.stubGlobal("fetch", upstream);
  const prepared = await post({ messages: [{ role: "user", content: "원문을 수정문으로 고쳐줘" }] });
  expect(prepared.status).toBe(200);
  expect(prepared.body.proposal).toEqual(proposal);
  expect(services.apply).not.toHaveBeenCalled();
  const applied = await post({ id: proposal.id, resource: proposal.resource, path: proposal.path, version: proposal.version, before: proposal.before, after: proposal.after, find: proposal.find, replace: proposal.replace }, `http://127.0.0.1:${port}`, "/api/companion/apply");
  expect(applied.status).toBe(200);
  expect(services.apply).toHaveBeenCalledOnce();
});

it("requires the same browser origin for applying edits", async () => {
  const payload = { id: "da251526-0460-4bb0-bb4b-073d189928b0", resource: "intl:oil", path: ["body"], version: 1, before: "a", after: "b", find: "a", replace: "b" };
  expect((await post(payload, undefined, "/api/companion/apply")).status).toBe(403);
  expect((await post(payload, "https://foreign.example", "/api/companion/apply")).status).toBe(403);
  expect(services.apply).not.toHaveBeenCalled();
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
