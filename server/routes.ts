import { registerMeetingRoutes } from "./meetings/routes.js";
import { registerArchiveRoutes } from "./archive/routes.js";
import {registerMeetingMcp} from './meetings/mcp.js';
import { registerCreditRoutes } from "./credit/routes.js";
import { registerCompanionChatRoutes } from "./companion-chat.js";
import type { Express } from "express";
import { storage } from "./storage.js";
import { collectAll } from "./apify.js";
import { seedDummy } from "./seed.js";
import { insertAccountSchema } from "../shared/schema.js";
import { listFlows, upsertFlow, deleteFlow, patchNode, setInsight, listLinks, addLink, deleteLink, getSetting, setSetting, FlowConflictError, NodeNotFoundError, type FlowInput } from "./capitalism.js";
import { cloOverview } from "./clo.js";
import { cloMacro } from "./clo-macro.js";
import { fedOverview } from "./fed.js";
import { monthBounds, treasuryTransactions } from "./treasury-transactions.js";
import { liquidityContext, liquidityAuctions } from "./liquidity-beta.js";
import { treasuryFlow } from "./treasury-flow.js";
import { z } from "zod";
import { registerCollaborationRoutes } from "./cap-collaboration.js";

// Writes that hit Apify (and run for a long time) must not run on Vercel's
// serverless functions — they'd time out. Collection runs from a local/worker
// process instead (see script/collect.ts). DEPLOY_TARGET=vercel disables them.
const COLLECTION_DISABLED = process.env.DEPLOY_TARGET === "vercel";

export function registerRoutes(app: Express) {
  registerMeetingRoutes(app);
  registerArchiveRoutes(app);
  registerMeetingMcp(app);
  registerCompanionChatRoutes(app);
  registerCreditRoutes(app);
  registerCollaborationRoutes(app);
  // Old, already-open clients must not bypass the collaboration protocol after deployment.
  app.use("/api/capitalism", (req, res, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && /^\/(flows|settings)(\/|$)/.test(req.path)) {
      res.status(428).json({ error: "협업 편집 기능이 업데이트되었습니다. 작성 내용을 복사해 보관한 뒤 새로고침하세요." }); return;
    }
    next();
  });
  // CDN edge caching for collect-driven read endpoints. The data changes only when the
  // collector runs (weekly cron / manual 갱신), so let Vercel serve cached JSON from the
  // edge — repeat and multi-user loads skip the function entirely. Clients bucket their
  // from/to to the hour so these URLs are stable enough to actually hit the cache.
  const EDGE_CACHE = "public, s-maxage=300, stale-while-revalidate=3600";
  app.use((req, res, next) => {
    if (req.method === "GET" && req.path.startsWith("/api/")) {
      const p = req.path;
      if (
        p.startsWith("/api/insider/") || p.startsWith("/api/congress/") ||
        p === "/api/surge" || p === "/api/sector-map" || p === "/api/tickers"
      ) {
        res.set("Cache-Control", EDGE_CACHE);
      }
    }
    next();
  });

  // ---- Accounts ----
  app.get("/api/accounts", async (_req, res) => {
    res.json(await storage.listAccounts());
  });

  app.post("/api/accounts", async (req, res) => {
    try {
      const parsed = insertAccountSchema.parse(req.body);
      const existing = await storage.getAccountByHandle(parsed.handle);
      if (existing) return res.status(409).json({ error: "이미 추적 중인 계정입니다." });
      const a = await storage.createAccount(parsed);
      res.status(201).json(a);
    } catch (e: any) {
      res.status(400).json({ error: e?.errors ?? String(e?.message || e) });
    }
  });

  app.patch("/api/accounts/:id", async (req, res) => {
    const id = Number(req.params.id);
    const patch = z.object({ active: z.boolean().optional(), note: z.string().nullable().optional(), displayName: z.string().nullable().optional() }).parse(req.body);
    const a = await storage.updateAccount(id, patch as any);
    if (!a) return res.status(404).json({ error: "not found" });
    res.json(a);
  });

  app.delete("/api/accounts/:id", async (req, res) => {
    await storage.deleteAccount(Number(req.params.id));
    res.status(204).end();
  });

  // ---- Surge / discovery ----
  app.get("/api/surge", async (req, res) => {
    const windowHours = Number(req.query.windowHours ?? 24);
    const minAccounts = Number(req.query.minAccounts ?? 2);
    const market = req.query.market === "kr" ? "kr" : "us";
    res.json(await storage.surge(windowHours, minAccounts, market));
  });

  // Sector treemap for the discovery dashboard (sized by mentions, colored by surge).
  app.get("/api/sector-map", async (req, res) => {
    const windowHours = Number(req.query.windowHours ?? 24);
    const market = req.query.market === "kr" ? "kr" : "us";
    res.json(await storage.sectorMap(windowHours, market));
  });

  // ---- 관심종목등록 상위 (KIS daily snapshots) ----
  app.get("/api/interest/today", async (_req, res) => res.json(await storage.interestToday()));
  app.get("/api/interest/trend", async (req, res) => {
    const days = Math.min(Number(req.query.days ?? 30), 120);
    res.json(await storage.interestTrend(days));
  });

  app.get("/api/symbols/:symbol/timeline", async (req, res) => {
    const days = Number(req.query.days ?? 14);
    res.json(await storage.symbolTimeline(req.params.symbol, days));
  });

  app.get("/api/symbols/:symbol/tweets", async (req, res) => {
    const limit = Number(req.query.limit ?? 30);
    res.json(await storage.tweetsForSymbol(req.params.symbol, limit));
  });

  // "왜 뜨나" 뉴스 레포트 (Gemini 그라운딩, CLI로 미리 생성된 캐시)
  app.get("/api/symbols/:symbol/report", async (req, res) => {
    res.json(await storage.getReport(req.params.symbol));
  });

  // ---- Tweets feed ----
  app.get("/api/tweets", async (req, res) => {
    res.json(await storage.recentTweets(Number(req.query.limit ?? 50)));
  });

  // ---- Collection ----
  app.post("/api/collect", async (_req, res) => {
    if (COLLECTION_DISABLED) {
      return res.status(501).json({
        ok: false,
        error: "수집은 이 배포에서 비활성화되어 있습니다. 로컬에서 `npm run collect`로 실행하세요.",
      });
    }
    const r = await collectAll();
    res.json(r);
  });

  // '갱신' 버튼 → GitHub Actions(collect.yml)을 workflow_dispatch로 트리거. Vercel 함수는
  // 10초 제한이라 직접 수집 못 돌리므로, GH 러너가 돌려 같은 Supabase에 기록한다.
  app.post("/api/collect/trigger", async (_req, res) => {
    const token = process.env.GH_DISPATCH_TOKEN;
    if (!token) return res.status(501).json({ ok: false, error: "GH_DISPATCH_TOKEN 미설정 (Vercel 환경변수에 GitHub 토큰 추가 필요)" });
    const repo = process.env.GH_REPO || "tritonasia1223-collab/ticker-radar";
    const workflow = process.env.GH_WORKFLOW || "collect.yml";
    const ref = process.env.GH_REF || "master";

    // 과도한 트리거 방지: 최근 90초 내 시작된 수집이 있으면 막는다.
    const recent = await storage.recentSyncLogs(1);
    if (recent[0] && Date.now() - recent[0].startedAt < 90_000) {
      return res.status(429).json({ ok: false, error: "방금 수집을 시작했어요. 잠시 후 다시 시도하세요." });
    }
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/vnd.github+json",
          "x-github-api-version": "2022-11-28",
          "user-agent": "ticker-radar",
        },
        body: JSON.stringify({ ref }),
      });
      if (r.status === 204) return res.json({ ok: true });
      return res.status(502).json({ ok: false, error: `GitHub ${r.status}: ${(await r.text()).slice(0, 200)}` });
    } catch (e: any) {
      return res.status(502).json({ ok: false, error: String(e?.message || e) });
    }
  });

  app.get("/api/sync-logs", async (req, res) => {
    res.json(await storage.recentSyncLogs(Number(req.query.limit ?? 20)));
  });

  // ---- Stats ----
  app.get("/api/stats", async (_req, res) => {
    res.json(await storage.counts());
  });

  // ---- Settings ----
  app.get("/api/settings", async (_req, res) => {
    const token = await storage.getSetting("apify_token");
    res.json({
      hasToken: !!(process.env.APIFY_TOKEN || token),
      tokenSource: process.env.APIFY_TOKEN ? "env" : token ? "db" : "none",
      actor: (await storage.getSetting("apify_actor")) || "apidojo~tweet-scraper",
      maxTweetsPerHandle: Number((await storage.getSetting("max_tweets_per_handle")) || 30),
    });
  });

  app.post("/api/settings", async (req, res) => {
    const body = z.object({
      apifyToken: z.string().optional(),
      actor: z.string().optional(),
      maxTweetsPerHandle: z.number().int().positive().optional(),
    }).parse(req.body);
    if (body.apifyToken !== undefined && body.apifyToken !== "") await storage.setSetting("apify_token", body.apifyToken);
    if (body.actor !== undefined) await storage.setSetting("apify_actor", body.actor);
    if (body.maxTweetsPerHandle !== undefined) await storage.setSetting("max_tweets_per_handle", String(body.maxTweetsPerHandle));
    res.json({ ok: true });
  });

  // ---- Tickers (for name-matching dictionary) ----
  app.get("/api/tickers", async (_req, res) => res.json(await storage.listTickers()));
  app.post("/api/tickers", async (req, res) => {
    const t = z.object({
      symbol: z.string().min(1).transform((s) => s.toUpperCase()),
      companyName: z.string().nullable().optional(),
      aliases: z.array(z.string()).optional(),
      exchange: z.string().nullable().optional(),
    }).parse(req.body);
    await storage.upsertTicker({
      symbol: t.symbol, companyName: t.companyName ?? null,
      aliases: JSON.stringify(t.aliases ?? []), exchange: t.exchange ?? null,
    });
    res.json({ ok: true });
  });

  // ---- Congress / politician trading ----
  app.get("/api/congress/politicians", async (_req, res) => res.json(await storage.listPoliticians()));
  app.get("/api/congress/committees", async (_req, res) => res.json(await storage.listCommittees()));
  app.get("/api/congress/trades", async (req, res) => {
    const from = req.query.from ? Number(req.query.from) : undefined;
    const to = req.query.to ? Number(req.query.to) : undefined;
    const committee = req.query.committee ? String(req.query.committee) : undefined;
    res.json(await storage.politicalTrades({ fromMs: from, toMs: to, committeeId: committee }));
  });
  app.get("/api/congress/sectors", async (_req, res) => res.json(await storage.listTickerSectors()));

  // ---- Insider trading (Form 4) ----
  app.get("/api/insider/ranking", async (req, res) => {
    const from = req.query.from ? Number(req.query.from) : undefined;
    const to = req.query.to ? Number(req.query.to) : undefined;
    res.json(await storage.insiderRanking({ fromMs: from, toMs: to }));
  });
  app.get("/api/insider/ticker/:symbol", async (req, res) => {
    const from = req.query.from ? Number(req.query.from) : undefined;
    const to = req.query.to ? Number(req.query.to) : undefined;
    res.json(await storage.insiderTradesForSymbol(req.params.symbol, { fromMs: from, toMs: to }));
  });
  app.get("/api/insider/insider/:slug", async (req, res) => {
    const from = req.query.from ? Number(req.query.from) : undefined;
    const to = req.query.to ? Number(req.query.to) : undefined;
    res.json(await storage.insiderTradesForInsider(req.params.slug, { fromMs: from, toMs: to }));
  });
  app.get("/api/insider/clusters", async (req, res) => {
    const from = req.query.from ? Number(req.query.from) : undefined;
    const to = req.query.to ? Number(req.query.to) : undefined;
    const windowDays = req.query.window ? Number(req.query.window) : undefined;
    res.json(await storage.insiderClusters({ fromMs: from, toMs: to, windowDays }));
  });
  app.get("/api/insider/sectors", async (_req, res) => res.json(await storage.listTickerSectors()));

  // ---- 자본주의 경제사 타임라인 (격리 도메인) ----
  const capTableSchema = z.object({
    title: z.string().optional(),
    widths: z.array(z.number()),
    cells: z.array(z.array(z.string())),
  });
  const capNodeSchema = z.object({
    nodeKey: z.string().min(1),
    kind: z.enum(["cause", "event", "effect", "result"]),
    inLabel: z.string().nullable().optional(),
    text: z.string(), // 빈 텍스트 허용 — 표/메모만 있는 노드 보존(클라이언트가 진짜 빈 노드는 이미 제외)
    ref: z.string().nullable().optional(),
    refBlue: z.string().nullable().optional(),
    col: z.enum(["center", "left", "right"]).nullable().optional(),
    table: capTableSchema.nullable().optional(),
  });
  const capChartSchema = z.object({ series: z.string(), from: z.number(), to: z.number() });
  const capImageSchema = z.object({ src: z.string(), alt: z.string().optional() });
  const capHtmlSchema = z.object({ src: z.string(), height: z.number().optional() });
  const capBlockSchema = z.discriminatedUnion("type", [
    z.object({ type: z.literal("text"), text: z.string() }),
    z.object({ type: z.literal("table"), table: capTableSchema }),
    z.object({ type: z.literal("image"), image: capImageSchema }),
    z.object({ type: z.literal("chart"), chart: capChartSchema }),
    z.object({ type: z.literal("html"), html: capHtmlSchema }), // 미니앱(iframe srcDoc) 블록 — 빠져 있어 저장 400 나던 것 보정
    z.object({ type: z.literal("divider") }),                   // 구분선(데이터 없음)
  ]);
  const capInsightSchema = z.object({
    text: z.string(),
    charts: z.array(capChartSchema),
    tables: z.array(capTableSchema).optional(),
    blocks: z.array(capBlockSchema).optional(),
  });
  const capFlowInputSchema = z.object({
    baseVersion: z.number().optional(), // 낙관적 동시성: 불러온 시점 버전(없으면 검사 생략)
    slug: z.string().min(1),
    date: z.string().min(1),
    endDate: z.string().nullable().optional(), // 있으면 기간 이벤트
    year: z.number().int(),
    title: z.string().min(1),
    category: z.enum(["정치", "경제", "사회"]).default("경제"),
    layout: z.enum(["stack", "branch"]).default("stack"),
    insight: capInsightSchema.nullable().optional(),
    sortOrder: z.number().int().optional(),
    nodes: z.array(capNodeSchema),
    edges: z.array(z.object({ from: z.string(), to: z.string() })),
  });
  // 세분화 저장: 단일 노드 '내용'만(위상·insight 불변). 모든 필드 optional — 준 것만 갱신.
  const capNodePatchSchema = z.object({
    kind: z.enum(["cause", "event", "effect", "result"]).optional(),
    inLabel: z.string().nullable().optional(),
    text: z.string().optional(),
    ref: z.string().nullable().optional(),
    refBlue: z.string().nullable().optional(),
    col: z.enum(["center", "left", "right"]).nullable().optional(),
    table: capTableSchema.nullable().optional(),
  });

  app.get("/api/capitalism/flows", async (_req, res) => {
    res.json(await listFlows());
  });
  app.post("/api/capitalism/flows", async (req, res) => {
    try {
      const parsed = capFlowInputSchema.parse(req.body) as FlowInput;
      res.json(await upsertFlow(parsed));
    } catch (e: any) {
      // 낙관적 동시성 충돌 → 409. 클라는 이걸 받고 최신본을 다시 불러온 뒤 사용자에게 알린다.
      if (e instanceof FlowConflictError) {
        res.status(409).json({ error: "이 카드가 다른 곳에서 먼저 수정됐습니다.", conflict: true, currentVersion: e.currentVersion });
        return;
      }
      res.status(400).json({ error: e?.errors ?? String(e?.message || e) });
    }
  });
  app.delete("/api/capitalism/flows/:slug", async (req, res) => {
    await deleteFlow(req.params.slug);
    res.status(204).end();
  });
  // 세분화 저장 ①: 단일 노드 내용만. 다른 노드 편집과 충돌 없음 → 버전검사 없음. { updatedAt } 반환.
  app.patch("/api/capitalism/flows/:slug/nodes/:nodeKey", async (req, res) => {
    try {
      const patch = capNodePatchSchema.parse(req.body);
      res.json(await patchNode(req.params.slug, req.params.nodeKey, patch));
    } catch (e: any) {
      // 대상 노드가 서버에 없음 → 404. 클라는 이걸 받고 구조 저장(full POST)으로 재반영한다.
      if (e instanceof NodeNotFoundError) { res.status(404).json({ error: "노드 없음", notFound: true }); return; }
      res.status(400).json({ error: e?.errors ?? String(e?.message || e) });
    }
  });
  // 세분화 저장 ②: 인사이트 블롭만(이미지 등 큰 blocks 는 이 경로로만). { updatedAt } 반환.
  app.put("/api/capitalism/flows/:slug/insight", async (req, res) => {
    try {
      const insight = capInsightSchema.nullable().parse(req.body?.insight ?? null);
      res.json(await setInsight(req.params.slug, insight));
    } catch (e: any) {
      res.status(400).json({ error: e?.errors ?? String(e?.message || e) });
    }
  });

  // ---- 보드 전역 화살표(링크): 카드 내/간 드래그앤드롭 연결 ----
  const capLinkInputSchema = z.object({
    fromSlug: z.string().min(1),
    fromKey: z.string().min(1),
    toSlug: z.string().min(1),
    toKey: z.string().min(1),
  });
  app.get("/api/capitalism/links", async (_req, res) => {
    res.json(await listLinks());
  });
  app.post("/api/capitalism/links", async (req, res) => {
    try {
      const parsed = capLinkInputSchema.parse(req.body);
      res.json(await addLink(parsed));
    } catch (e: any) {
      res.status(400).json({ error: e?.errors ?? String(e?.message || e) });
    }
  });
  app.delete("/api/capitalism/links/:id", async (req, res) => {
    await deleteLink(Number(req.params.id));
    res.status(204).end();
  });

  // ---- app-level 설정(키-값): 메타 테제 등 ----
  app.get("/api/capitalism/settings/:key", async (req, res) => {
    res.json({ value: await getSetting(req.params.key) });
  });
  app.put("/api/capitalism/settings/:key", async (req, res) => {
    const value = typeof req.body?.value === "string" ? req.body.value : null;
    await setSetting(req.params.key, value);
    res.json({ ok: true });
  });

  // ---- CLO 모니터 (라이브 프리뷰, DB 무접촉 — server/clo.ts) ----
  app.get("/api/clo/overview", async (req, res) => {
    try {
      res.json(await cloOverview(req.query.force === "1"));
    } catch (e: any) {
      res.status(500).json({ error: String(e?.message || e) });
    }
  });
  app.get("/api/clo/macro", async (req, res) => {
    try {
      res.json(await cloMacro(req.query.force === "1"));
    } catch (e: any) {
      res.status(500).json({ error: String(e?.message || e) });
    }
  });

  // ---- Fed 대차대조표(H.4.1) — fed_balance_sheet 읽기, 파생계산은 server/fed.ts ----
  app.get("/api/fed/overview", async (_req, res) => {
    try {
      res.json(await fedOverview());
    } catch (e: any) {
      res.status(500).json({ error: String(e?.message || e) });
    }
  });

  // Loaded only when the additional transaction waterfall is opened.
  app.get("/api/fed/treasury-transactions", async (req, res) => {
    const month = typeof req.query.month === "string" ? req.query.month : "";
    try { monthBounds(month); } catch { return res.status(400).json({ error: "조회 월을 YYYY-MM 형식으로 지정하세요." }); }
    try {
      const data = await treasuryTransactions(month);
      res.setHeader("Cache-Control", Object.keys(data.errors).length ? "no-store" : "public, max-age=300, s-maxage=21600");
      res.json(data);
    } catch {
      res.status(502).json({ error: "공식 거래 자료를 불러오지 못했습니다." });
    }
  });

  // ---- 미국 유동성(베타) — 라이브 조회 + 6시간 캐시. DB 미사용. server/liquidity-beta.ts ----
  app.get("/api/liquidity/context", async (_req, res) => {
    try {
      const data = await liquidityContext();
      res.setHeader("Cache-Control", Object.keys(data.errors).length ? "no-store" : "public, max-age=300, s-maxage=21600");
      res.json(data);
    } catch {
      res.status(502).json({ error: "맥락 지표를 불러오지 못했습니다." });
    }
  });
  app.get("/api/liquidity/auctions", async (req, res) => {
    const basis = String(req.query.basis ?? "settlement");
    if (basis !== "auction" && basis !== "settlement") return res.status(400).json({ error: "basis 는 auction 또는 settlement 이어야 합니다." });
    const months = Number(req.query.months ?? 3);
    const weeks = req.query.weeks === undefined ? undefined : Number(req.query.weeks);
    const offset = Number(req.query.offset ?? 0);
    const asOf = req.query.asOf === undefined ? new Date().toISOString().slice(0, 10) : String(req.query.asOf);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || !Number.isFinite(Date.parse(asOf)) || new Date(asOf).toISOString().slice(0, 10) !== asOf || asOf > new Date().toISOString().slice(0, 10)) return res.status(400).json({ error: "기준일을 확인하세요." });
    if (months !== 1 && months !== 3) return res.status(400).json({ error: "months 는 1 또는 3 이어야 합니다." });
    if (weeks !== undefined && weeks !== 1 && weeks !== 4 && weeks !== 13) return res.status(400).json({ error: "weeks 는 1, 4 또는 13 이어야 합니다." });
    if (offset !== 0 && offset !== 1) return res.status(400).json({ error: "offset 은 0 또는 1 이어야 합니다." });
    try {
      const data = await liquidityAuctions(months, offset, asOf, weeks, basis);
      res.setHeader("Cache-Control", data.errors.auctions ? "no-store" : "public, max-age=300, s-maxage=21600");
      res.json(data);
    } catch {
      res.status(502).json({ error: "입찰 자료를 불러오지 못했습니다." });
    }
  });
  app.get("/api/liquidity/treasury-flow", async (req, res) => {
    const asOf = String(req.query.asOf ?? ""), weeks = Number(req.query.weeks);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || !Number.isFinite(Date.parse(asOf)) || new Date(asOf).toISOString().slice(0, 10) !== asOf || asOf > new Date().toISOString().slice(0, 10) || asOf < "2006-01-01" || (weeks !== 1 && weeks !== 4 && weeks !== 13)) return res.status(400).json({ error: "국채 비교일·기간을 확인하세요." });
    const data = await treasuryFlow(asOf, weeks);
    res.setHeader("Cache-Control", data.error ? "no-store" : "public, max-age=300, s-maxage=21600");
    res.json(data);
  });
  // ---- Dummy data (testing) ----
  app.post("/api/seed", async (_req, res) => {
    if (COLLECTION_DISABLED) {
      return res.status(501).json({ ok: false, error: "시드는 이 배포에서 비활성화되어 있습니다." });
    }
    const r = await seedDummy();
    res.json(r);
  });
}
