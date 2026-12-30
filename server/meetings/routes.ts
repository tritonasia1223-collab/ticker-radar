import type { Express, Request, Response, NextFunction } from "express";
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, stat, link, unlink } from "node:fs/promises";
import { resolve, dirname, sep } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { head, del, issueSignedToken, presignUrl, getDownloadUrl } from "@vercel/blob";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { z } from "zod";
import { meetingPageNumber, type UploadTicket } from "../../shared/meetings.js";
import { meetingUploadSchema } from "../../shared/meeting-upload.js";
import { MeetingError, withMeetings, meetingSummary, type StoredMeeting } from "./storage.js";
import {registerMeetingWorkflowRoutes} from './workflow-routes.js';
import {meetingList} from './catalog.js';
import {enqueue} from './jobs.js';
import {requireAdmin,adminSession,rateLimit} from './admin.js';

export function meetingStorageMode(): "blob" | "local" | null {
  if (process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  if (!process.env.VERCEL && process.env.DEPLOY_TARGET !== "vercel" && process.env.NODE_ENV !== "production") return "local";
  return null;
}
function localPath(path: string) {
  const root = resolve(process.env.MEETINGS_LOCAL_DIR || ".local/meetings");
  const absolute = resolve(root, path);
  if (!absolute.startsWith(root + sep)) throw new MeetingError(400, "잘못된 파일 경로입니다.");
  return absolute;
}
async function requireMeeting(id: string, ready = false) {
  const valid = z.string().uuid().safeParse(id);
  if (!valid.success) throw new MeetingError(404, "회의 기록을 찾을 수 없습니다.");
  const item = await withMeetings(repo => repo.get(id));
  if (!item || (ready && item.state !== "ready")) throw new MeetingError(404, "회의 기록을 찾을 수 없습니다.");
  return item;
}
async function finishUpload(item: StoredMeeting) {
  if (item.state === "ready"&&item.audioStatus==='available'&&item.assetId) return {item,job:null};
  const size = item.mode === "local" ? (await stat(localPath(item.objectPath))).size : (await head(item.objectPath)).size;
  if (size !== item.byteSize) throw new MeetingError(409, "파일 전송이 아직 끝나지 않았습니다. 다시 시도하세요.");
  const job=await withMeetings(async repo=>{await repo.sql.unsafe(`UPDATE meeting_jobs SET state='queued',attempts=0,error_code=NULL,outputs='{}',next_run=now() WHERE recording_id=$1 AND type='validate' AND state IN('failed','awaiting_upload')`,[item.id]);await repo.sql.unsafe(`UPDATE meeting_recordings SET upload_status='validating' WHERE id=$1 AND upload_status NOT IN ('stored','duplicate')`,[item.id]);return enqueue(repo.sql,{requestId:item.id,type:'validate',recordingId:item.id,meetingId:item.meetingId,dedupKey:'validate:'+item.id,inputs:{recordingId:item.id}});});
  return {item,job};
}
const route = (work: (req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response, _next: NextFunction) => {
  res.set("Cache-Control", "no-store");
  try { await work(req, res); }
  catch (error) {
    if (res.headersSent) { res.end(); return; }
    const status = error instanceof MeetingError ? error.status : error instanceof z.ZodError ? 400 : 503;
    const message = error instanceof MeetingError ? error.message : error instanceof z.ZodError ? error.issues[0]?.message : "회의 기록을 불러오거나 저장하지 못했습니다. 잠시 후 다시 시도하세요.";
    res.status(status).json({ error: message });
  }
};
export function registerMeetingRoutes(app: Express) {
  registerMeetingWorkflowRoutes(app);
  app.get("/api/meetings", route(async (req, res) => {
    const started=performance.now();
    if(req.query.trash==='true')await requireAdmin(req);
    const page = await withMeetings(repo => meetingList(repo.sql,meetingPageNumber(req.query.page),req.query));
    res.set('Server-Timing',`meeting-list;dur=${(performance.now()-started).toFixed(1)}`);
    res.json({ ...page, uploadEnabled: !!meetingStorageMode() });
  }));
  // Open contribution is intentional: the user explicitly authorized every site visitor to upload.
  // No passwords or account checks. Constrain paths/types/sizes and never grant overwrite/delete.
  app.post('/api/meetings/:id/reset-original',route(async(req,res)=>{const id=z.string().uuid().parse(req.params.id),admin=await adminSession(req);if(admin)await requireAdmin(req);await withMeetings(async repo=>{const [r]=await repo.sql.unsafe(`SELECT * FROM meeting_recordings WHERE id=$1 FOR UPDATE`,[id]);if(!r||r.asset_id||r.upload_status!=='failed'||r.state==='ready'&&r.audio_status!=='missing')throw new MeetingError(409,'검증에 실패한 미연결 원본만 초기화할 수 있습니다.');if(!admin&&(r.state==='ready'||!r.batch_id||r.batch_id!==req.body?.batchId))throw new MeetingError(401,'이 업로드 묶음이나 관리 모드에서만 초기화할 수 있습니다.');if(r.object_path.startsWith('meetings/'+id+'/')){if(r.storage_mode==='blob')await del(r.object_path);else await unlink(localPath(r.object_path)).catch((e:any)=>{if(e.code!=='ENOENT')throw e;});}await repo.sql.unsafe(`UPDATE meeting_recordings SET original_name='전사문 자료',byte_size=1,content_type='text/plain',object_path='transcript-only/'||id::text,audio_status='missing',upload_status='pending' WHERE id=$1`,[id]);await repo.sql.unsafe(`UPDATE meeting_jobs SET state='awaiting_upload',owner=NULL,lease_until=NULL WHERE recording_id=$1 AND type='validate' AND state='failed'`,[id]);});res.json({id,reset:true});}));
  app.post("/api/meetings/uploads", route(async (req, res) => {
    const mode = meetingStorageMode();
    if (!mode) throw new MeetingError(503, "녹음파일 저장소 연결이 필요합니다. 연결 후 업로드할 수 있습니다.");
    const input=meetingUploadSchema.parse(req.body);await rateLimit(req,res,'audio-upload',200,86400,input.byteSize,100*1024**3);
    const prior=await withMeetings(repo=>repo.get(input.id));
    if(prior?.audioStatus==='missing')await requireAdmin(req);
    if(input.meetingId&&input.meetingId!==input.id&&!await adminSession(req)){
      const owned=input.batchId&&await withMeetings(repo=>repo.sql.unsafe(`SELECT id FROM meeting_recordings WHERE meeting_id=$1 AND batch_id=$2 LIMIT 1`,[input.meetingId!,input.batchId!]));if(!owned?.length)throw new MeetingError(401,'기존 회의에 파일을 추가하려면 관리 모드를 열어주세요.');
    }
    const item = await withMeetings(repo => repo.prepare(input, mode));
    res.status(201).json({ id: item.id, objectPath: item.objectPath, mode } satisfies UploadTicket);
  }));
  app.post("/api/meetings/blob-upload", route(async (req, res) => {
    if (meetingStorageMode() !== "blob") throw new MeetingError(503, "녹음파일 저장소가 연결되지 않았습니다.");
    const result = await handleUpload({
      body: req.body as HandleUploadBody, request: req,
      onBeforeGenerateToken: async (pathname, payload) => {
        const { id } = z.object({ id: z.string().uuid() }).parse(JSON.parse(payload || "{}"));
        const item = await requireMeeting(id);
        if (item.objectPath !== pathname || item.mode !== "blob" || (item.state !== "pending"&&item.audioStatus!=='missing')) throw new MeetingError(409, "유효하지 않은 업로드 요청입니다.");
        return { allowedContentTypes: [item.contentType], maximumSizeInBytes: item.byteSize,
          validUntil: Date.now() + 60 * 60 * 1000, allowOverwrite: false, addRandomSuffix: false,
          tokenPayload: JSON.stringify({ id: item.id }) };
      },
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        const { id } = z.object({ id: z.string().uuid() }).parse(JSON.parse(tokenPayload || "{}"));
        const item = await requireMeeting(id);
        if (item.objectPath !== blob.pathname || item.mode !== "blob") throw new MeetingError(400, "파일 정보가 일치하지 않습니다.");
        await finishUpload(item);
      },
    });
    res.json(result);
  }));
  app.put("/api/meetings/:id/file", route(async (req, res) => {
    if (meetingStorageMode() !== "local") throw new MeetingError(405, "직접 업로드를 이용하세요.");
    const item = await requireMeeting(String(req.params.id));
    if (item.mode !== "local") throw new MeetingError(400, "유효하지 않은 업로드 요청입니다.");
    if (item.state === "ready"&&item.audioStatus!=='missing') { res.status(204).end(); return; }
    if (req.headers["content-type"]?.split(";")[0] !== item.contentType) throw new MeetingError(400, "파일 형식이 일치하지 않습니다.");
    const finalPath = localPath(item.objectPath), temporary = `${finalPath}.${randomUUID()}.part`;
    await mkdir(dirname(finalPath), { recursive: true });
    let bytes = 0;
    try {
      await pipeline(req, new Transform({ transform(chunk, _encoding, done) {
        bytes += chunk.length;
        done(bytes > item.byteSize ? new MeetingError(413, "파일 크기가 업로드 요청과 다릅니다.") : null, chunk);
      } }), createWriteStream(temporary, { flags: "wx" }));
      if (bytes !== item.byteSize) throw new MeetingError(400, "파일 전송이 완료되지 않았습니다.");
      try { await link(temporary, finalPath); }
      catch (error: any) { if (error.code !== "EEXIST") throw error; }
      res.status(204).end();
    } finally { await unlink(temporary).catch(() => {}); }
  }));
  app.post("/api/meetings/:id/complete", route(async (req, res) => {
    const result = await finishUpload(await requireMeeting(String(req.params.id)));
    res.status(result.job?202:200).json({...meetingSummary(result.item),meetingId:result.item.meetingId,validation:result.job});
  }));
  app.get("/api/meetings/:id", route(async (req, res) => {
    res.json(meetingSummary(await requireMeeting(String(req.params.id), true)));
  }));
  app.get("/api/meetings/:id/file", route(async (req, res) => {
    const item = await requireMeeting(String(req.params.id), true);
    if(item.audioStatus!=='available')throw new MeetingError(404,'등록된 녹음 원본이 없습니다.');
    res.set("X-Content-Type-Options", "nosniff");
    if (item.mode === "local") {
      if (meetingStorageMode() !== "local") throw new MeetingError(404, "파일을 찾을 수 없습니다.");
      res.type(item.contentType);
      if (req.query.download === "1") res.attachment(item.originalName);
      await new Promise<void>((ok, fail) => res.sendFile(localPath(item.objectPath), { cacheControl: false }, error => error ? fail(error) : ok()));
    } else {
      const token = await issueSignedToken({ pathname: item.objectPath, operations: ["get"], validUntil: Date.now() + 15 * 60 * 1000 });
      const { presignedUrl } = await presignUrl(token, { operation: "get", pathname: item.objectPath, access: "private" });
      res.redirect(307, req.query.download === "1" ? getDownloadUrl(presignedUrl) : presignedUrl);
    }
  }));
}
