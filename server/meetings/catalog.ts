import {speechJobSql,recordingSpeechState} from './automatic.js';
import {randomUUID} from 'node:crypto';
import type postgres from 'postgres';
import {z} from 'zod';
import {workflowFiltersSchema} from '../../shared/meeting-workflow.js';
import {archiveOrigin,encodeCursor,decodeCursor} from '../archive/http.js';
import {fail,readMeeting} from './workflow.js';
const iso=(x:any)=>x?new Date(x).toISOString():null;
export function filterQuery(input:any){const f=workflowFiltersSchema.parse(input),q=f.q.trim(),pattern='%'+q.replace(/[\\%_]/g,'\\$&')+'%';return {f,params:[pattern,q,f.from??null,f.to??null,f.topic??null,f.transcript,f.review,f.research,f.trash==='true']};}
const scope=`m.merged_into IS NULL AND m.purged_at IS NULL AND (($9::boolean AND m.deleted_at IS NOT NULL) OR (NOT $9::boolean AND m.deleted_at IS NULL)) AND EXISTS(SELECT 1 FROM meeting_recordings r WHERE r.meeting_id=m.id AND r.state='ready' AND r.deleted_at IS NULL)
 AND ($3::date IS NULL OR m.meeting_date>=$3::date) AND ($4::date IS NULL OR m.meeting_date<=$4::date) AND ($5::text IS NULL OR m.topics ? $5)
 AND ($8='all' OR m.research_enabled=($8='yes'))
 AND (CASE WHEN $2='' THEN true ELSE m.title ILIKE $1 OR m.topics::text ILIKE $1 OR EXISTS(SELECT 1 FROM meeting_recordings r LEFT JOIN meeting_transcript_versions v ON v.recording_id=r.id AND v.version=r.active_transcript_version WHERE r.meeting_id=m.id AND r.deleted_at IS NULL AND (r.original_name ILIKE $1 OR v.body ILIKE $1)) END)
 AND ($6='all' OR $6='none' AND NOT EXISTS(SELECT 1 FROM meeting_recordings r WHERE r.meeting_id=m.id AND r.active_transcript_version IS NOT NULL AND r.deleted_at IS NULL)
 OR $6='ready' AND EXISTS(SELECT 1 FROM meeting_recordings r WHERE r.meeting_id=m.id AND r.active_transcript_version IS NOT NULL AND r.deleted_at IS NULL)
 OR $6 IN('queued','running','failed') AND EXISTS(SELECT 1 FROM meeting_jobs j JOIN meeting_recordings r ON r.id=j.recording_id LEFT JOIN meeting_jobs child ON child.id::text=j.outputs->>'childJobId' WHERE r.meeting_id=m.id AND j.type IN('transcribe','reuse_transcript','auto_transcribe') AND (($6='queued' AND coalesce(child.state,j.state) IN('queued','waiting','awaiting_configuration','waiting_validation','paused') AND NOT(coalesce(child.state,j.state)='waiting' AND EXISTS(SELECT 1 FROM meeting_job_parts p WHERE p.job_id=coalesce(child.id,j.id) AND (p.request_token IS NOT NULL OR p.state IN('running','callback','succeeded'))))) OR ($6='failed' AND coalesce(child.state,j.state) IN('failed','needs_attention')) OR ($6='running' AND (coalesce(child.state,j.state)='running' OR coalesce(child.state,j.state)='waiting' AND EXISTS(SELECT 1 FROM meeting_job_parts p WHERE p.job_id=coalesce(child.id,j.id) AND (p.request_token IS NOT NULL OR p.state IN('running','callback','succeeded')))))) AND j.id=(SELECT id FROM meeting_jobs latest WHERE latest.type IN('transcribe','reuse_transcript','auto_transcribe') AND latest.recording_id=r.id ORDER BY latest.created_at DESC LIMIT 1)))
 AND ($7='all' OR EXISTS(SELECT 1 FROM meeting_recordings r JOIN meeting_transcript_versions v ON v.recording_id=r.id AND v.version=r.active_transcript_version WHERE r.meeting_id=m.id AND v.review_status=$7))`;
export async function meetingList(sql:postgres.TransactionSql,requested:number,input:any={}){
  const {params}=filterQuery(input);
  // Count and select the bounded page in one round trip. Only matching IDs and
  // upload times are materialized; file summaries are built after LIMIT 15.
  const [result]=await sql.unsafe(`WITH filtered AS MATERIALIZED (
    SELECT m.id,m.uploaded_at FROM meeting_meetings m WHERE ${scope}
  ), totals AS (SELECT count(*)::int AS total FROM filtered), bounds AS (
    SELECT total,greatest(1,ceil(total::numeric/15)::int) AS total_pages FROM totals
  ), pagination AS (
    SELECT total,total_pages,least($10::int,total_pages) AS page FROM bounds
  ), selected AS (
    SELECT id FROM filtered ORDER BY uploaded_at DESC,id DESC LIMIT 15 OFFSET ((SELECT page FROM pagination)-1)*15
  ) SELECT pagination.total,pagination.total_pages AS "totalPages",pagination.page,
    coalesce((SELECT jsonb_agg(item ORDER BY item."uploadedAt" DESC,item.id DESC) FROM (
    SELECT m.id,m.title,m.meeting_date::text AS "meetingDate",m.uploaded_at AS "uploadedAt",m.version::float8 AS version,m.topics,m.research_enabled AS "researchEnabled",m.deleted_at AS "deletedAt",
    (SELECT count(*)::int FROM meeting_recordings r WHERE r.meeting_id=m.id AND r.state='ready' AND r.deleted_at IS NULL) AS "fileCount",
    coalesce((SELECT sum(CASE WHEN r.audio_status='available' THEN coalesce(a.byte_size,r.byte_size) ELSE 0 END)::float8 FROM meeting_recordings r LEFT JOIN meeting_assets a ON a.id=r.asset_id LEFT JOIN meeting_transcript_versions v ON v.recording_id=r.id AND v.version=r.active_transcript_version LEFT JOIN meeting_quality_runs q ON q.id=v.quality_run_id WHERE r.meeting_id=m.id AND r.state='ready' AND r.deleted_at IS NULL),0) AS "byteSize",
    (SELECT sum(a.duration_ms)::float8 FROM meeting_recordings r JOIN meeting_assets a ON a.id=r.asset_id WHERE r.meeting_id=m.id AND r.deleted_at IS NULL) AS "durationMs",
    (SELECT original_name FROM meeting_recordings r WHERE r.meeting_id=m.id AND r.state='ready' AND r.deleted_at IS NULL ORDER BY part_no LIMIT 1) AS "originalName",
    (SELECT count(*)::int FROM meeting_recordings r WHERE r.meeting_id=m.id AND r.active_transcript_version IS NOT NULL AND r.deleted_at IS NULL) AS "transcriptCount",
    (SELECT count(*)::int FROM meeting_recordings r JOIN meeting_transcript_versions v ON v.recording_id=r.id AND v.version=r.active_transcript_version WHERE r.meeting_id=m.id AND r.deleted_at IS NULL AND v.review_status='reviewed') AS "reviewedCount",
    (SELECT j.state FROM meeting_jobs j WHERE j.meeting_id=m.id AND j.type IN('transcribe','reuse_transcript','auto_transcribe') ORDER BY j.created_at DESC LIMIT 1) AS "transcriptionJobState",
    coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'partNo',r.part_no,'originalName',r.original_name,'audioStatus',r.audio_status,'byteSize',CASE WHEN r.audio_status='available' THEN coalesce(a.byte_size,r.byte_size) ELSE 0 END,'durationMs',a.duration_ms,'activeVersion',r.active_transcript_version,'qualityStatus',v.quality_status,'qualitySummary',q.summary,'speechJob',${speechJobSql('r')}) ORDER BY r.part_no,r.id) FROM meeting_recordings r LEFT JOIN meeting_assets a ON a.id=r.asset_id LEFT JOIN meeting_transcript_versions v ON v.recording_id=r.id AND v.version=r.active_transcript_version LEFT JOIN meeting_quality_runs q ON q.id=v.quality_run_id WHERE r.meeting_id=m.id AND r.state='ready' AND r.deleted_at IS NULL),'[]'::jsonb) AS recordings,
    CASE WHEN $2='' THEN NULL ELSE (SELECT jsonb_build_object('recordingId',r.id,'version',v.version,'segmentId',s.segment_id,'seq',s.seq,'startMs',s.start_ms,'text',substring(s.text from greatest(1,strpos(lower(s.text),lower($2))-80) for 240),'partNo',r.part_no) FROM meeting_recordings r JOIN meeting_transcript_versions v ON v.recording_id=r.id AND v.version=r.active_transcript_version JOIN meeting_transcript_segments s ON s.transcript_id=v.id WHERE r.meeting_id=m.id AND s.text ILIKE $1 ORDER BY r.part_no,s.seq LIMIT 1) END AS match
    FROM selected JOIN meeting_meetings m ON m.id=selected.id
    ) item),'[]'::jsonb) AS items FROM pagination`,[...params,requested]);
  return {items:result.items.map((r:any)=>({...r,recordings:r.recordings.map(({speechJob,...item}:any)=>({...item,transcriptionStatus:recordingSpeechState(item.activeVersion,speechJob),transcriptionBlockedReason:speechJob?.blockedReason??null,transcriptionJobId:speechJob?.id??null})),uploadedAt:iso(r.uploadedAt),deletedAt:iso(r.deletedAt)})),total:Number(result.total),totalPages:Number(result.totalPages),page:Number(result.page),pageSize:15};
}
export function publicMeeting(view:any){
  const root=archiveOrigin(),records=view.recordings.filter((r:any)=>r.stored!==false).map((r:any)=>{const id=r.id,available=r.audioStatus==='available'&&['stored','duplicate'].includes(r.uploadStatus),audio=root+'/api/v1/recordings/'+id+'/audio',version=r.activeVersion;
    return {recording_id:id,part_no:r.partNo,original_name:available?r.originalName:null,content_type:available?r.contentType:null,byte_size:available?r.byteSize:null,audio_status:available?'available':'missing',audio_url:available?audio:null,download_url:available?audio+'?download=true':null,duration_ms:r.durationMs,sha256:r.sha256,transcription_status:r.speechJob?recordingSpeechState(r.activeVersion,r.speechJob):r.transcriptionStatus,transcription_blocked_reason:r.speechJob?.blockedReason??r.transcriptionBlockedReason??null,transcription_job_id:r.speechJob?.id??r.transcriptionJobId??null,transcript_version:version,transcript_url:version?`${root}/api/v1/recordings/${id}/transcript?version=${version}`:null,quality_status:r.qualityStatus??'not_checked',quality_check:{...(r.qualitySummary??{}),semantic_checked:r.semanticChecked===true||r.semanticChecked==='true'},quality_url:version?`${root}/api/v1/recordings/${id}/quality?version=${version}`:null,transcript_versions_url:`${root}/api/v1/recordings/${id}/transcripts`,review_status:version?r.reviewStatus:null};});
  return {meeting_id:view.id,title:view.doc.title,held_on:view.doc.meetingDate,uploaded_at:view.uploadedAt,updated_at:view.updatedAt,version:view.version,topics:view.doc.topics,period:view.doc.period,notes:view.doc.notes??'',research_enabled:view.doc.researchEnabled,related_sources:view.doc.relatedSources,detail_url:root+'/#/meetings/'+view.id,api_url:root+'/api/v1/meetings/'+view.id,recordings:records};
}
export async function publicMeetingDetail(sql:postgres.TransactionSql,id:string){return publicMeeting(await readMeeting(sql,id));}
const cursorSchema=z.object({kind:z.literal('meeting-snapshot'),id:z.string().uuid(),offset:z.number().int().nonnegative()}).strict();
export async function publicMeetingPage(sql:postgres.TransactionSql,input:any,limit:number){
  const cursor=decodeCursor(input.cursor,cursorSchema);let snapshotId=cursor?.id;
  if(!snapshotId){const filters={...input,research:input.research_only==='true'?'yes':input.research??'all',trash:'false'},query=filterQuery(filters);
    const rows=await sql.unsafe(`SELECT m.id,m.title,m.meeting_date::text AS date,m.topics,m.period,m.notes,m.research_enabled,m.related_sources,m.version::float8 AS version,m.uploaded_at,m.updated_at,
      jsonb_agg(jsonb_build_object('id',r.id,'partNo',r.part_no,'originalName',r.original_name,'contentType',r.content_type,'byteSize',coalesce(a.byte_size,r.byte_size),'durationMs',a.duration_ms,'sha256',a.sha256,'audioStatus',r.audio_status,'uploadStatus',r.upload_status,'activeVersion',r.active_transcript_version,'reviewStatus',v.review_status,'qualityStatus',v.quality_status,'qualitySummary',q.summary,'semanticChecked',q.evidence->>'semantic_checked','speechJob',${speechJobSql('r')}) ORDER BY r.part_no,r.id) AS recordings
      FROM meeting_meetings m JOIN meeting_recordings r ON r.meeting_id=m.id AND r.state='ready' AND r.deleted_at IS NULL LEFT JOIN meeting_assets a ON a.id=r.asset_id LEFT JOIN meeting_transcript_versions v ON v.recording_id=r.id AND v.version=r.active_transcript_version LEFT JOIN meeting_quality_runs q ON q.id=v.quality_run_id WHERE ${scope} GROUP BY m.id ORDER BY m.uploaded_at DESC,m.id DESC`,query.params);
    const items=rows.map(row=>publicMeeting({id:row.id,version:row.version,doc:{title:row.title,meetingDate:row.date,topics:row.topics,period:row.period,notes:row.notes,researchEnabled:row.research_enabled,relatedSources:row.related_sources},uploadedAt:iso(row.uploaded_at),updatedAt:iso(row.updated_at),recordings:row.recordings}));
    snapshotId=randomUUID();await sql.unsafe(`INSERT INTO meeting_snapshots(id,kind,body,expires_at) VALUES($1,'catalog',$2,now()+interval '24 hours')`,[snapshotId,sql.json(items)]);
  }
  const [snapshot]=await sql.unsafe(`SELECT body,expires_at FROM meeting_snapshots WHERE id=$1 AND kind='catalog'`,[snapshotId]);
  if(!snapshot||new Date(snapshot.expires_at).getTime()<Date.now())throw fail(410,'CURSOR_EXPIRED','전체 목록 커서가 만료됐습니다. 처음부터 다시 수집하세요.');
  const removed=await sql.unsafe(`SELECT id FROM meeting_meetings WHERE (deleted_at IS NOT NULL OR purged_at IS NOT NULL OR merged_into IS NOT NULL) AND id=ANY($1::uuid[]) LIMIT 1`,[sql.array(snapshot.body.map((m:any)=>m.meeting_id),2950)]);if(removed.length)throw fail(410,'SNAPSHOT_INVALIDATED','목록에 삭제·통합된 회의가 있습니다. 처음부터 다시 수집하세요.');const offset=cursor?.offset??0,items=snapshot.body.slice(offset,offset+limit),next=offset+items.length<snapshot.body.length?encodeCursor({kind:'meeting-snapshot',id:snapshotId,offset:offset+items.length}):null;
  return {items,total:snapshot.body.length,next_cursor:next,next_url:next?`${archiveOrigin()}/api/v1/meetings?${new URLSearchParams({cursor:next,limit:String(limit)})}`:null};
}
const changeCursorSchema=z.discriminatedUnion('phase',[z.object({phase:z.literal('snapshot'),id:z.string().uuid(),offset:z.number().int().nonnegative()}),z.object({phase:z.literal('live'),after:z.number().int().nonnegative(),expires:z.number().int().positive()})]);
export async function changePage(sql:postgres.TransactionSql,raw:unknown,limit:number){
  let cursor=decodeCursor(raw,changeCursorSchema);
  if(!cursor){const [watermark]=await sql.unsafe(`SELECT coalesce(max(seq),0)::float8 AS seq FROM meeting_changes`),rows=await sql.unsafe(`SELECT m.id FROM meeting_meetings m WHERE m.research_enabled AND m.deleted_at IS NULL AND m.purged_at IS NULL AND m.merged_into IS NULL AND EXISTS(SELECT 1 FROM meeting_recordings r WHERE r.meeting_id=m.id AND r.state='ready') ORDER BY m.id`),id=randomUUID();await sql.unsafe(`INSERT INTO meeting_snapshots(id,kind,body,watermark,expires_at) VALUES($1,'changes',$2,$3,now()+interval '30 days')`,[id,sql.json(rows.map(r=>r.id)),watermark.seq]);cursor={phase:'snapshot',id,offset:0};}
  if(cursor.phase==='snapshot'){
    const [s]=await sql.unsafe(`SELECT * FROM meeting_snapshots WHERE id=$1 AND kind='changes' AND expires_at>now()`,[cursor.id]);if(!s)throw fail(410,'CURSOR_EXPIRED','변경 커서가 만료됐습니다. 새 전체 목록과 비교하세요.');
    const ids=s.body.slice(cursor.offset,cursor.offset+limit),more=cursor.offset+ids.length<s.body.length,events=ids.map((id:string)=>({event_id:`snapshot:${s.id}:${id}`,meeting_id:id,op:'upsert',at:iso(s.created_at)}));
    const next=more?{phase:'snapshot',id:s.id,offset:cursor.offset+ids.length}:{phase:'live',after:Number(s.watermark),expires:new Date(s.expires_at).getTime()};
    const [pending]=await sql.unsafe(`SELECT EXISTS(SELECT 1 FROM meeting_changes WHERE seq>$1) AS more`,[s.watermark]);return {events,next_cursor:encodeCursor(next),has_more:more||pending.more};
  }
  if(cursor.expires<Date.now())throw fail(410,'CURSOR_EXPIRED','변경 커서가 만료됐습니다.');
  const rows=await sql.unsafe(`SELECT event_id,meeting_id,op,at,seq::float8 AS seq FROM meeting_changes WHERE seq>$1 ORDER BY seq LIMIT $2`,[cursor.after,limit+1]),selected=rows.slice(0,limit),after=selected.at(-1)?.seq??cursor.after;
  return {events:selected.map(({seq,at,...r})=>({...r,at:iso(at)})),next_cursor:encodeCursor({phase:'live',after,expires:cursor.expires}),has_more:rows.length>limit};
}

export async function matchingMeetingIds(sql:postgres.TransactionSql,input:any){const {params}=filterQuery(input);return (await sql.unsafe(`SELECT m.id FROM meeting_meetings m WHERE ${scope} ORDER BY m.uploaded_at DESC,m.id DESC`,params)).map(m=>m.id);}
