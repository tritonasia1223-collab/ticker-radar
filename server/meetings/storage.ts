import postgres from "postgres";
import { MEETINGS_PAGE_SIZE, recordingType, type MeetingUpload, type MeetingDetail } from "../../shared/meetings.js";
import { meetingUploadSchema } from "../../shared/meeting-upload.js";

export class MeetingError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export type StoredMeeting = MeetingDetail & {
  objectPath: string; mode: "blob" | "local"; state: "pending" | "ready";
};
const columns = `id, title, meeting_date::text AS "meetingDate", original_name AS "originalName",
  byte_size::float8 AS "byteSize", uploaded_at AS "uploadedAt", content_type AS "contentType",
  object_path AS "objectPath", storage_mode AS mode, state`;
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
  }
  async get(id: string) {
    const rows = await this.sql.unsafe(`SELECT ${columns} FROM meeting_recordings WHERE id=$1`, [id]);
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
    const path = `meetings/${data.id}/${fileName}`;
    await this.sql.unsafe(`INSERT INTO meeting_recordings(id,title,meeting_date,original_name,byte_size,content_type,object_path,storage_mode)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO NOTHING`,
    [data.id, data.title, data.meetingDate, data.originalName, data.byteSize, contentType, path, mode]);
    const stored = (await this.get(data.id))!;
    if (stored.title !== data.title || stored.meetingDate !== data.meetingDate || stored.originalName !== data.originalName || stored.byteSize !== data.byteSize || stored.mode !== mode) {
      throw new MeetingError(409, "이 업로드 요청에 다른 내용이 이미 저장되어 있습니다. 새 업로드를 시작하세요.");
    }
    return stored;
  }
  async finish(id: string) {
    await this.sql.unsafe(`UPDATE meeting_recordings SET state='ready',uploaded_at=clock_timestamp() WHERE id=$1 AND state='pending'`, [id]);
    return this.get(id);
  }
}
export async function withMeetings<T>(work: (repo: MeetingRepository) => Promise<T>): Promise<T> {
  if (!process.env.DATABASE_URL) throw new MeetingError(503, "회의 기록 저장소가 아직 연결되지 않았습니다.");
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.VERCEL && /\.pooler\.supabase\.com$/.test(url.hostname) && url.port === "5432") url.port = "6543";
  const client = postgres(url.toString(), { prepare: false, max: 1, idle_timeout: 5, connect_timeout: 10 });
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        return await client.begin("isolation level repeatable read", async sql => {
          const schema = process.env.MEETINGS_TEST_SCHEMA;
          if (schema) {
            if (!/^meeting_test_[a-z0-9_]+$/.test(schema)) throw new Error("Invalid isolated meeting schema");
            await sql.unsafe(`SET LOCAL search_path TO "${schema}"`);
          }
          return work(new MeetingRepository(sql));
        }) as T;
      } catch (error: any) {
        // Only repeat a rolled-back metadata transaction. Request IDs remain immutable.
        if (error.code !== "40001" || attempt >= 2) throw error;
      }
    }
  } finally { await client.end({ timeout: 5 }); }
}
export function meetingSummary(meeting: StoredMeeting): MeetingDetail {
  const { objectPath: _path, mode: _mode, state: _state, ...detail } = meeting;
  return detail;
}
