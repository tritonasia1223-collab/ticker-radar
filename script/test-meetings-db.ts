// Isolated real Postgres + HTTP + local file integration; never writes existing research rows.
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import postgres from "postgres";
import express from "express";
import { registerMeetingRoutes } from "../server/meetings/routes.js";
import { registerArchiveRoutes } from "../server/archive/routes.js";
import { checkArchive } from "./verify-archive-http.js";
import {processNext} from '../server/meetings/processor.js';
import {checkMeetingWorkflow} from './verify-meeting-workflow.js';
import {registerMeetingMcp} from '../server/meetings/mcp.js';
import { withMeetings } from "../server/meetings/storage.js";
import type { MeetingDetail, MeetingPage, UploadTicket } from "../shared/meetings.js";

const schema = `meeting_test_${Date.now()}_${randomUUID().slice(0, 8)}`;
if (!/^meeting_test_\d+_[a-f0-9]+$/.test(schema)) throw new Error("Unsafe schema");
const client = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, connect_timeout: 10 });
const directory = await mkdtemp(join(tmpdir(), "fiscus-meetings-"));
if (!resolve(directory).startsWith(resolve(tmpdir()) + sep + "fiscus-meetings-")) throw new Error("Unsafe temporary directory");
process.env.MEETINGS_TEST_SCHEMA = schema;
process.env.MEETINGS_LOCAL_DIR = directory;
process.env.NODE_ENV = "test";
delete process.env.BLOB_READ_WRITE_TOKEN;
const app = express(); app.use(express.json({limit:"2mb"})); registerArchiveRoutes(app); registerMeetingRoutes(app);registerMeetingMcp(app);process.env.MEETINGS_ADMIN_SECRET='isolated-test-administration-key-not-production';
let server: ReturnType<typeof app.listen> | undefined;
let vite: { close: () => Promise<void> } | undefined;
let created = false;let worker:ReturnType<typeof setInterval>|undefined;let workerBusy=false;
try {
  await client.unsafe(`CREATE SCHEMA "${schema}"`); created = true;
  console.log(`Created isolated test schema: ${schema}`);
  await withMeetings(repo => repo.initialize());
  const recording = Buffer.alloc(1644);
  recording.write("RIFF", 0); recording.writeUInt32LE(recording.length - 8, 4); recording.write("WAVEfmt ", 8);
  recording.writeUInt32LE(16, 16); recording.writeUInt16LE(1, 20); recording.writeUInt16LE(1, 22);
  recording.writeUInt32LE(8000, 24); recording.writeUInt32LE(16000, 28); recording.writeUInt16LE(2, 32); recording.writeUInt16LE(16, 34); recording.write("data", 36); recording.writeUInt32LE(1600, 40);
  const archiveOnly = process.argv.includes("--archive-only") || process.argv.includes("--serve-only")||process.argv.includes("--ui-only");
  const seed=[];for(let i=0;i<(archiveOnly?3:31);i++){const id=randomUUID(),path=`meetings/${id}/meeting-${i+1}.wav`;seed.push({id,title:`검증용 회의 ${String(i+1).padStart(2,'0')}`,path,name:`meeting-${i+1}.wav`,at:new Date(Date.now()+i).toISOString()});await mkdir(join(directory,'meetings',id),{recursive:true});await writeFile(join(directory,path),recording);}
  await withMeetings(async repo=>{await repo.sql.unsafe(`INSERT INTO meeting_meetings(id,title,meeting_date,uploaded_at,recording_order) SELECT id,title,'2026-12-29',at,jsonb_build_array(id::text) FROM jsonb_to_recordset($1::jsonb) AS x(id uuid,title text,at timestamptz)`,[repo.sql.json(seed)]);await repo.sql.unsafe(`INSERT INTO meeting_recordings(id,title,meeting_date,original_name,byte_size,content_type,object_path,storage_mode,state,uploaded_at,meeting_id,upload_status) SELECT id,title,'2026-12-29',name,1644,'audio/wav',path,'local','ready',at,id,'stored' FROM jsonb_to_recordset($1::jsonb) AS x(id uuid,title text,name text,path text,at timestamptz)`,[repo.sql.json(seed)]);});
  const serve = process.argv.includes("--serve") || process.argv.includes("--serve-only")||process.argv.includes("--ui-only");
  if (serve) {
    const { createServer } = await import("vite");
    const instance = await createServer({ configFile: resolve("vite.config.ts"), server: { middlewareMode: true }, appType: "spa" });
    vite = instance; app.use(instance.middlewares);
    await mkdir("output/playwright", { recursive: true });
    await writeFile("output/playwright/meeting-upload-test.wav", recording);
  }
  server = await new Promise<ReturnType<typeof app.listen>>(ok => { const handle = app.listen(serve ? 5188 : 0, "127.0.0.1", () => ok(handle)); });
  const address = server.address(); assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}/api/meetings`;
  process.env.ARCHIVE_PUBLIC_ORIGIN = `http://127.0.0.1:${address.port}`;
  if(process.argv.includes('--workflow-only')||process.argv.includes('--ui-only')){} else if (archiveOnly) {
    const first = await fetch(base).then(res=>res.json()) as MeetingPage;
    await checkArchive(process.env.ARCHIVE_PUBLIC_ORIGIN,first.items[0].id);
  } else {
  const getPage = (page: number) => fetch(`${base}?page=${page}`).then(res => res.json()) as Promise<MeetingPage>;
  const first = await getPage(1), second = await getPage(2), last = await getPage(3);
  assert.equal(first.total, 31); assert.equal(first.items.length, 15); assert.equal(second.items.length, 15); assert.equal(last.items.length, 1);
  assert.equal(first.items[0].title, "검증용 회의 31");
  assert.equal(new Set([...first.items, ...second.items, ...last.items].map(item => item.id)).size, 31);
  assert.equal((await getPage(999999)).page, 3);
  assert.equal((await fetch(`${base}?page=-1`).then(res => res.json())).page, 1);
  assert.ok(!("objectPath" in first.items[0]) && !("contentType" in first.items[0]));
  const id = randomUUID();
  const input = { id, title: "새 녹음 통합 검증", meetingDate: null, originalName: "new-meeting.wav", byteSize: recording.length };
  const post = (path: string, body: unknown = {}) => fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const prepared = await post("/uploads", input); assert.equal(prepared.status, 201);
  const ticket = await prepared.json() as UploadTicket; assert.equal(ticket.mode, "local");
  assert.equal((await post("/uploads", input)).status, 201);
  assert.equal((await post("/uploads", { ...input, title: "의도치 않은 덮어쓰기" })).status, 409);
  assert.equal((await getPage(1)).total, 31);
  const sent = await fetch(`${base}/${id}/file`, { method: "PUT", headers: { "Content-Type": "audio/wav" }, body: recording }); assert.equal(sent.status, 204);
  const [complete, concurrent] = await Promise.all([post(`/${id}/complete`), post(`/${id}/complete`)]);
  assert.equal(complete.status,202);assert.equal(concurrent.status,202);const queued=await complete.json() as any;assert.equal((await concurrent.json() as any).validation.id,queued.validation.id);assert.equal((await processNext('integration-test'))?.state,'succeeded');const completed=await post(`/${id}/complete`);assert.equal(completed.status,200);
  const saved = await completed.json() as MeetingDetail;
  assert.equal((await post(`/${id}/complete`).then(res => res.json())).uploadedAt, saved.uploadedAt);
  const after = await getPage(1); assert.equal(after.total, 32); assert.equal(after.items[0].id, id);
  assert.equal((await fetch(`${base}/${id}`).then(res => res.json())).title, input.title);
  const download = await fetch(`${base}/${id}/file?download=1`); assert.match(download.headers.get("content-disposition") || "", /attachment/);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), recording);
  const range = await fetch(`${base}/${id}/file`, { headers: { Range: "bytes=0-43" } }); assert.equal(range.status, 206); assert.equal((await range.arrayBuffer()).byteLength, 44);
  assert.equal((await fetch(`${base}/${randomUUID()}`)).status, 404);
  assert.equal((await post("/uploads", { ...input, id: randomUUID(), originalName: "unsafe.html" })).status, 400);
  console.log("PASS: isolated Postgres + anonymous upload + durable file + idempotent completion + latest order + 15-item pagination + range/download");
  await checkArchive(process.env.ARCHIVE_PUBLIC_ORIGIN,id);
  }
  if(!process.argv.includes('--serve-only')&&!process.argv.includes('--ui-only'))await checkMeetingWorkflow(process.env.ARCHIVE_PUBLIC_ORIGIN!,recording,client);
  if (serve) {
    if(process.argv.includes('--ui-only'))worker=setInterval(()=>{if(workerBusy)return;workerBusy=true;void processNext('browser-fixture').finally(()=>{workerBusy=false;});},3000);
    console.log(`Browser fixture ready: http://127.0.0.1:${address.port}/#/meetings`);
    await new Promise<void>(done => { process.once("SIGINT", done); process.once("SIGTERM", done);process.stdin.on("data",data=>{if(String(data).trim()==="stop")done();}); });
  }
} finally {
  if(worker)clearInterval(worker);while(workerBusy)await new Promise(ok=>setTimeout(ok,100));await vite?.close();
  if (server) await new Promise<void>((ok, fail) => server!.close(error => error ? fail(error) : ok()));
  if (created) { await client.unsafe(`DROP SCHEMA "${schema}" CASCADE`); console.log(`Removed isolated test schema: ${schema}`); }
  await client.end({ timeout: 5 });
  await rm(directory, { recursive: true, force: true });
}
