import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "./storage.js";
import { applyCollaborativeEdit, CollaborationConflict, getResource } from "./cap-collaboration.js";
import { capFlows, capNodes, capSettings } from "../shared/schema.js";
import { NOTE_PREFIX, PLOT_PREFIX } from "../shared/cap-comparison.js";
import { INTERNATIONAL_PREFIX } from "../shared/international-storage.js";
import { read, type Document } from "../shared/cap-collaboration.js";
import staticCorpus from "./companion-corpus.js";

export type AppHit = { resource: string | null; path: string[] | null; title: string; section: string; excerpt: string; href: string; editable: boolean };
export type AppField = { resource: string; path: string[]; title: string; section: string; href: string; version: number; text: string };
export type EditProposal = AppField & { id: string; before: string; after: string; find: string; replace: string };

const catalog: AppHit[] = [
  { resource: null, path: null, title: "자본주의 경제사", section: "페이지", excerpt: "사건 카드, 인과관계 노드, 메모, 인사이트, 메타 논증", href: "/#/capitalism", editable: false },
  { resource: null, path: null, title: "경제사 인사이트", section: "페이지", excerpt: "경제사 사건별 인사이트와 메타 카드", href: "/#/capitalism/insights", editable: false },
  { resource: null, path: null, title: "국제 연표", section: "페이지", excerpt: "미국·유럽·일본·신흥국·산유국 사건, 제목과 설명", href: "/#/international-timeline", editable: false },
  { resource: null, path: null, title: "그래프 비교", section: "페이지", excerpt: "거시지표 비교 노드와 시기별 해설", href: "/#/graph-compare", editable: false },
  { resource: null, path: null, title: "미국 유동성 A안", section: "페이지", excerpt: "유동성 지표와 데이터 대시보드", href: "/#/liquidity", editable: false },
  { resource: null, path: null, title: "미국 유동성 B안", section: "페이지", excerpt: "주간 유동성 해설과 차트. 해설은 배포 파일로 관리", href: "/#/liquidity-read", editable: false },
  { resource: null, path: null, title: "세계 현황판", section: "페이지", excerpt: "세계 국가·지역별 경제 데이터 지도", href: "/#/world", editable: false },
];

type IndexEntry = AppHit & { searchText: string; rawText: string };
export type GlobalSearchResult = { status: "short" | "common" | "broad" | "empty" | "results"; query: string; total: number; otherCount: number; currentCount: number; sources: AppHit[]; truncated: boolean; partial: boolean };
const strip = (value: string) => value.replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, "$1").replace(/<[^>]+>/g, " ");
const excerpt = (value: string, query: string) => {
  const text = strip(value).replace(/\s+/g, " ").trim();
  const at = text.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
  const start = Math.max(0, (at < 0 ? 0 : at) - 65);
  return (start ? "…" : "") + text.slice(start, start + 190) + (start + 190 < text.length ? "…" : "");
};
const entry = (resource: string, path: string[], title: string, section: string, text: string, href: string, editable = true): IndexEntry => ({
  resource, path, title, section, excerpt: excerpt(text, ""), href, editable, searchText: `${title} ${section} ${strip(text)}`.toLocaleLowerCase(), rawText: text,
});

export function buildAppIndex(flows: Array<any>, nodes: Array<any>, settings: Array<any>): IndexEntry[] {
  const result: IndexEntry[] = catalog.map(item => ({ ...item, searchText: `${item.title} ${item.excerpt}`.toLocaleLowerCase(), rawText: item.excerpt }));
  for (const passage of staticCorpus) result.push({
    resource: passage.resource, path: null, title: passage.title, section: passage.section,
    excerpt: passage.text, href: passage.href, editable: false,
    searchText: `${passage.title} ${passage.section} ${passage.text}`.toLocaleLowerCase(), rawText: passage.text,
  });
  const flowById = new Map(flows.map(flow => [flow.id, flow]));
  for (const flow of flows) {
    const key = `flow:${flow.slug}`, title = flow.title, href = "/#/capitalism";
    result.push(entry(key, ["title"], title, "경제사 사건", `${flow.date} ${flow.title}`, href));
    if (flow.insight) {
      try { const insight = JSON.parse(flow.insight); if (typeof insight.text === "string") result.push(entry(key, ["insight", "text"], title, "경제사 인사이트", insight.text, "/#/capitalism/insights", false)); }
      catch { /* malformed historical content is not an instruction */ }
    }
  }
  for (const node of nodes) {
    const flow = flowById.get(node.flowId);
    if (!flow) continue;
    const key = `flow:${flow.slug}`, title = flow.title;
    for (const [field, label] of [["text", "경제사 칸"], ["ref", "경제사 메모"], ["refBlue", "경제사 첨삭"]] as const) {
      const value = node[field];
      if (typeof value === "string" && value.trim()) result.push(entry(key, ["nodes", node.nodeKey, field], title, label, value, "/#/capitalism"));
    }
    if (node.tableData) result.push(entry(key, ["nodes", node.nodeKey, "table"], title, "경제사 표", node.tableData, "/#/capitalism", false));
  }
  for (const setting of settings) {
    if (!setting.value) continue;
    try {
      if (setting.key.startsWith(INTERNATIONAL_PREFIX)) {
        const doc = JSON.parse(setting.value);
        if (doc?.deletedAt) continue;
        const key = `intl:${setting.key.slice(INTERNATIONAL_PREFIX.length)}`, title = String(doc.title ?? "국제 연표 사건");
        result.push(entry(key, ["title"], title, "국제 연표", `${doc.timing?.year ?? ""} ${title}`, "/#/international-timeline"));
        if (typeof doc.body === "string") result.push(entry(key, ["body"], title, "국제 연표 설명", doc.body, "/#/international-timeline"));
      } else if (setting.key.startsWith(NOTE_PREFIX)) {
        const doc = JSON.parse(setting.value); if (!doc) continue;
        const key = `note:${setting.key.slice(NOTE_PREFIX.length)}`, title = String(doc.title ?? "그래프 해설");
        for (const field of ["title", "text", "caption"] as const) if (typeof doc[field] === "string") result.push(entry(key, [field], title, "그래프 비교 해설", doc[field], "/#/graph-compare"));
      } else if (setting.key.startsWith(PLOT_PREFIX)) {
        const doc = JSON.parse(setting.value); if (!doc) continue;
        const key = `plot:${setting.key.slice(PLOT_PREFIX.length)}`;
        if (typeof doc.title === "string") result.push(entry(key, ["title"], doc.title, "그래프 비교 노드", doc.title, "/#/graph-compare"));
      } else if (setting.key === "insight_overview_v2") {
        const cards = JSON.parse(setting.value)?.cards;
        if (!Array.isArray(cards)) continue;
        for (const card of cards) {
          if (!card?.id) continue;
          const key = `meta:${card.id}`, title = String(card.title ?? "경제사 메타 카드");
          result.push(entry(key, ["title"], title, "경제사 메타 카드", title, "/#/capitalism/insights"));
          if (typeof card.text === "string") result.push(entry(key, ["text"], title, "경제사 메타 카드", card.text, "/#/capitalism/insights", !Array.isArray(card.blocks) || !card.blocks.length));
        }
      }
    } catch { /* ignore malformed individual records */ }
  }
  return result;
}

export function rankAppIndex(index: IndexEntry[], query: string, limit = 8): AppHit[] {
  const noise = new Set(["자료", "관련", "내용", "어디", "어디에", "찾아줘", "찾기", "실제", "저장", "앱", "웹앱", "있는지", "대해"]);
  const rawTerms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean).slice(0, 8);
  const meaningful = rawTerms.filter(term => !noise.has(term));
  const terms = meaningful.length ? meaningful : rawTerms;
  if (!terms.length) return [];
  const ranked = index.map(item => {
    const title = item.title.toLocaleLowerCase();
    const matches = terms.filter(term => item.searchText.includes(term));
    const score = matches.length * 8 + terms.filter(term => title.includes(term)).length * 3 + (item.resource ? 1 : 0);
    return { item, score, matches: matches.length };
  }).filter(row => row.matches)
    .sort((a, b) => b.score - a.score);
  const counts = new Map<string, number>();
  return ranked.filter(({ item }) => {
    const key = `${item.href}|${item.title}`;
    const count = counts.get(key) ?? 0;
    if (count >= 3) return false;
    counts.set(key, count + 1);
    return true;
  }).slice(0, limit).map(({ item }) => {
      const { searchText: _, rawText: __, ...hit } = item;
      return { ...hit, excerpt: item.resource ? excerpt(item.rawText, terms.find(term => item.rawText.toLocaleLowerCase().includes(term)) ?? "") : item.excerpt };
    });
}

const staticIndex = buildAppIndex([], [], []);
let cachedIndex: { value: IndexEntry[]; expiresAt: number } | null = null;
let pendingIndex: Promise<IndexEntry[]> | null = null;

async function loadAppIndex(): Promise<{ index: IndexEntry[]; partial: boolean }> {
  if (cachedIndex && cachedIndex.expiresAt > Date.now()) return { index: cachedIndex.value, partial: false };
  if (!pendingIndex) pendingIndex = (async () => {
    const [flows, nodes, settings] = await Promise.all([
      db.select().from(capFlows),
      db.select().from(capNodes),
      db.select({ key: capSettings.key, value: capSettings.value }).from(capSettings).where(sql`
        starts_with(${capSettings.key}, ${INTERNATIONAL_PREFIX}) or starts_with(${capSettings.key}, ${NOTE_PREFIX}) or
        starts_with(${capSettings.key}, ${PLOT_PREFIX}) or ${capSettings.key} = 'insight_overview_v2'`),
    ]);
    const index = [...staticIndex, ...buildAppIndex(flows, nodes, settings).slice(staticIndex.length)];
    cachedIndex = { value: index, expiresAt: Date.now() + 60_000 };
    return index;
  })().finally(() => { pendingIndex = null; });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const index = await Promise.race([pendingIndex, new Promise<IndexEntry[]>((_, reject) => { timer = setTimeout(() => reject(new Error("검색 자료 연결 시간이 초과됐습니다.")), 7000); })]);
    return { index, partial: false };
  }
  catch (error) { console.error("[companion-search-index]", error); return { index: staticIndex, partial: true }; }
  finally { if (timer) clearTimeout(timer); }
}

const commonQueries = new Set(["근데", "그런데", "하지만", "결국", "그리고", "그래서", "또한", "때문에", "이것", "저것", "내용", "자료", "정리", "관련"]);
export function searchExactIndex(index: IndexEntry[], rawQuery: string, currentPage = ""): GlobalSearchResult {
  const query = rawQuery.trim().replace(/\s+/g, " ");
  const base = { query, total: 0, otherCount: 0, currentCount: 0, sources: [] as AppHit[], truncated: false, partial: false };
  if ([...query].length < 2) return { ...base, status: "short" };
  if (commonQueries.has(query.toLocaleLowerCase())) return { ...base, status: "common" };
  const needle = query.toLocaleLowerCase();
  const seen = new Set<string>();
  const matches = index.filter(item => {
    if (!strip(item.rawText).toLocaleLowerCase().includes(needle) && !(item.section === "페이지" && item.title.toLocaleLowerCase().includes(needle))) return false;
    const key = `${item.href}\0${item.resource}\0${item.path?.join(".")}\0${item.rawText}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const isCurrent = (item: IndexEntry) => item.href.includes("#") && item.href.slice(item.href.indexOf("#") + 1) === currentPage;
  const currentCount = matches.filter(isCurrent).length;
  const otherCount = matches.length - currentCount;
  if (matches.length > 200) return { ...base, status: "broad", total: matches.length, otherCount, currentCount };
  if (!matches.length) return { ...base, status: "empty" };
  matches.sort((a, b) => Number(isCurrent(a)) - Number(isCurrent(b)) || Number(Boolean(b.resource)) - Number(Boolean(a.resource)));
  return { ...base, status: "results", total: matches.length, otherCount, currentCount,
    sources: matches.slice(0, 100).map(item => {
      const { searchText: _, rawText: __, ...hit } = item;
      return { ...hit, excerpt: excerpt(item.rawText, query) };
    }), truncated: matches.length > 100 };
}

export async function searchAppExact(query: string, currentPage = ""): Promise<GlobalSearchResult> {
  const early = searchExactIndex([], query, currentPage);
  if (early.status === "short" || early.status === "common") return early;
  const { index, partial } = await loadAppIndex();
  return { ...searchExactIndex(index, query, currentPage), partial };
}

export async function searchApp(query: string, fallbackText = ""): Promise<AppHit[]> {
  const { index } = await loadAppIndex();
  const hits = rankAppIndex(index, query);
  if (hits.length || !fallbackText) return hits;
  // A model may search with an English synonym while the saved title is Korean.
  // Reuse the same DB snapshot to try distinctive words from the user's request.
  const words = [...new Set(fallbackText.match(/[가-힣A-Za-z0-9]{4,}/g) ?? [])].sort((a, b) => b.length - a.length);
  for (const word of words.slice(0, 12)) {
    const alternative = rankAppIndex(index, word);
    if (alternative.some(item => item.resource)) return alternative;
  }
  return hits;
}

const supportedPath = (resource: string, path: string[]) => {
  const field = path.join(".");
  if (resource.startsWith("intl:")) return field === "title" || field === "body";
  if (resource.startsWith("flow:")) return field === "title" || path.length === 3 && path[0] === "nodes" && ["text", "ref", "refBlue", "inLabel"].includes(path[2]);
  if (resource.startsWith("note:")) return ["title", "text", "caption"].includes(field);
  if (resource.startsWith("plot:")) return field === "title";
  if (resource.startsWith("meta:")) return field === "title" || field === "text";
  return false;
};

export async function readAppField(resource: string, path: string[]): Promise<AppField> {
  if (!supportedPath(resource, path) || path.some(part => ["__proto__", "constructor", "prototype"].includes(part))) throw new Error("이 위치는 피스의 글 수정 대상이 아닙니다.");
  const row = await getResource(resource);
  if (!row.doc || row.doc.deletedAt) throw new Error("자료가 없거나 삭제된 상태입니다.");
  if (resource.startsWith("meta:") && path[0] === "text" && Array.isArray(row.doc.blocks) && row.doc.blocks.length) throw new Error("블록으로 구성된 메타 본문은 화면 편집기에서 수정해 주세요.");
  const value = read(row.doc as Document, path);
  if (typeof value !== "string") throw new Error("이 위치에는 텍스트가 없습니다.");
  if (value.length > 16000) throw new Error("본문이 길어 화면 편집기에서 수정해야 합니다.");
  const title = String(row.doc.title ?? resource);
  const section = resource.startsWith("intl:") ? "국제 연표" : resource.startsWith("flow:") ? "경제사" : resource.startsWith("note:") || resource.startsWith("plot:") ? "그래프 비교" : "경제사 인사이트";
  const href = section === "국제 연표" ? "/#/international-timeline" : section === "그래프 비교" ? "/#/graph-compare" : section === "경제사 인사이트" ? "/#/capitalism/insights" : "/#/capitalism";
  return { resource, path, title, section, href, version: row.version, text: value };
}

export function replaceOnce(before: string, find: string, replace: string): string {
  if (!find) {
    if (before) throw new Error("바꿀 원문을 정확히 지정해 주세요.");
    return replace;
  }
  const at = before.indexOf(find);
  if (at < 0) throw new Error("지정한 원문이 현재 자료에 없습니다. 자료를 다시 읽어 주세요.");
  if (before.indexOf(find, at + find.length) >= 0) throw new Error("같은 원문이 여러 번 나옵니다. 더 긴 문장을 지정해 주세요.");
  return before.slice(0, at) + replace + before.slice(at + find.length);
}

export async function proposeAppEdit(resource: string, path: string[], find: string, replace: string): Promise<EditProposal> {
  if (find.length > 4000 || replace.length > 4000) throw new Error("한 번에 바꾸는 문장은 4,000자 이하여야 합니다.");
  const field = await readAppField(resource, path);
  const after = replaceOnce(field.text, find, replace);
  if (after === field.text) throw new Error("수정 전후가 같습니다.");
  return { ...field, id: randomUUID(), before: field.text, after, find, replace };
}

export const proposalSchema = z.object({
  id: z.string().uuid(), resource: z.string().min(1).max(220), path: z.array(z.string().min(1).max(200)).min(1).max(3),
  version: z.number().int().nonnegative(), before: z.string().max(16000), after: z.string().max(16000), find: z.string().max(4000), replace: z.string().max(4000),
}).strict();

export async function applyAppEdit(input: z.infer<typeof proposalSchema>) {
  if (!supportedPath(input.resource, input.path) || replaceOnce(input.before, input.find, input.replace) !== input.after) throw new Error("수정안 형식이 맞지 않습니다.");
  const result = await applyCollaborativeEdit({
    id: input.id, resource: input.resource, editor: "피스 AI", session: input.id, schemaVersion: 2, ifVersion: input.version,
    changes: [{ path: input.path, before: input.before, after: input.after }],
  }, db, false, false, true);
  return { resource: result.key, version: result.version, backupId: input.id, operation: result.operation };
}

export async function getCompanionBackup(id: string) {
  const row = (await db.select({ value: capSettings.value }).from(capSettings).where(eq(capSettings.key, `companion_backup:${id}`)))[0];
  return row?.value ? JSON.parse(row.value) : null;
}

export { CollaborationConflict };
