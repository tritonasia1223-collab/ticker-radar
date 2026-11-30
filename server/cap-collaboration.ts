import type { Express } from "express";
import { z } from "zod";
import { sql, eq, asc, desc, gt } from "drizzle-orm";
import { db } from "./storage.js";
import { capFlows, capNodes, capEdges, capLinks, capSettings, capEditOperations, capEditors } from "../shared/schema.js";
import { assemble } from "./capitalism.js";
import { PLOT_PREFIX, NOTE_PREFIX, comparisonInsightSchema, placementSchema, isPlotKey, isNoteKey } from "../shared/cap-comparison.js";
import { diff, equal, flowDocument, merge, type Document, type EditRequest, type Resource } from "../shared/cap-collaboration.js";
import { DIAGRAM_HEADER, LABEL_HEADER, insightForClient, guardLegacyInsightEdit, guardUnlabelledInsightEdit, InsightUpgradeRequired } from "../shared/comparison-compat.js";
import { INTERNATIONAL_PREFIX, INTERNATIONAL_SEED, isInternationalKey, internationalDocumentSchema } from "../shared/international-storage.js";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const resourceKey = z.string().refine(key => /^(flow|meta):[^\s]{1,200}$/.test(key) || isPlotKey(key) || isNoteKey(key) || isInternationalKey(key));
const requestSchema = z.object({ id: z.string().uuid(), resource: resourceKey, editor: z.string().trim().min(1).max(50), session: z.string().uuid(), schemaVersion: z.literal(2).optional(), ifVersion: z.number().int().nonnegative().optional(),
  changes: z.array(z.object({ path: z.array(z.string().min(1).max(200)).max(3), before: z.any().refine((v) => v !== undefined), after: z.any().refine((v) => v !== undefined) })).min(1).max(5000) });
const table = z.object({ title: z.string().optional(), widths: z.array(z.number().finite().nonnegative()), cells: z.array(z.array(z.string())) }).nullable();
const chart = z.object({ series: z.string(), from: z.number().finite(), to: z.number().finite() });
const image = z.object({ src: z.string(), alt: z.string().optional() });
const block = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({ type: z.literal("table"), table: table.unwrap() }),
  z.object({ type: z.literal("image"), image }),
  z.object({ type: z.literal("chart"), chart }),
  z.object({ type: z.literal("html"), html: z.object({ src: z.string(), height: z.number().finite().optional() }) }),
  z.object({ type: z.literal("divider") }),
]);
const insight = z.object({ text: z.string(), charts: z.array(chart), tables: z.array(table.unwrap()).optional(), blocks: z.array(block).optional() }).nullable();
const node = z.object({ text: z.string(), kind: z.string(), inLabel: z.string().nullable(), ref: z.string().nullable(), refBlue: z.string().nullable().default(null), col: z.string().nullable(), table });
const flowSchema = z.object({ title: z.string().min(1), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), endDate: z.string().nullable(), category: z.string(), layout: z.enum(["stack", "branch"]), sortOrder: z.number().int(), insight, nodes: z.record(node), order: z.array(z.string()) });
const metaSchema = z.object({ id: z.string(), title: z.string(), text: z.string(), tables: z.array(table.unwrap()), images: z.array(image), blocks: z.array(block).nullable() });
export function validateEdit(body: unknown): EditRequest {
  const op = requestSchema.parse(body) as EditRequest;
  const paths = new Set<string>();
  const allowed = isInternationalKey(op.resource) ? ["title", "body", "type", "labels", "timing", "position", "extra", "deletedAt"] : isNoteKey(op.resource) ? ["title", "date", "endDate", "text", "caption", "sortOrder", "context", "tables", "balance", "scenes"] : isPlotKey(op.resource) ? ["flowSlug", "nodeKey", "title", "date", "endDate", "sortOrder"] : op.resource.startsWith("flow:") ? ["title", "date", "endDate", "category", "layout", "sortOrder", "insight", "nodes", "order"] : ["title", "text", "tables", "images", "blocks"];
  for (const change of op.changes) {
    const path = change.path, key = JSON.stringify(path);
    if (path.some((p) => ["__proto__", "constructor", "prototype"].includes(p)) || paths.has(key)) throw new Error("잘못된 변경 경로");
    if (path.length && (!allowed.includes(path[0]) || (path.length > 1 && path[0] !== "nodes") || (path[0] === "nodes" && path.length < 2))) throw new Error("지원하지 않는 변경 경로");
    if (path.length === 3 && !["text", "kind", "inLabel", "ref", "refBlue", "col", "table"].includes(path[2])) throw new Error("지원하지 않는 노드 필드");
    // Older windows omit refBlue when reserializing a newly received document.
    // Such an implicit null must never erase a note saved by an updated window.
    if (path[2] === "refBlue" && op.schemaVersion !== 2) throw new Error("파란 메모 필드를 지원하는 최신 화면이 필요합니다. 작성 내용을 별도 복사한 뒤 새로고침해 주세요.");
    if (op.changes.some((c) => c !== change && c.path.length < path.length && c.path.every((p, i) => p === path[i]))) throw new Error("중첩 변경 경로");
    paths.add(key);
  }
  return op;
}
const lock = (tx: Tx, key: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"cap-collab:" + key}, 0))`);
async function metaCards(tx: Tx) {
  const rows = await tx.select().from(capSettings).where(sql`${capSettings.key} in ('insight_overview_v2','insight_overview')`);
  const v2 = rows.find((r) => r.key === "insight_overview_v2");
  if (v2?.value) { const parsed = JSON.parse(v2.value); if (!Array.isArray(parsed.cards)) throw new Error("메타 카드 형식 오류"); return { cards: parsed.cards, version: Number(v2.updatedAt) }; }
  const legacy = rows.find((r) => r.key === "insight_overview");
  return { cards: legacy?.value?.trim() ? [{ id: "meta-legacy", title: "", text: legacy.value, tables: [], images: [], blocks: null }] : [], version: Number(v2?.updatedAt ?? legacy?.updatedAt ?? 0) };
}
async function readResource(tx: Tx, key: string): Promise<Resource> {
  const id = key.slice(5);
  if (isInternationalKey(key)) {
    const row = (await tx.select().from(capSettings).where(eq(capSettings.key, INTERNATIONAL_PREFIX + id)))[0];
    return { key, version: Number(row?.updatedAt ?? 0), doc: row?.value ? JSON.parse(row.value) : null };
  }
  if (isPlotKey(key) || isNoteKey(key)) {
    const row = (await tx.select().from(capSettings).where(eq(capSettings.key, (isNoteKey(key) ? NOTE_PREFIX : PLOT_PREFIX) + id)))[0];
    return { key, version: Number(row?.updatedAt ?? 0), doc: row?.value ? JSON.parse(row.value) : null };
  }
  if (key.startsWith("meta:")) {
    const { cards, version } = await metaCards(tx), card = cards.find((c: any) => c.id === id);
    return { key, version, doc: card ? { id: card.id, title: card.title ?? "", text: card.text ?? "", tables: card.tables ?? [], images: card.images ?? [], blocks: card.blocks ?? null } : null };
  }
  const flow = (await tx.select().from(capFlows).where(eq(capFlows.slug, id)))[0];
  if (!flow) return { key, version: 0, doc: null };
  const nodes = await tx.select().from(capNodes).where(eq(capNodes.flowId, flow.id)).orderBy(asc(capNodes.pos));
  return { key, version: Number(flow.updatedAt), doc: flowDocument(assemble(flow, nodes, [])) };
}
export async function getResource(key: string, database = db): Promise<Resource> {
  return database.transaction(async (tx) => { await lock(tx, key.startsWith("meta:") ? "meta" : key); return readResource(tx, key); });
}
function edgeList(doc: NonNullable<Document>): { from: string; to: string }[] {
  const nodes = doc.nodes as Record<string, any>, order = doc.order as string[];
  const chain = (ids: string[]) => ids.slice(1).map((id, i) => ({ from: ids[i], to: id }));
  if (doc.layout !== "branch") return chain(order);
  const center = order.filter((id) => !nodes[id].col || nodes[id].col === "center"), result: { from: string; to: string }[] = [];
  for (const col of ["left", "right"]) {
    const branch = order.filter((id) => nodes[id].col === col);
    if (!branch.length) continue;
    if (center[0]) result.push({ from: center[0], to: branch[0] });
    result.push(...chain(branch));
    if (center.length > 1) result.push({ from: branch.at(-1)!, to: center.at(-1)! });
  }
  return result;
}
async function writeResource(tx: Tx, current: Resource, doc: Document): Promise<Resource> {
  const key = current.key, id = key.slice(5), version = Math.max(Date.now(), current.version + 1);
  if (isInternationalKey(key)) {
    const value = JSON.stringify(internationalDocumentSchema.parse(doc));
    await tx.insert(capSettings).values({ key: INTERNATIONAL_PREFIX + id, value, updatedAt: version }).onConflictDoUpdate({ target: capSettings.key, set: { value, updatedAt: version } });
  } else if (isPlotKey(key) || isNoteKey(key)) {
    const value = JSON.stringify(doc ? (isNoteKey(key) ? comparisonInsightSchema : placementSchema).parse(doc) : null);
    // Keep tombstones/version so other windows can observe deletion without a new table.
    await tx.insert(capSettings).values({ key: (isNoteKey(key) ? NOTE_PREFIX : PLOT_PREFIX) + id, value, updatedAt: version }).onConflictDoUpdate({ target: capSettings.key, set: { value, updatedAt: version } });
  } else if (key.startsWith("meta:")) {
    const { cards } = await metaCards(tx);
    if (doc) { doc = metaSchema.parse(doc) as Document; if (doc!.id !== id) throw new Error("메타 카드 ID 불일치"); }
    const next = cards.filter((c: any) => c.id !== id);
    if (doc) { const at = cards.findIndex((c: any) => c.id === id); next.splice(at < 0 ? next.length : at, 0, doc); }
    await tx.insert(capSettings).values({ key: "insight_overview_v2", value: JSON.stringify({ cards: next }), updatedAt: version }).onConflictDoUpdate({ target: capSettings.key, set: { value: JSON.stringify({ cards: next }), updatedAt: version } });
  } else if (!doc) {
    await tx.delete(capLinks).where(sql`${capLinks.fromSlug} = ${id} or ${capLinks.toSlug} = ${id}`);
    await tx.delete(capFlows).where(eq(capFlows.slug, id));
  } else {
    doc = flowSchema.parse(doc) as Document;
    const d = doc!, nodes = d.nodes as Record<string, any>, order = d.order as string[];
    if (new Set(order).size !== order.length || order.length !== Object.keys(nodes).length || order.some((key) => !nodes[key])) throw new Error("칸 순서와 목록이 일치하지 않습니다.");
    const set = { title: String(d.title), date: String(d.date), endDate: d.endDate as string | null, year: Number(String(d.date).slice(0, 4)), category: String(d.category), layout: String(d.layout), sortOrder: Number(d.sortOrder), insight: d.insight ? JSON.stringify(d.insight) : null, updatedAt: version };
    const row = (await tx.insert(capFlows).values({ slug: id, createdAt: version, ...set }).onConflictDoUpdate({ target: capFlows.slug, set }).returning())[0];
    const oldNodes = (current.doc?.nodes ?? {}) as Record<string, any>;
    // Only changed/deleted nodes are touched. Unrelated node rows retain their IDs and contents.
    for (const old of Object.keys(oldNodes)) if (!nodes[old]) {
      await tx.delete(capNodes).where(sql`${capNodes.flowId} = ${row.id} and ${capNodes.nodeKey} = ${old}`);
      await tx.delete(capLinks).where(sql`(${capLinks.fromSlug} = ${id} and ${capLinks.fromKey} = ${old}) or (${capLinks.toSlug} = ${id} and ${capLinks.toKey} = ${old})`);
    }
    for (const [pos, nodeKey] of order.entries()) {
      const n = nodes[nodeKey];
      if (equal(n, oldNodes[nodeKey]) && (current.doc?.order as string[] | undefined)?.indexOf(nodeKey) === pos) continue;
      const data = { kind: n.kind, text: n.text, ref: n.ref, refBlue: n.refBlue, inLabel: n.inLabel, col: n.col, tableData: n.table ? JSON.stringify(n.table) : null, pos };
      await tx.insert(capNodes).values({ flowId: row.id, nodeKey, ...data }).onConflictDoUpdate({ target: [capNodes.flowId, capNodes.nodeKey], set: data });
    }
    if (!equal(current.doc?.order, order) || !equal(current.doc?.layout, d.layout) || diff(current.doc, doc).some((c) => c.path[2] === "col")) {
      await tx.delete(capEdges).where(eq(capEdges.flowId, row.id));
      const edges = edgeList(d);
      if (edges.length) await tx.insert(capEdges).values(edges.map((e) => ({ flowId: row.id, fromKey: e.from, toKey: e.to })));
    }
  }
  return readResource(tx, key);
}
export class CollaborationConflict extends Error {
  constructor(public current: Resource, public conflicts: ReturnType<typeof merge>["conflicts"]) { super("동일한 항목이 다른 곳에서 수정되었습니다."); }
}
const syncInput = z.object({ session: z.string().uuid(), editor: z.string().trim().min(1).max(50), resource: z.string().max(220).nullable(), scopes: z.array(z.enum(["capitalism", "comparison", "international"])).min(1).max(3) });
/** One read for versions; at most one extra heartbeat write per 15 seconds. */
export async function syncState(input: z.infer<typeof syncInput>, database = db) {
  const { session, editor, resource, scopes } = input, now = Date.now();
  const flows = scopes.includes("capitalism") || scopes.includes("comparison"), meta = scopes.includes("capitalism"), comparison = scopes.includes("comparison"), international = scopes.includes("international");
  const empty = { editor: sql<string | null>`null::text`, resource: sql<string | null>`null::text` };
  const flowRows = database.select({ kind: sql<string>`'flow'`, key: capFlows.slug, version: capFlows.updatedAt, ...empty }).from(capFlows).where(sql`${flows}`);
  const settingRows = database.select({ kind: sql<string>`'setting'`, key: capSettings.key, version: capSettings.updatedAt, ...empty }).from(capSettings).where(sql`
    (${meta} and ${capSettings.key}='insight_overview_v2') or
    (${comparison} and (starts_with(${capSettings.key},${NOTE_PREFIX}) or starts_with(${capSettings.key},${PLOT_PREFIX}))) or
    (${international} and starts_with(${capSettings.key},${INTERNATIONAL_PREFIX}))`);
  const peerRows = database.select({ kind: sql<string>`'peer'`, key: capEditors.session, version: capEditors.seenAt, editor: capEditors.editor, resource: capEditors.resource }).from(capEditors).where(gt(capEditors.seenAt,now-45000));
  const rows = await flowRows.unionAll(settingRows).unionAll(peerRows);
  const state = { flows: [] as {key:string;version:number}[], metaVersion:0, peers: [] as {session:string;editor:string;resource:string|null;seenAt:number}[], notes: [] as {key:string;version:number}[], plots: [] as {key:string;version:number}[], international: [] as {key:string;version:number}[] };
  for(const row of rows) {
    const version=Number(row.version);
    if(row.kind === "flow") state.flows.push({key:row.key,version});
    else if(row.kind === "peer") state.peers.push({session:row.key,editor:row.editor!,resource:row.resource,seenAt:version});
    else if(row.key === "insight_overview_v2") state.metaVersion=version;
    else if(row.key.startsWith(NOTE_PREFIX)) state.notes.push({key:`note:${row.key.slice(NOTE_PREFIX.length)}`,version});
    else if(row.key.startsWith(PLOT_PREFIX)) state.plots.push({key:`plot:${row.key.slice(PLOT_PREFIX.length)}`,version});
    else if(row.key.startsWith(INTERNATIONAL_PREFIX)) state.international.push({key:`intl:${row.key.slice(INTERNATIONAL_PREFIX.length)}`,version});
  }
  const own = state.peers.find(peer => peer.session === session);
  if (!own || now - Number(own.seenAt) >= 15000) await database.insert(capEditors).values({session,editor,resource,seenAt:now})
    .onConflictDoUpdate({target:capEditors.session,set:{editor,resource,seenAt:now},setWhere:sql`${capEditors.seenAt} <= ${now - 15000}`});
  return state;
}

export async function internationalResources(database = db) {
  const rows = await database.select().from(capSettings).where(sql`${capSettings.key} = ${INTERNATIONAL_SEED} or starts_with(${capSettings.key},${INTERNATIONAL_PREFIX})`);
  return { initialized: rows.some(r => r.key === INTERNATIONAL_SEED), resources: rows.filter(r => r.key !== INTERNATIONAL_SEED).map(r => ({ key: `intl:${r.key.slice(INTERNATIONAL_PREFIX.length)}`, version: Number(r.updatedAt), doc: r.value ? JSON.parse(r.value) : null })) };
}
const seedInput = z.array(z.object({ key: z.string().refine(isInternationalKey), doc: internationalDocumentSchema })).min(1).max(2000);
export async function initializeInternational(input: unknown, database = db) {
  const resources = seedInput.parse(input);
  if (new Set(resources.map(r => r.key)).size !== resources.length) throw new Error("중복 사건 키");
  return database.transaction(async tx => {
    await lock(tx, "international:init");
    if ((await tx.select().from(capSettings).where(eq(capSettings.key, INTERNATIONAL_SEED))).length) return;
    const now = Date.now();
    await tx.insert(capSettings).values(resources.map(r => ({ key: INTERNATIONAL_PREFIX + r.key.slice(5), value: JSON.stringify(r.doc), updatedAt: now }))).onConflictDoNothing();
    await tx.insert(capSettings).values({ key: INTERNATIONAL_SEED, value: "1", updatedAt: now });
  });
}
export async function applyCollaborativeEdit(op: EditRequest, database = db, legacyNotes = false, unlabelledNotes = false, backupBeforeWrite = false): Promise<Resource & { operation: string }> {
  return database.transaction(async (tx) => {
    await lock(tx, "operation:" + op.id);
    await lock(tx, op.resource.startsWith("meta:") ? "meta" : op.resource);
    const prior = (await tx.select().from(capEditOperations).where(eq(capEditOperations.id, op.id)))[0];
    const current = await readResource(tx, op.resource);
    if (prior) {
      if (prior.resource !== op.resource || !equal(JSON.parse(prior.request), op.changes)) throw new Error("다른 요청에 사용한 저장 ID입니다.");
      return { ...current, operation: op.id }; // Lost response retry: never apply twice; return current authoritative state.
    }
    if (op.ifVersion !== undefined && op.ifVersion !== current.version) throw new CollaborationConflict(current, [{ path: [], before: null, after: null, remote: current.doc }]);
    if (isInternationalKey(op.resource)) {
      if (op.changes.some(c => c.path[0] === "deletedAt")) throw new Error("삭제 상태는 사건 전체를 비교해 변경하세요.");
    }
    if (legacyNotes) guardLegacyInsightEdit(current.doc, op);
    if (unlabelledNotes) guardUnlabelledInsightEdit(current.doc, op);
    const merged = merge(current.doc, op.changes);
    if (merged.conflicts.length) throw new CollaborationConflict(current, merged.conflicts);
    // Companion edits keep the complete pre-edit resource in an immutable row.
    // The snapshot and edit share one transaction: a failed backup aborts the edit.
    if (backupBeforeWrite && !equal(current.doc, merged.doc)) {
      await tx.insert(capSettings).values({
        key: `companion_backup:${op.id}`,
        value: JSON.stringify({ resource: op.resource, version: current.version, doc: current.doc, takenAt: Date.now(), editor: op.editor }),
        updatedAt: Date.now(),
      });
    }
    const result = equal(current.doc, merged.doc) ? current : await writeResource(tx, current, merged.doc);
    await tx.insert(capEditOperations).values({ id: op.id, resource: op.resource, editor: op.editor, session: op.session, takenAt: Date.now(), changes: JSON.stringify(diff(current.doc, result.doc)), request: JSON.stringify(op.changes) });
    return { ...result, operation: op.id };
  });
}
export function registerCollaborationRoutes(app: Express, database = db) {
  app.post("/api/capitalism/collab/sync", async (req, res) => {
    try { res.set("Cache-Control", "no-store").json(await syncState(syncInput.parse(req.body), database)); }
    catch (e) { res.status(e instanceof z.ZodError ? 400 : 503).json({ error: "동기화 상태를 확인하지 못했습니다." }); }
  });
  app.get("/api/capitalism/collab/international", async (_req, res) => {
    try { res.set("Cache-Control", "no-store").json(await internationalResources(database)); }
    catch { res.status(503).json({ error: "국제 연표를 읽지 못했습니다. 기기 원본을 보존했습니다." }); }
  });
  app.post("/api/capitalism/collab/international/init", async (req, res) => {
    try { await initializeInternational(req.body, database); res.json({ ok: true }); }
    catch (e) { res.status(e instanceof z.ZodError ? 400 : 503).json({ error: "국제 연표 초기화를 완료하지 못했습니다." }); }
  });
  app.get("/api/capitalism/collab/insights", async (req, res) => {
    try {
      const rows = await database.select().from(capSettings).where(sql`starts_with(${capSettings.key}, ${NOTE_PREFIX})`);
      res.set("Cache-Control", "no-store").json(rows.map(r => insightForClient({ key: `note:${r.key.slice(NOTE_PREFIX.length)}`, version: Number(r.updatedAt), doc: r.value ? JSON.parse(r.value) : null }, req.get(DIAGRAM_HEADER) === "1", req.get(LABEL_HEADER) === "1")));
    } catch { res.status(503).json({ error: "인사이트를 읽지 못했습니다." }); }
  });
  app.get("/api/capitalism/collab/comparison", async (_req, res) => {
    try {
      const rows = await database.select().from(capSettings).where(sql`starts_with(${capSettings.key}, ${PLOT_PREFIX})`);
      res.set("Cache-Control", "no-store").json(rows.map(r => ({ key: `plot:${r.key.slice(PLOT_PREFIX.length)}`, version: Number(r.updatedAt), doc: r.value ? JSON.parse(r.value) : null })));
    } catch { res.status(503).json({ error: "비교 보드를 읽지 못했습니다." }); }
  });
  app.get("/api/capitalism/collab/resource", async (req, res) => {
    try { const key = resourceKey.parse(req.query.key); res.set("Cache-Control", "no-store").json(insightForClient(await getResource(key, database), req.get(DIAGRAM_HEADER) === "1", req.get(LABEL_HEADER) === "1")); }
    catch (e) { res.status(e instanceof z.ZodError ? 400 : 503).json({ error: "문서를 읽지 못했습니다." }); }
  });
  app.post("/api/capitalism/collab/edit", async (req, res) => {
    const diagrams = req.get(DIAGRAM_HEADER) === "1", labels = req.get(LABEL_HEADER) === "1";
    try { res.json(insightForClient(await applyCollaborativeEdit(validateEdit(req.body), database, !diagrams, !labels), diagrams, labels)); }
    catch (e) {
      if (e instanceof InsightUpgradeRequired) { res.status(428).json({ error: e.message }); return; }
      if (e instanceof CollaborationConflict) { res.status(409).json({ error: e.message, current: insightForClient(e.current, diagrams, labels), conflicts: e.conflicts }); return; }
      if (e instanceof z.ZodError || (e instanceof Error && /경로|필드|ID|일치|순서/.test(e.message))) { res.status(400).json({ error: String(e) }); return; }
      console.error("[cap-collab]", e); res.status(503).json({ error: "저장에 실패했습니다. 초안을 보관하고 재시도합니다." });
    }
  });
  app.get("/api/capitalism/collab/state", async (_req, res) => {
    try {
      const [flows, metas, peers, plots, notes] = await Promise.all([
        database.select({ key: capFlows.slug, version: capFlows.updatedAt }).from(capFlows),
        database.select({ version: capSettings.updatedAt }).from(capSettings).where(eq(capSettings.key, "insight_overview_v2")),
        database.select().from(capEditors).where(gt(capEditors.seenAt, Date.now() - 45000)),
        database.select({ key: capSettings.key, version: capSettings.updatedAt }).from(capSettings).where(sql`starts_with(${capSettings.key}, ${PLOT_PREFIX})`),
        database.select({ key: capSettings.key, version: capSettings.updatedAt }).from(capSettings).where(sql`starts_with(${capSettings.key}, ${NOTE_PREFIX})`),
      ]);
      res.set("Cache-Control", "no-store").json({ flows, metaVersion: Number(metas[0]?.version ?? 0), peers, plots: plots.map(p => ({ key: `plot:${p.key.slice(PLOT_PREFIX.length)}`, version: Number(p.version) })), notes: notes.map(n => ({ key: `note:${n.key.slice(NOTE_PREFIX.length)}`, version: Number(n.version) })) });
    } catch { res.status(503).json({ error: "동기화 상태를 확인하지 못했습니다." }); }
  });
  app.post("/api/capitalism/collab/presence", async (req, res) => {
    try {
      const input = z.object({ session: z.string().uuid(), editor: z.string().trim().min(1).max(50), resource: z.string().max(220).nullable() }).parse(req.body);
      const row = { ...input, seenAt: Date.now() };
      await database.insert(capEditors).values(row).onConflictDoUpdate({ target: capEditors.session, set: row });
      res.json({ ok: true });
    } catch { res.status(503).json({ error: "편집 상태 전달 실패" }); }
  });
  app.get("/api/capitalism/collab/history", async (req, res) => {
    try {
      const resource = z.string().parse(req.query.resource);
      res.json(await database.select({ id: capEditOperations.id, editor: capEditOperations.editor, takenAt: capEditOperations.takenAt }).from(capEditOperations).where(eq(capEditOperations.resource, resource)).orderBy(desc(capEditOperations.takenAt)).limit(30));
    } catch { res.status(503).json({ error: "이력을 읽지 못했습니다." }); }
  });
  app.get("/api/capitalism/collab/history-resources", async (_req, res) => {
    try { res.json(await database.selectDistinct({ key: capEditOperations.resource }).from(capEditOperations)); }
    catch { res.status(503).json({ error: "이력 카드 목록을 읽지 못했습니다." }); }
  });
  app.get("/api/capitalism/collab/history/:id", async (req, res) => {
    const row = (await database.select().from(capEditOperations).where(eq(capEditOperations.id, req.params.id)))[0];
    if (!row) { res.status(404).end(); return; }
    res.json({ ...row, changes: JSON.parse(row.changes) });
  });
}
