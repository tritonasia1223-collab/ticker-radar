import { createHash } from "node:crypto";
import type postgres from "postgres";
import { transcriptUploadSchema, plainTranscriptSegments, type TranscriptUpload } from "../../shared/transcript-upload.js";
import type { TranscriptSegment } from "../../shared/archive.js";
import { ArchiveError } from "./http.js";

export async function transcriptVersions(sql: postgres.TransactionSql, id: string) {
  return sql.unsafe(`SELECT version,created_at AS "createdAt",source FROM meeting_transcript_versions WHERE recording_id=$1 ORDER BY version DESC`, [id]);
}
export async function saveTranscript(sql: postgres.TransactionSql, id: string, input: TranscriptUpload) {
  const data = transcriptUploadSchema.parse(input);
  const existing = await sql.unsafe(`SELECT id,state FROM meeting_recordings WHERE id=$1`, [id]);
  if (existing[0]?.state !== "ready") throw new ArchiveError(404, "RECORDING_NOT_FOUND", "녹음이 저장된 회의 기록을 찾을 수 없습니다.");
  await sql.unsafe(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, [`meeting-transcript:${id}`]);
  const hash = createHash("sha256").update(data.text, "utf8").digest("hex");
  const duplicate = await sql.unsafe(`SELECT id,version,recording_id,body FROM meeting_transcript_versions WHERE id=$1 OR (recording_id=$2 AND content_hash=$3)`, [data.id,id,hash]);
  if (duplicate.length) {
    const prior = duplicate.find(row => row.recording_id === id && row.body === data.text);
    if (!prior) throw new ArchiveError(409, "REQUEST_CONFLICT", "같은 요청 ID로 다른 전사문을 저장할 수 없습니다.");
    return { version: Number(prior.version), duplicate: true };
  }
  const [current] = await sql.unsafe(`SELECT coalesce(max(version),0)::int AS version FROM meeting_transcript_versions WHERE recording_id=$1`, [id]);
  if (Number(current.version) !== data.baseVersion) throw new ArchiveError(409, "VERSION_CONFLICT", "최신 전사 버전이 바뀌었습니다. 최신 내용을 확인한 뒤 다시 시도하세요.");
  const version = data.baseVersion + 1;
  await sql.unsafe(`INSERT INTO meeting_transcript_versions(id,recording_id,version,body,content_hash) VALUES($1,$2,$3,$4,$5)`, [data.id,id,version,data.text,hash]);
  const segments = plainTranscriptSegments(data.text);
  await sql.unsafe(`INSERT INTO meeting_transcript_segments(transcript_id,segment_id,seq,text)
    SELECT $1::uuid,s.segment_id,s.seq,s.text FROM jsonb_to_recordset($2::jsonb) AS s(segment_id text,seq int,text text)`, [data.id, sql.json(segments)]);
  return { version, duplicate: false };
}
export async function readTranscript(sql: postgres.TransactionSql, id: string, version: number | null, offset = 0, limit = 100) {
  const rows = await sql.unsafe(`SELECT id,version,source,created_at AS "createdAt" FROM meeting_transcript_versions WHERE recording_id=$1 AND ($2::int IS NULL OR version=$2) ORDER BY version DESC LIMIT 1`, [id,version]);
  const row = rows[0];
  if (!row) throw new ArchiveError(version == null ? 409 : 404, version == null ? "TRANSCRIPT_NOT_READY" : "TRANSCRIPT_VERSION_NOT_FOUND", version == null ? "등록된 전사문이 없습니다." : "지정한 전사 버전을 찾을 수 없습니다.");
  const segments = await sql.unsafe(`SELECT segment_id,seq,speaker,start_ms::float8 AS start_ms,end_ms::float8 AS end_ms,text FROM meeting_transcript_segments WHERE transcript_id=$1 AND seq>$2 ORDER BY seq LIMIT $3`, [row.id, offset, limit + 1]);
  const more = segments.length > limit;
  const items = segments.slice(0, limit) as unknown as TranscriptSegment[];
  return { version: Number(row.version), source: "external" as const, review_status: "unreviewed" as const, created_at: new Date(row.createdAt).toISOString(), segments: items, next: more ? items.at(-1)!.seq : null };
}
export async function fullTranscript(sql: postgres.TransactionSql, id: string, version: number | null) {
  const rows = await sql.unsafe(`SELECT id,version,body FROM meeting_transcript_versions WHERE recording_id=$1 AND ($2::int IS NULL OR version=$2) ORDER BY version DESC LIMIT 1`, [id,version]);
  if (!rows[0]) throw new ArchiveError(version == null ? 409 : 404, version == null ? "TRANSCRIPT_NOT_READY" : "TRANSCRIPT_VERSION_NOT_FOUND", "요청한 전사문이 없습니다.");
  const row = rows[0];
  const segments = await sql.unsafe(`SELECT segment_id,seq,speaker,start_ms::float8 AS start_ms,end_ms::float8 AS end_ms,text FROM meeting_transcript_segments WHERE transcript_id=$1 ORDER BY seq`, [row.id]) as unknown as TranscriptSegment[];
  return { version: Number(row.version), body: String(row.body), segments };
}
