import {createHash} from 'node:crypto';
import type postgres from 'postgres';
import {transcriptUploadSchema,plainTranscriptSegments,type TranscriptUpload} from '../../shared/transcript-upload.js';
import {transcriptDocumentSchema,type Segment} from '../../shared/meeting-workflow.js';
import {equal} from '../../shared/cap-collaboration.js';
import {fail,lockMeeting,changeMeeting,readMeeting} from '../meetings/workflow.js';
export async function transcriptVersions(sql:postgres.TransactionSql,id:string){return sql.unsafe(`SELECT v.version,v.created_at AS "createdAt",v.source,v.reason,v.review_status AS "reviewStatus",v.provider,v.model,v.quality_status AS "qualityStatus",q.summary AS "qualitySummary",(r.active_transcript_version=v.version) AS active FROM meeting_transcript_versions v JOIN meeting_recordings r ON r.id=v.recording_id LEFT JOIN meeting_quality_runs q ON q.id=v.quality_run_id WHERE v.recording_id=$1 ORDER BY v.version DESC`,[id]);}
export async function storeTranscript(sql:postgres.TransactionSql,id:string,input:{id:string;baseVersion:number;body:string;segments:Segment[];source:'external'|'auto'|'corrected';reason?:string;provider?:string;model?:string;rawPath?:string;activate?:boolean;plain?:boolean}){
  const [existing]=await sql.unsafe(`SELECT meeting_id FROM meeting_recordings WHERE id=$1 AND state='ready' AND deleted_at IS NULL`,[id]);const meetingId=existing?.meeting_id;
  if(!meetingId)throw fail(404,'RECORDING_NOT_FOUND','회의 자료를 찾을 수 없습니다.');
  await lockMeeting(sql,meetingId);await sql.unsafe(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,['meeting-transcript:'+id]);
  const [recording]=await sql.unsafe(`SELECT r.active_transcript_version,a.duration_ms::float8 AS duration_ms,m.deleted_at,m.purged_at,m.purge_requested FROM meeting_recordings r JOIN meeting_meetings m ON m.id=r.meeting_id LEFT JOIN meeting_assets a ON a.id=r.asset_id WHERE r.id=$1`,[id]);
  if(recording.deleted_at||recording.purged_at||recording.purge_requested)throw fail(410,'MEETING_REMOVED','삭제된 회의에는 전사문을 저장할 수 없습니다.');
  const document=transcriptDocumentSchema.parse({body:input.body,segments:input.segments});
  if(recording.duration_ms&&document.segments.some(s=>s.end_ms!==null&&s.end_ms>Number(recording.duration_ms)))throw fail(400,'SEGMENT_OUTSIDE_AUDIO','원본 길이를 벗어난 구간 시각이 있습니다.');
  const hash=createHash('sha256').update(input.plain?input.body:JSON.stringify({source:input.source,body:input.body,segments:document.segments}),'utf8').digest('hex');
  const prior=await sql.unsafe(`SELECT id,recording_id,version,body,content_hash FROM meeting_transcript_versions WHERE id=$1 OR (recording_id=$2 AND content_hash=$3)`,[input.id,id,hash]);
  if(prior.length){const same=prior.find(row=>row.recording_id===id&&row.content_hash===hash&&row.body===input.body);if(!same)throw fail(409,'REQUEST_CONFLICT','같은 요청 ID로 다른 전사문을 저장할 수 없습니다.');return {version:Number(same.version),duplicate:true,active:Number(recording.active_transcript_version)===Number(same.version)};}
  const [current]=await sql.unsafe(`SELECT coalesce(max(version),0)::int AS version FROM meeting_transcript_versions WHERE recording_id=$1`,[id]);
  if(Number(current.version)!==input.baseVersion)throw fail(409,'VERSION_CONFLICT','최신 전사 버전이 바뀌었습니다. 작성본을 보존하고 최신 내용을 확인하세요.');
  const version=Number(current.version)+1;
  await sql.unsafe(`INSERT INTO meeting_transcript_versions(id,recording_id,version,body,content_hash,source,reason,provider,model,raw_path) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[input.id,id,version,input.body,hash,input.source,input.reason??'',input.provider??null,input.model??null,input.rawPath??null]);
  await sql.unsafe(`INSERT INTO meeting_transcript_segments(transcript_id,segment_id,seq,speaker,start_ms,end_ms,text) SELECT $1::uuid,s.segment_id,s.seq,s.speaker,s.start_ms,s.end_ms,s.text FROM jsonb_to_recordset($2::jsonb) AS s(segment_id text,seq int,speaker text,start_ms bigint,end_ms bigint,text text)`,[input.id,sql.json(document.segments)]);
  const activate=!recording.active_transcript_version||input.activate===true;
  if(activate)await sql.unsafe(`UPDATE meeting_recordings SET active_transcript_version=$2 WHERE id=$1`,[id,version]);
  await changeMeeting(sql,meetingId,input.source==='corrected'?'전사문 교정':'전사 버전 추가');const [audio]=await sql.unsafe("SELECT asset_id FROM meeting_recordings WHERE id=$1 AND audio_status='available'",[id]);if(audio?.asset_id){const {queueQuality}=await import('../meetings/quality.js');await queueQuality(sql,id,version);}return {version,duplicate:false,active:activate};
}
export async function saveTranscript(sql:postgres.TransactionSql,id:string,input:TranscriptUpload,activate=true){const data=transcriptUploadSchema.parse(input);return storeTranscript(sql,id,{...data,body:data.text,segments:plainTranscriptSegments(data.text),source:'external',plain:true,activate});}
export async function fullTranscript(sql:postgres.TransactionSql,id:string,version:number|null){
  const rows=await sql.unsafe(`SELECT v.id,v.version,v.body,v.source,v.review_status,v.reason,v.created_at FROM meeting_transcript_versions v JOIN meeting_recordings r ON r.id=v.recording_id WHERE v.recording_id=$1 AND v.version=coalesce($2::int,r.active_transcript_version)`,[id,version]);
  if(!rows[0])throw fail(version===null?409:404,version===null?'TRANSCRIPT_NOT_READY':'TRANSCRIPT_VERSION_NOT_FOUND','요청한 전사문이 없습니다.');
  const row=rows[0],segments=await sql.unsafe(`SELECT segment_id,seq,speaker,start_ms::float8 AS start_ms,end_ms::float8 AS end_ms,text FROM meeting_transcript_segments WHERE transcript_id=$1 ORDER BY seq`,[row.id]) as unknown as Segment[];
  return {version:Number(row.version),body:String(row.body),source:String(row.source),review_status:String(row.review_status),reason:String(row.reason),created_at:new Date(row.created_at).toISOString(),segments};
}
export async function readTranscript(sql:postgres.TransactionSql,id:string,version:number|null,offset=0,limit=100,q='',at:number|null=null,segmentId:string|null=null){
  const [row]=await sql.unsafe(`SELECT v.id,v.version,v.source,v.review_status,v.created_at FROM meeting_transcript_versions v JOIN meeting_recordings r ON r.id=v.recording_id WHERE v.recording_id=$1 AND v.version=coalesce($2::int,r.active_transcript_version)`,[id,version]);
  if(!row)throw fail(version===null?409:404,version===null?'TRANSCRIPT_NOT_READY':'TRANSCRIPT_VERSION_NOT_FOUND','요청한 전사문이 없습니다.');
  if(segmentId){const [located]=await sql.unsafe(`SELECT seq FROM meeting_transcript_segments WHERE transcript_id=$1 AND segment_id=$2`,[row.id,segmentId]);if(!located)throw fail(404,'SEGMENT_NOT_FOUND','인용한 구간이 없습니다.');offset=Math.floor((Number(located.seq)-1)/limit)*limit;}else if(at!==null){const [located]=await sql.unsafe(`SELECT seq FROM meeting_transcript_segments WHERE transcript_id=$1 AND start_ms<=$2 AND end_ms>$2 ORDER BY start_ms DESC LIMIT 1`,[row.id,at]);if(located)offset=Math.floor((Number(located.seq)-1)/limit)*limit;}
  const pattern='%'+q.replace(/[\\%_]/g,'\\$&')+'%';
  const rows=await sql.unsafe(`SELECT segment_id,seq,speaker,start_ms::float8 AS start_ms,end_ms::float8 AS end_ms,text FROM meeting_transcript_segments WHERE transcript_id=$1 AND seq>$2 AND (text ILIKE $4 OR speaker ILIKE $4) ORDER BY seq LIMIT $3`,[row.id,offset,limit+1,pattern]);
  const segments=rows.slice(0,limit) as unknown as Segment[];
  return {version:Number(row.version),source:String(row.source),review_status:String(row.review_status),created_at:new Date(row.created_at).toISOString(),segments,offset,next:rows.length>limit?segments.at(-1)!.seq:null};
}
export async function correctTranscript(sql:postgres.TransactionSql,id:string,input:{id:string;baseVersion:number;reason:string;changes:{segment_id:string;before:Segment;after:Segment}[]}){
  const [r]=await sql.unsafe(`SELECT meeting_id,active_transcript_version FROM meeting_recordings WHERE id=$1`,[id]);if(!r)throw fail(404,'RECORDING_NOT_FOUND','자료를 찾을 수 없습니다.');
  await lockMeeting(sql,r.meeting_id);
  const operation={kind:'transcript-correction',recordingId:id,...input};const [prior]=await sql.unsafe(`SELECT request,response FROM meeting_operations WHERE id=$1`,[input.id]);if(prior){if(!equal(prior.request,operation))throw fail(409,'REQUEST_CONFLICT','같은 요청 ID의 교정 내용을 바꿀 수 없습니다.');return {...prior.response,duplicate:true};}
  const current=await fullTranscript(sql,id,null),original=await fullTranscript(sql,id,input.baseVersion);
  const segments=current.segments.map(s=>({...s}));
  for(const change of input.changes){const old=original.segments.find(s=>s.segment_id===change.segment_id),index=segments.findIndex(s=>s.segment_id===change.segment_id);if(!old||index<0||!equal(old,change.before)||!equal(segments[index],change.before))throw Object.assign(fail(409,'SEGMENT_CONFLICT','이 구간이 다른 기기에서 바뀌었습니다. 교정 초안은 보존했습니다.'),{current:{version:current.version,segment:segments[index]??null}});if(change.after.segment_id!==change.segment_id||change.after.seq!==old.seq)throw fail(400,'INVALID_SEGMENT','교정으로 구간 ID와 순서를 바꿀 수 없습니다.');segments[index]=change.after;}
  const [latest]=await sql.unsafe(`SELECT max(version)::int AS version FROM meeting_transcript_versions WHERE recording_id=$1`,[id]);
  const result=await storeTranscript(sql,id,{id:input.id,baseVersion:Number(latest.version),segments,body:segments.map(s=>s.text).join('\n\n'),source:'corrected',reason:input.reason,activate:true});await sql.unsafe(`INSERT INTO meeting_operations(id,meeting_id,request,response) VALUES($1,$2,$3,$4)`,[input.id,r.meeting_id,sql.json(operation),sql.json(result)]);return result;
}
export async function chooseTranscript(sql:postgres.TransactionSql,id:string,version:number,review?:boolean){
  const [r]=await sql.unsafe(`SELECT meeting_id FROM meeting_recordings WHERE id=$1`,[id]);if(!r)throw fail(404,'RECORDING_NOT_FOUND','자료를 찾을 수 없습니다.');await lockMeeting(sql,r.meeting_id);await readMeeting(sql,r.meeting_id);const full=await fullTranscript(sql,id,version);const [active]=await sql.unsafe(`SELECT active_transcript_version FROM meeting_recordings WHERE id=$1`,[id]);if(review===undefined&&Number(active.active_transcript_version)===version||review!==undefined&&(full.review_status==='reviewed')===review)return {version};
  if(review!==undefined)await sql.unsafe(`UPDATE meeting_transcript_versions SET review_status=$3,reviewed_at=CASE WHEN $4 THEN clock_timestamp() ELSE NULL END,reviewed_by=CASE WHEN $4 THEN '관리자' ELSE NULL END WHERE recording_id=$1 AND version=$2`,[id,version,review?'reviewed':'unreviewed',review]);
  else await sql.unsafe(`UPDATE meeting_recordings SET active_transcript_version=$2 WHERE id=$1`,[id,version]);
  await changeMeeting(sql,r.meeting_id,review!==undefined?'전사문 검수 상태 변경':'사용할 전사 버전 변경');return {version};
}
