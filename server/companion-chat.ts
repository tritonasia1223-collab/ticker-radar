import type { Express } from "express";
import { z } from "zod";

// Only the text in this chat is accepted. No page, route, file, database, or tool input.
const chatMessage = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(4000),
}).strict();
const chatRequest = z.object({ messages: z.array(chatMessage).min(1).max(20) }).strict();
const MAX_TRANSCRIPT_CHARS = 12000;
const requests = new Map<string, { count: number; resetAt: number }>();

function outputText(response: unknown): string {
  if (!response || typeof response !== "object" || !("output" in response) || !Array.isArray(response.output)) return "";
  return response.output.flatMap((item: any) => item?.type === "message" && item?.role === "assistant" && Array.isArray(item.content)
    ? item.content.filter((part: any) => part?.type === "output_text" && typeof part.text === "string").map((part: any) => part.text)
    : []).join("\n").trim();
}

export function registerCompanionChatRoutes(app: Express) {
  app.post("/api/companion/chat", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const origin = req.get("origin");
    let sameOrigin = true;
    if (origin) {
      try { sameOrigin = new URL(origin).host === req.get("host"); } catch { sameOrigin = false; }
    }
    if (!sameOrigin) {
      res.status(403).json({ error: "이 사이트에서만 대화할 수 있습니다." }); return;
    }
    const parsed = chatRequest.safeParse(req.body);
    if (!parsed.success || parsed.data.messages.at(-1)?.role !== "user" ||
      parsed.data.messages.reduce((sum, message) => sum + message.content.length, 0) > MAX_TRANSCRIPT_CHARS) {
      res.status(400).json({ error: "대화 형식을 확인해 주세요." }); return;
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      res.status(503).json({ error: "GPT 연결 설정이 아직 완료되지 않았습니다." }); return;
    }

    // A small per-instance guard; platform-level spending limits remain important.
    const address = req.get("x-forwarded-for")?.split(",")[0]?.trim() || req.ip || "unknown";
    const now = Date.now();
    const current = requests.get(address);
    const window = current && current.resetAt > now ? current : { count: 0, resetAt: now + 60_000 };
    if (++window.count > 12) {
      res.status(429).json({ error: "잠시 요청이 많아요. 1분 뒤 다시 시도해 주세요." }); return;
    }
    requests.set(address, window);
    if (requests.size > 1000) for (const [key, value] of requests) if (value.resetAt <= now) requests.delete(key);

    try {
      const upstream = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: process.env.OPENAI_CHAT_MODEL || "gpt-6-luna",
          reasoning: { effort: "none" },
          instructions: "You are 피스, a concise, friendly Korean chat companion. You have no access to the user's app, pages, files, or database. Never claim that you searched or changed app data. Say plainly when a request needs app access you do not have.",
          input: parsed.data.messages,
          max_output_tokens: 600,
          store: false,
          tools: [],
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (!upstream.ok) {
        res.status(upstream.status === 429 ? 429 : 502).json({ error: upstream.status === 429 ? "잠시 요청이 많아요. 조금 뒤 다시 시도해 주세요." : "GPT 응답을 받지 못했습니다. 잠시 뒤 다시 시도해 주세요." }); return;
      }
      const reply = outputText(await upstream.json());
      if (!reply) { res.status(502).json({ error: "GPT가 빈 답변을 반환했습니다. 다시 시도해 주세요." }); return; }
      res.json({ reply });
    } catch {
      res.status(502).json({ error: "GPT 연결에 실패했습니다. 잠시 뒤 다시 시도해 주세요." });
    }
  });
}
