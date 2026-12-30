import {randomUUID} from 'node:crypto';
import postgres from "postgres";
import { MEETINGS_PAGE_SIZE, recordingType, type MeetingUpload, type MeetingDetail } from "../../shared/meetings.js";
import { meetingUploadSchema } from "../../shared/meeting-upload.js";
import {initializeMeetingWorkflow} from './schema.js';
import {changeMeeting,lockMeeting} from './workflow.js';
import {requestDatabaseClient} from '../storage.js';

export class MeetingError extends Error {
  publicCode?:string;
  constructor(public status: number, message: string) { super(message); }
}
export type StoredMeeting = MeetingDetail & {
  objectPath: string; mode: "blob" | "local"; state: "pending" | "ready";
  meetingId:string;partNo:number;audioStatus:string;uploadStatus:string;assetId:string|null;durationMs:number|null;sha256:string|null;activeVersion:number|null;
};
const columns = `r.id, m.title, m.meeting_date::text AS "meetingDate", r.original_name AS "originalName",
  coalesce(a.byte_size,r.byte_size)::float8 AS "byteSize", r.uploaded_at AS "uploadedAt", r.content_type AS "contentType",
  coalesce(a.object_path,r.object_path) AS "objectPath",coalesce(a.storage_mode,r.storage_mode) AS mode,r.state,r.meeting_id AS "meetingId",r.part_no AS "partNo",r.audio_status AS "audioStatus",r.upload_status AS "uploadStatus",r.asset_id AS "assetId",a.duration_ms::float8 AS "durationMs",a.sha256,r.active_transcript_version AS "activeVersion"`;
function decode(row: Record<string, any>): StoredMeeting {
  return { ...row, uploadedAt: row.uploadedAt ? new Date(row.uploadedAt).toISOString() : "" } as StoredMeeting;
}
export class MeetingRepository {
  constructor(readonly sql: postgres.TransactionSql) {}
  async initialize() {
    await this.sql.unsafe(`CREATE TABLE IF NOT EXISTS meeting_recordings (
      id UUID PRIMARY KEY, title TEXT NOT NULL, meeting_date DATE, original_name TEXT NOT NULL,
      byte_size BIGINT NOT NULL CHECK (byte_size > 0 AND byte_size <= 1073741824),
      content_type TEXT NOT NULL, object_path TEXT NOT NULL UNIQUE,
      storage_mode TEXT NOT NULL CHECK (storage_mode IN ('blob','local')),
      state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','ready')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(), uploaded_at TIMESTAMPTZ
    )`);
    await this.sql.unsafe(`LOCK TABLE meeting_recordings IN ACCESS EXCLUSIVE MODE`);
    await this.sql.unsafe(`CREATE INDEX IF NOT EXISTS meeting_recordings_latest ON meeting_recordings (uploaded_at DESC, id DESC) WHERE state='ready'`);
    // No direct anonymous PostgREST access; this app's server is the only metadata writer.
    await this.sql.unsafe(`ALTER TABLE meeting_recordings ENABLE ROW LEVEL SECURITY`);
    await this.sql.unsafe(`CREATE TABLE IF NOT EXISTS meeting_transcript_versions (
      id UUID PRIMARY KEY, recording_id UUID NOT NULL REFERENCES meeting_recordings(id) ON DELETE CASCADE,
      version INTEGER NOT NULL CHECK(version > 0), source TEXT NOT NULL DEFAULT 'external',
      body TEXT NOT NULL, content_hash TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
      UNIQUE(recording_id,version), UNIQUE(recording_id,content_hash)
    )`);
    await this.sql.unsafe(`CREATE TABLE IF NOT EXISTS meeting_transcript_segments (
      transcript_id UUID NOT NULL REFERENCES meeting_transcript_versions(id) ON DELETE CASCADE,
      segment_id TEXT NOT NULL, seq INTEGER NOT NULL, speaker TEXT, start_ms BIGINT, end_ms BIGINT, text TEXT NOT NULL,
      PRIMARY KEY(transcript_id,seq), UNIQUE(transcript_id,segment_id)
    )`);
    await this.sql.unsafe(`ALTER TABLE meeting_transcript_versions ENABLE ROW LEVEL SECURITY`);
    await this.sql.unsafe(`ALTER TABLE meeting_transcript_segments ENABLE ROW LEVEL SECURITY`);
    await initializeMeetingWorkflow(this.sql);
  }
  async get(id: string) {
    const rows = await this.sql.unsafe(`SELECT ${columns} FROM meeting_recordings r JOIN meeting_meetings m ON m.id=r.meeting_id LEFT JOIN meeting_assets a ON a.id=r.asset_id WHERE r.id=$1 AND m.deleted_at IS NULL AND m.purged_at IS NULL AND r.deleted_at IS NULL`, [id]);
    return rows[0] ? decode(rows[0]) : null;
  }
  async list(requested: number) {
    const [count] = await this.sql.unsafe(`SELECT count(*)::int AS total FROM meeting_recordings WHERE state='ready'`);
    const total = Number(count.total), totalPages = Math.max(1, Math.ceil(total / MEETINGS_PAGE_SIZE));
    const page = Math.min(requested, totalPages);
    // Intentionally select summary fields only: never join files, transcripts or analysis here.
    const rows = await this.sql.unsafe(`SELECT id,title,meeting_date::text AS "meetingDate",original_name AS "originalName",
      byte_size::float8 AS "byteSize",uploaded_at AS "uploadedAt" FROM meeting_recordings WHERE state='ready'
      ORDER BY uploaded_at DESC,id DESC LIMIT $1 OFFSET $2`, [MEETINGS_PAGE_SIZE, (page - 1) * MEETINGS_PAGE_SIZE]);
    return { items: rows.map(row => ({ ...row, uploadedAt: new Date(row.uploadedAt).toISOString() })), page, pageSize: MEETINGS_PAGE_SIZE, total, totalPages };
  }
  async prepare(input: MeetingUpload, mode: "blob" | "local") {
    const data = meetingUploadSchema.parse(input);
    const contentType = recordingType(data.originalName);
    if (!contentType) throw new MeetingError(400, "지원하는 녹음파일을 선택하세요.");
    const fileName = data.originalName.replace(/[/\\\u0000-\u001f\u007f?#%]/g, "_");
    let path = `meetings/${data.id}/${fileName}`;
    const meetingId=data.meetingId??data.id;await lockMeeting(this.sql,meetingId);
    await this.sql.unsafe(`INSERT INTO meeting_meetings(id,title,meeting_date,recording_order,research_enabled) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING`,[meetingId,data.title,data.meetingDate,this.sql.json([data.id]),data.researchEnabled]);
    const [owner]=await this.sql.unsafe(`SELECT deleted_at,purged_at,merged_into FROM meeting_meetings WHERE id=$1`,[meetingId]);
    if(owner.deleted_at||owner.purged_at||owner.merged_into)throw new MeetingError(409,'활성 회의에만 녹음을 추가할 수 있습니다.');
    const [part]=await this.sql.unsafe(`SELECT coalesce(max(part_no),0)+1 AS n FROM meeting_recordings WHERE meeting_id=$1`,[meetingId]);
    const [prior]=await this.sql.unsafe(`SELECT * FROM meeting_recordings WHERE id=$1`,[data.id]);
    if(prior?.audio_status==='missing'&&prior.original_name==='전사문 자료'){path=`meetings/${data.id}/${randomUUID()}-${fileName}`;await this.sql.unsafe(`UPDATE meeting_recordings SET original_name=$2,byte_size=$3,content_type=$4,object_path=$5,storage_mode=$6,upload_status='pending',batch_id=$7,fingerprint=$8 WHERE id=$1`,[data.id,data.originalName,data.byteSize,contentType,path,mode,data.batchId??null,data.fingerprint??null]);}
    await this.sql.unsafe(`INSERT INTO meeting_recordings(id,title,meeting_date,original_name,byte_size,content_type,object_path,storage_mode,meeting_id,part_no,batch_id,fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT(id) DO NOTHING`,[data.id,data.title,data.meetingDate,data.originalName,data.byteSize,contentType,path,mode,meetingId,part.n,data.batchId??null,data.fingerprint??null]);
    const stored = await this.get(data.id);if(!stored)throw new MeetingError(409,'자료가 삭제되거나 이동했습니다. 목록을 다시 확인하세요.');
    if ((!data.meetingId&&(stored.title !== data.title || stored.meetingDate !== data.meetingDate)) || stored.meetingId!==meetingId || stored.originalName !== data.originalName || stored.byteSize !== data.byteSize || stored.mode !== mode) {
      throw new MeetingError(409, "이 업로드 요청에 다른 내용이 이미 저장되어 있습니다. 새 업로드를 시작하세요.");
    }
    return stored;
  }
  async finish(id: string) {
    const changed=await this.sql.unsafe(`UPDATE meeting_recordings SET uploaded_at=CASE WHEN state='pending' OR audio_status='missing' THEN clock_timestamp() ELSE uploaded_at END,state='ready',audio_status='available',upload_status='stored' WHERE id=$1 AND (state='pending' OR audio_status='missing' OR upload_status='validating') RETURNING meeting_id,uploaded_at`, [id]);
    if(changed[0]){await this.sql.unsafe(`UPDATE meeting_meetings SET uploaded_at=greatest(uploaded_at,$2) WHERE id=$1`,[changed[0].meeting_id,changed[0].uploaded_at]);await changeMeeting(this.sql,changed[0].meeting_id,'녹음 저장 완료');}
    return this.get(id);
  }
}
export async function withMeetings<T>(work: (repo: MeetingRepository) => Promise<T>): Promise<T> {
  if (!process.env.DATABASE_URL) throw new MeetingError(503, "회의 기록 저장소가 아직 연결되지 않았습니다.");
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.VERCEL && /\.pooler\.supabase\.com$/.test(url.hostname) && url.port === "5432") url.port = "6543";
  const borrowed = requestDatabaseClient();
  const client = borrowed ?? postgres(url.toString(), { prepare: false, max: 1, idle_timeout: 5, connect_timeout: 10 });
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        return await client.begin("isolation level repeatable read", async sql => {
          const schema = process.env.MEETINGS_TEST_SCHEMA;
          if (schema) {
            if (!/^meeting_test_[a-z0-9_]+$/.test(schema)) throw new Error("Invalid isolated meeting schema");
            await sql.unsafe(`SET LOCAL search_path TO "${schema}"`);
          }
          // Drizzle installs identity JSON serializers on its client because it
          // pre-encodes its own values. Raw postgres.js sql.json() still expects
          // JSON.stringify, so adapt only this repository's borrowed transaction.
          // Never change the shared client's serializers: Drizzle may use it too.
          const transaction=borrowed?new Proxy(sql,{get(target,key,receiver){
            if(key==='json')return (value:Parameters<typeof sql.json>[0])=>{
              const encoded=JSON.stringify(value);
              if(encoded===undefined)throw new TypeError('Undefined is not a JSON value');
              return target.json(encoded);
            };
            return Reflect.get(target,key,receiver);
          }}):sql;
          return work(new MeetingRepository(transaction));
        }) as T;
      } catch (error: any) {
        // Only repeat a rolled-back metadata transaction. Request IDs remain immutable.
        if (error.code !== "40001" || attempt >= 2) throw error;
      }
    }
  } finally { if (!borrowed) await client.end({ timeout: 5 }); }
}
export function meetingSummary(meeting: StoredMeeting): MeetingDetail {
  return {id:meeting.id,title:meeting.title,meetingDate:meeting.meetingDate,originalName:meeting.originalName,byteSize:meeting.byteSize,uploadedAt:meeting.uploadedAt,contentType:meeting.contentType};
}
