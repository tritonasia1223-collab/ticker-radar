import {speechJobSql,recordingSpeechState} from './automatic.js';
import {randomUUID} from 'node:crypto';
import type postgres from 'postgres';
import {meetingDocumentSchema,workflowFiltersSchema,type MeetingDocument,type MeetingView,type RecordingItem} from '../../shared/meeting-workflow.js';
import {merge,equal,type EditRequest,type EditResult,type Resource} from '../../shared/cap-collaboration.js';
import {MeetingError} from './storage.js';
export const fail=(status:number,code:string,message:string)=>Object.assign(new MeetingError(status,message),{publicCode:code});
export async function lockMeeting(sql:postgres.TransactionSql,id:string){await sql.unsafe(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,['meeting:'+id]);}
export async function changeMeeting(sql:postgres.TransactionSql,id:string,reason:string,editor='system'){
  await sql.unsafe(`SELECT pg_advisory_xact_lock(hashtextextended('meeting-change-log',0))`);
  const [row]=await sql.unsafe(`INSERT INTO meeting_changes(event_id,meeting_id,op) SELECT $1,id,CASE WHEN research_enabled AND deleted_at IS NULL AND purged_at IS NULL AND merged_into IS NULL THEN 'upsert' ELSE 'remove' END FROM meeting_meetings WHERE id=$2 RETURNING seq::float8 AS seq`,[randomUUID(),id]);
  if(!row)return;
  await sql.unsafe(`UPDATE meeting_meetings SET version=$2,updated_at=clock_timestamp() WHERE id=$1`,[id,row.seq]);
  const view=await readMeeting(sql,id,true,false);
  await sql.unsafe(`INSERT INTO meeting_history(meeting_id,version,doc,reason,editor) VALUES($1,$2,$3,$4,$5)`,[id,row.seq,sql.json(view.doc as any),reason,editor]);
}
export async function resolveMeeting(sql:postgres.TransactionSql,id:string,follow=true){
  let [row]=await sql.unsafe(`SELECT *,meeting_date::text AS meeting_date FROM meeting_meetings WHERE id=$1`,[id]);
  if(!row){const [r]=await sql.unsafe(`SELECT meeting_id FROM meeting_recordings WHERE id=$1`,[id]);if(r)[row]=await sql.unsafe(`SELECT *,meeting_date::text AS meeting_date FROM meeting_meetings WHERE id=$1`,[r.meeting_id]);}
  for(let depth=0;row?.merged_into&&follow;depth++){if(depth>=20)throw fail(409,'MEETING_CYCLE','회의 연결을 확인하세요.');[row]=await sql.unsafe(`SELECT *,meeting_date::text AS meeting_date FROM meeting_meetings WHERE id=$1`,[row.merged_into]);}
  if(!row)throw fail(404,'MEETING_NOT_FOUND','회의 기록을 찾을 수 없습니다.');
  return row;
}
const iso=(date:any)=>date?new Date(date).toISOString():null;
export async function readMeeting(sql:postgres.TransactionSql,id:string,includeTrash=false,follow=true):Promise<MeetingView>{
  const m=await resolveMeeting(sql,id,follow);
  if(m.purged_at||m.deleted_at&&!includeTrash)throw fail(410,'MEETING_REMOVED','휴지통으로 이동했거나 삭제된 회의입니다.');
  const rows=await sql.unsafe(`SELECT r.*,a.sha256,a.duration_ms::float8 AS duration_ms,a.byte_size::float8 AS asset_size,v.review_status,v.quality_status,q.summary AS quality_summary,q.evidence->>'semantic_checked' AS semantic_checked,${speechJobSql('r')} AS speech_job FROM meeting_recordings r LEFT JOIN meeting_assets a ON a.id=r.asset_id LEFT JOIN meeting_transcript_versions v ON v.recording_id=r.id AND v.version=r.active_transcript_version LEFT JOIN meeting_quality_runs q ON q.id=v.quality_run_id WHERE r.meeting_id=$1 AND r.deleted_at IS NULL ORDER BY r.part_no,r.id`,[m.id]);
  const recordings:RecordingItem[]=rows.map(r=>({id:r.id,meetingId:m.id,title:m.title,meetingDate:m.meeting_date?String(m.meeting_date):null,originalName:r.original_name,byteSize:Number(r.asset_size??r.byte_size),uploadedAt:iso(r.uploaded_at)??iso(r.created_at)!,contentType:r.content_type,partNo:Number(r.part_no),stored:r.state==='ready',restoreOriginalName:r.restore_original_name??null,expectedSha256:r.expected_sha256??null,audioStatus:r.audio_status,uploadStatus:r.upload_status,assetId:r.asset_id,durationMs:r.duration_ms==null?null:Number(r.duration_ms),sha256:r.sha256??null,activeVersion:r.active_transcript_version==null?null:Number(r.active_transcript_version),reviewStatus:r.review_status??null,qualityStatus:r.quality_status??'not_checked',qualitySummary:r.quality_summary??null,semanticChecked:r.semantic_checked==='true',transcriptionStatus:recordingSpeechState(r.active_transcript_version,r.speech_job),transcriptionBlockedReason:r.speech_job?.blockedReason??null,transcriptionJobId:r.speech_job?.id??null}));
  const doc=meetingDocumentSchema.parse({title:m.title,meetingDate:m.meeting_date?String(m.meeting_date):null,topics:m.topics,period:m.period,notes:m.notes,researchEnabled:m.research_enabled,relatedSources:m.related_sources,recordingOrder:recordings.map(r=>r.id),deletedAt:iso(m.deleted_at)});
  return {id:m.id,version:Number(m.version),doc,recordings,uploadedAt:iso(m.uploaded_at)!,updatedAt:iso(m.updated_at)!,...(m.id!==id?{mergedFrom:id}:{})};
}
export async function readResource(sql:postgres.TransactionSql,id:string):Promise<Resource>{const m=await readMeeting(sql,id,true);return {key:'meeting:'+m.id,version:m.version,doc:m.doc as any};}
export async function editMeeting(sql:postgres.TransactionSql,id:string,input:EditRequest):Promise<EditResult>{
  if(input.resource!=='meeting:'+id||input.changes.some(c=>c.path.length>1||c.path[0]&&!Object.hasOwn(meetingDocumentSchema.shape,c.path[0])))throw fail(400,'INVALID_FIELD','수정할 필드를 확인하세요.');
  await lockMeeting(sql,id);
  const [fence]=await sql.unsafe(`SELECT purge_requested FROM meeting_meetings WHERE id=$1`,[id]);if(fence?.purge_requested)throw fail(409,'PURGE_IN_PROGRESS','영구 삭제 작업 중에는 수정·복원할 수 없습니다.');
  const [op]=await sql.unsafe(`SELECT request,response FROM meeting_operations WHERE id=$1`,[input.id]);
  if(op){if(!equal(op.request,input))throw fail(409,'REQUEST_CONFLICT','같은 요청 ID로 다른 내용을 보낼 수 없습니다.');return op.response;}
  const current=await readResource(sql,id),result=merge(current.doc,input.changes);
  if(result.conflicts.length){const error=fail(409,'EDIT_CONFLICT','다른 기기의 수정과 겹칩니다. 작성본은 보존했습니다.');throw Object.assign(error,{current,conflicts:result.conflicts});}
  const doc=meetingDocumentSchema.parse(result.doc);
  const ids=(current.doc!.recordingOrder as string[]),nextIds=doc.recordingOrder;
  if(ids.length!==nextIds.length||ids.some(id=>!nextIds.includes(id))||new Set(nextIds).size!==ids.length)throw fail(409,'RECORDING_ORDER_CHANGED','파일 구성이 바뀌었습니다. 최신 목록을 확인하세요.');
  await sql.unsafe(`UPDATE meeting_meetings SET title=$2,meeting_date=$3,topics=$4,period=$5,research_enabled=$6,related_sources=$7,recording_order=$8,deleted_at=$9,notes=$10 WHERE id=$1 AND purged_at IS NULL`,[id,doc.title,doc.meetingDate,sql.json(doc.topics),doc.period,doc.researchEnabled,sql.json(doc.relatedSources),sql.json(doc.recordingOrder),doc.deletedAt,doc.notes]);
  for(let i=0;i<nextIds.length;i++)await sql.unsafe(`UPDATE meeting_recordings SET part_no=$3 WHERE id=$1 AND meeting_id=$2`,[nextIds[i],id,i+1]);
  await changeMeeting(sql,id,doc.deletedAt?'휴지통 이동':'회의 정보 수정',input.editor);
  if(doc.deletedAt)await sql.unsafe(`UPDATE meeting_jobs SET state='revoked' WHERE type='download' AND inputs->'meetings' ? $1::text AND state IN ('succeeded','waiting','queued')`,[id]);
  const saved={...await readResource(sql,id),operation:input.id};
  await sql.unsafe(`INSERT INTO meeting_operations(id,meeting_id,request,response) VALUES($1,$2,$3,$4)`,[input.id,id,sql.json(input as any),sql.json(saved as any)]);
  return saved;
}
export async function createTextRecording(sql:postgres.TransactionSql,input:{id:string;title:string;meetingDate:string|null;meetingId?:string}){
  const meetingId=input.meetingId??input.id;await lockMeeting(sql,meetingId);
  const [exists]=await sql.unsafe(`SELECT id,meeting_id FROM meeting_recordings WHERE id=$1`,[input.id]);
  if(exists){if(exists.meeting_id!==meetingId)throw fail(409,'REQUEST_CONFLICT','이미 다른 회의에 등록된 자료 ID입니다.');return meetingId;}
  await sql.unsafe(`INSERT INTO meeting_meetings(id,title,meeting_date,recording_order) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO NOTHING`,[meetingId,input.title,input.meetingDate,sql.json([input.id])]);
  const m=await resolveMeeting(sql,meetingId,false);if(m.deleted_at||m.purged_at||m.merged_into)throw fail(409,'MEETING_REMOVED','활성 회의에만 자료를 추가할 수 있습니다.');
  const [count]=await sql.unsafe(`SELECT coalesce(max(part_no),0)+1 AS n FROM meeting_recordings WHERE meeting_id=$1`,[meetingId]);
  await sql.unsafe(`INSERT INTO meeting_recordings(id,title,meeting_date,original_name,byte_size,content_type,object_path,storage_mode,state,uploaded_at,meeting_id,part_no,audio_status,upload_status) VALUES($1,$2,$3,'전사문 자료',1,'text/plain',$4,'local','ready',clock_timestamp(),$5,$6,'missing','stored')`,[input.id,input.title,input.meetingDate,'transcript-only/'+input.id,meetingId,count.n]);
  await sql.unsafe(`UPDATE meeting_meetings SET uploaded_at=clock_timestamp() WHERE id=$1`,[meetingId]);
  await changeMeeting(sql,meetingId,'원본 없는 전사문 자료 등록');return meetingId;
}
export async function groupMeetings(sql:postgres.TransactionSql,input:{id:string;targetId:string;sources:{id:string;version:number}[]}){
  const ids=[...new Set([input.targetId,...input.sources.map(s=>s.id)])].sort();for(const id of ids)await lockMeeting(sql,id);
  const [prior]=await sql.unsafe(`SELECT request,response FROM meeting_operations WHERE id=$1`,[input.id]);if(prior){if(!equal(prior.request,input))throw fail(409,'REQUEST_CONFLICT','요청 ID를 다시 확인하세요.');return prior.response;}
  const busy=await sql.unsafe(`SELECT id FROM meeting_jobs WHERE meeting_id=ANY($1::uuid[]) AND state='running' AND lease_until>now() LIMIT 1`,[sql.array(ids,2950)]);if(busy.length)throw fail(409,'MEETING_BUSY','처리 중인 작업이 끝난 뒤 회의를 묶어주세요.');
  for(const source of input.sources){const current=await readMeeting(sql,source.id,true,false);if(current.doc.deletedAt||current.version!==source.version||(await resolveMeeting(sql,source.id,false)).merged_into)throw fail(409,'EDIT_CONFLICT','회의가 변경됐습니다. 목록을 다시 읽어주세요.');}
  const target=await readMeeting(sql,input.targetId);let part=target.recordings.length;
  for(const source of input.sources.filter(s=>s.id!==input.targetId)){const data=await readMeeting(sql,source.id);for(const r of data.recordings)await sql.unsafe(`UPDATE meeting_recordings SET meeting_id=$2,part_no=$3 WHERE id=$1`,[r.id,target.id,++part]);await sql.unsafe(`UPDATE meeting_jobs SET meeting_id=$2 WHERE meeting_id=$1`,[source.id,target.id]);await sql.unsafe(`UPDATE meeting_analysis SET meeting_id=$2 WHERE meeting_id=$1`,[source.id,target.id]);await sql.unsafe(`UPDATE meeting_meetings SET merged_into=$2 WHERE id=$1`,[source.id,target.id]);await changeMeeting(sql,source.id,'회의 묶기');}
  await sql.unsafe(`UPDATE meeting_meetings SET uploaded_at=greatest(uploaded_at,(SELECT max(uploaded_at) FROM meeting_recordings WHERE meeting_id=$1)) WHERE id=$1`,[target.id]);
  await changeMeeting(sql,target.id,'회의 자료 묶기');const result=await readMeeting(sql,target.id);
  await sql.unsafe(`INSERT INTO meeting_operations(id,meeting_id,request,response) VALUES($1,$2,$3,$4)`,[input.id,target.id,sql.json(input as any),sql.json(result as any)]);return result;
}
export async function splitRecording(sql:postgres.TransactionSql,input:{id:string;meetingId:string;recordingId:string;version:number;title:string}){
  await lockMeeting(sql,input.meetingId);const [prior]=await sql.unsafe(`SELECT request,response FROM meeting_operations WHERE id=$1`,[input.id]);if(prior){if(!equal(prior.request,input))throw fail(409,'REQUEST_CONFLICT','요청 ID를 다시 확인하세요.');return prior.response;}const current=await readMeeting(sql,input.meetingId);if(current.version!==input.version)throw fail(409,'EDIT_CONFLICT','파일 구성이 변경됐습니다.');
  const busy=await sql.unsafe(`SELECT id FROM meeting_jobs WHERE meeting_id=$1 AND state='running' AND lease_until>now() LIMIT 1`,[current.id]);if(busy.length)throw fail(409,'MEETING_BUSY','처리 중인 작업이 끝난 뒤 분리해 주세요.');
  const r=current.recordings.find(r=>r.id===input.recordingId);if(!r)throw fail(404,'RECORDING_NOT_FOUND','분리할 녹음을 찾을 수 없습니다.');
  await sql.unsafe(`INSERT INTO meeting_meetings(id,title,meeting_date,uploaded_at,recording_order) VALUES($1,$2,$3,$4,$5)`,[input.id,input.title,current.doc.meetingDate,r.uploadedAt,sql.json([r.id])]);
  await sql.unsafe(`UPDATE meeting_recordings SET meeting_id=$2,part_no=1 WHERE id=$1`,[r.id,input.id]);await sql.unsafe(`UPDATE meeting_jobs SET meeting_id=$2 WHERE recording_id=$1`,[r.id,input.id]);
  if(current.recordings.length===1)await sql.unsafe(`UPDATE meeting_meetings SET merged_into=$2 WHERE id=$1`,[current.id,input.id]);
  await changeMeeting(sql,current.id,'녹음 분리');await changeMeeting(sql,input.id,'분리한 회의 생성');const result=await readMeeting(sql,input.id);await sql.unsafe(`INSERT INTO meeting_operations(id,meeting_id,request,response) VALUES($1,$2,$3,$4)`,[input.id,input.id,sql.json(input as any),sql.json(result as any)]);return result;
}
export function listFilter(input:any){return workflowFiltersSchema.parse(input);}
