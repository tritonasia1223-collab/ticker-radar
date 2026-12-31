import {randomUUID} from 'node:crypto';
import type postgres from 'postgres';
import {QUALITY_ALGORITHM,summarizeQuality,repairWindow,type QualityFinding} from '../../shared/meeting-quality.js';
import {enqueue} from './jobs.js';
import {changeMeeting,lockMeeting,fail} from './workflow.js';
import {fullTranscript} from '../archive/transcripts.js';
import {archiveOrigin} from '../archive/http.js';

export async function initializeQuality(sql:postgres.TransactionSql){
 await sql.unsafe(`ALTER TABLE meeting_transcript_versions ADD COLUMN IF NOT EXISTS quality_status text NOT NULL DEFAULT 'not_checked', ADD COLUMN IF NOT EXISTS quality_run_id uuid, ADD COLUMN IF NOT EXISTS provenance jsonb NOT NULL DEFAULT '{}'::jsonb;
 CREATE TABLE IF NOT EXISTS meeting_quality_runs(id uuid PRIMARY KEY,recording_id uuid NOT NULL REFERENCES meeting_recordings(id) ON DELETE CASCADE,transcript_version int NOT NULL,job_id uuid,algorithm text NOT NULL,source_sha256 text NOT NULL,state text NOT NULL DEFAULT 'queued',summary jsonb NOT NULL DEFAULT '{}',evidence jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp());
 CREATE INDEX IF NOT EXISTS meeting_quality_version ON meeting_quality_runs(recording_id,transcript_version,created_at DESC);
 CREATE TABLE IF NOT EXISTS meeting_quality_issues(id uuid PRIMARY KEY,run_id uuid NOT NULL REFERENCES meeting_quality_runs(id) ON DELETE CASCADE,recording_id uuid NOT NULL,transcript_version int NOT NULL,type text NOT NULL,start_ms bigint NOT NULL,end_ms bigint NOT NULL,status text NOT NULL DEFAULT 'unresolved',revision int NOT NULL DEFAULT 1,details jsonb NOT NULL,previous_segment_id text,next_segment_id text,resolution_reason text NOT NULL DEFAULT '',updated_at timestamptz NOT NULL DEFAULT clock_timestamp());
 CREATE INDEX IF NOT EXISTS meeting_quality_issue_run ON meeting_quality_issues(run_id,start_ms,id);
 CREATE TABLE IF NOT EXISTS meeting_vad_cache(asset_id uuid NOT NULL REFERENCES meeting_assets(id) ON DELETE CASCADE,algorithm text NOT NULL,source_sha256 text NOT NULL,result jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(asset_id,algorithm));
 CREATE TABLE IF NOT EXISTS meeting_transcript_repairs(job_id uuid PRIMARY KEY REFERENCES meeting_jobs(id) ON DELETE CASCADE,recording_id uuid NOT NULL,base_version int NOT NULL,candidate_version int,request jsonb NOT NULL,status text NOT NULL DEFAULT 'queued',evidence jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp());
 ALTER TABLE meeting_quality_runs ENABLE ROW LEVEL SECURITY;ALTER TABLE meeting_quality_issues ENABLE ROW LEVEL SECURITY;ALTER TABLE meeting_vad_cache ENABLE ROW LEVEL SECURITY;ALTER TABLE meeting_transcript_repairs ENABLE ROW LEVEL SECURITY;`);
}
export async function queueQuality(sql:postgres.TransactionSql,id:string,version:number){
 const [r]=await sql.unsafe(`SELECT r.meeting_id,r.asset_id,a.sha256 FROM meeting_recordings r JOIN meeting_assets a ON a.id=r.asset_id JOIN meeting_transcript_versions v ON v.recording_id=r.id AND v.version=$2 WHERE r.id=$1 AND r.deleted_at IS NULL`,[id,version]);if(!r)throw fail(404,'TRANSCRIPT_OR_AUDIO_MISSING','검사할 원본과 전사 버전이 필요합니다.');
 const job=await enqueue(sql,{requestId:randomUUID(),type:'quality_check',recordingId:id,meetingId:r.meeting_id,dedupKey:`quality:${id}:${version}:${QUALITY_ALGORITHM}`,inputs:{assetId:r.asset_id,sourceSha256:r.sha256,version,algorithm:QUALITY_ALGORITHM}});
 const [existing]=await sql.unsafe('SELECT id,state FROM meeting_quality_runs WHERE job_id=$1',[job.id]);let runId=existing?.id;
 if(!runId){runId=randomUUID();await sql.unsafe(`INSERT INTO meeting_quality_runs(id,recording_id,transcript_version,job_id,algorithm,source_sha256) VALUES($1,$2,$3,$4,$5,$6)`,[runId,id,version,job.id,QUALITY_ALGORITHM,r.sha256]);await sql.unsafe(`UPDATE meeting_transcript_versions SET quality_status='queued',quality_run_id=$3 WHERE recording_id=$1 AND version=$2`,[id,version,runId]);await changeMeeting(sql,r.meeting_id,'전사 품질 검사 대기');}
 return {job,runId};
}
export async function finishQuality(sql:postgres.TransactionSql,input:{recordingId:string;version:number;runId:string;findings:QualityFinding[];evidence:any}){
 const [run]=await sql.unsafe('SELECT * FROM meeting_quality_runs WHERE id=$1 FOR UPDATE',[input.runId]);if(!run||run.recording_id!==input.recordingId||Number(run.transcript_version)!==input.version)throw Error('QUALITY_RUN_MISMATCH');
 if(run.state==='completed')return run.summary;
 const summary=summarizeQuality(input.findings,true);
 for(const finding of input.findings)await sql.unsafe(`INSERT INTO meeting_quality_issues(id,run_id,recording_id,transcript_version,type,start_ms,end_ms,details,previous_segment_id,next_segment_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[randomUUID(),run.id,input.recordingId,input.version,finding.type,finding.start_ms,finding.end_ms,sql.json(finding.details),finding.previous_segment_id??null,finding.next_segment_id??null]);
 await sql.unsafe(`UPDATE meeting_quality_runs SET state='completed',summary=$2,evidence=$3,updated_at=clock_timestamp() WHERE id=$1`,[run.id,sql.json(summary),sql.json(input.evidence)]);
 await sql.unsafe(`UPDATE meeting_transcript_versions SET quality_status=$3 WHERE recording_id=$1 AND version=$2 AND quality_run_id=$4`,[input.recordingId,input.version,summary.status,run.id]);
 const [r]=await sql.unsafe('SELECT meeting_id FROM meeting_recordings WHERE id=$1',[input.recordingId]);await changeMeeting(sql,r.meeting_id,'전사 자동 품질 검사 결과');return summary;
}
export async function readQuality(sql:postgres.TransactionSql,id:string,version:number|null,cursor=0,limit=100){
 const [r]=await sql.unsafe(`SELECT v.version,v.quality_status,v.review_status,v.quality_run_id,v.provenance,q.state,q.summary,q.evidence,q.updated_at FROM meeting_transcript_versions v JOIN meeting_recordings r ON r.id=v.recording_id LEFT JOIN meeting_quality_runs q ON q.id=v.quality_run_id WHERE r.id=$1 AND v.version=coalesce($2::int,r.active_transcript_version)`,[id,version]);if(!r)throw fail(404,'TRANSCRIPT_NOT_FOUND','전사 버전을 찾을 수 없습니다.');
 const issues=r.quality_run_id?await sql.unsafe(`SELECT id AS issue_id,type,start_ms::float8 AS start_ms,end_ms::float8 AS end_ms,status,revision,details,previous_segment_id,next_segment_id,resolution_reason FROM meeting_quality_issues WHERE run_id=$1 ORDER BY start_ms,id LIMIT $2 OFFSET $3`,[r.quality_run_id,limit+1,cursor]):[];
 const repairs=await sql.unsafe(`SELECT job_id,base_version,candidate_version,status,request,evidence,created_at FROM meeting_transcript_repairs WHERE recording_id=$1 AND (base_version=$2 OR candidate_version=$2) ORDER BY created_at DESC LIMIT 50`,[id,Number(r.version)]);
 return {recording_id:id,transcript_version:Number(r.version),review_status:r.review_status,quality_status:r.quality_status,quality_check:{...(r.summary??{}),completed:r.state==='completed',algorithm:QUALITY_ALGORITHM,semantic_checked:r.evidence?.semantic_checked??false},provenance:r.provenance,quality_issues:issues.slice(0,limit),next_cursor:issues.length>limit?cursor+limit:null,repairs,updated_at:r.updated_at};
}
export async function qualityMetadata(sql:postgres.TransactionSql,id:string,version:number){
 const [row]=await sql.unsafe(`SELECT v.quality_status,q.state,q.summary,q.evidence->>'semantic_checked' AS semantic_checked FROM meeting_transcript_versions v LEFT JOIN meeting_quality_runs q ON q.id=v.quality_run_id WHERE v.recording_id=$1 AND v.version=$2`,[id,version]);
 return {quality_status:row?.quality_status??'not_checked',quality_check:{...(row?.summary??{}),completed:row?.state==='completed',semantic_checked:row?.semantic_checked==='true'},quality_url:`${archiveOrigin()}/api/v1/recordings/${id}/quality?version=${version}`};
}
export async function decideIssue(sql:postgres.TransactionSql,id:string,input:{requestId:string;issueId:string;revision:number;status:'normal'|'deferred'|'unresolved'|'resolved';reason:string}){
 const [record]=await sql.unsafe('SELECT meeting_id FROM meeting_recordings WHERE id=$1',[id]);if(!record)throw fail(404,'RECORDING_NOT_FOUND','회의를 찾을 수 없습니다.');await lockMeeting(sql,record.meeting_id);
 const request={kind:'quality-issue',recordingId:id,...input},[prior]=await sql.unsafe('SELECT request,response FROM meeting_operations WHERE id=$1',[input.requestId]);if(prior){if(JSON.stringify(prior.request)!==JSON.stringify(JSON.parse(JSON.stringify(request)))){const {equal}=await import('../../shared/cap-collaboration.js');if(!equal(prior.request,request))throw fail(409,'REQUEST_CONFLICT','다른 내용의 처리 요청입니다.');}return prior.response;}
 const [issue]=await sql.unsafe('SELECT * FROM meeting_quality_issues WHERE id=$1 AND recording_id=$2 FOR UPDATE',[input.issueId,id]);if(!issue)throw fail(404,'ISSUE_NOT_FOUND','검토 항목을 찾을 수 없습니다.');if(Number(issue.revision)!==input.revision)throw fail(409,'ISSUE_CHANGED','검토 상태가 바뀌었습니다. 다시 확인하세요.');
 await sql.unsafe('UPDATE meeting_quality_issues SET status=$2,resolution_reason=$3,revision=revision+1,updated_at=clock_timestamp() WHERE id=$1',[issue.id,input.status,input.reason]);
 const issues=await sql.unsafe('SELECT type,status FROM meeting_quality_issues WHERE run_id=$1',[issue.run_id]),summary=summarizeQuality(issues as any,true);
 await sql.unsafe('UPDATE meeting_quality_runs SET summary=$2,updated_at=clock_timestamp() WHERE id=$1',[issue.run_id,sql.json(summary)]);await sql.unsafe('UPDATE meeting_transcript_versions SET quality_status=$3 WHERE recording_id=$1 AND version=$2 AND quality_run_id=$4',[id,issue.transcript_version,summary.status,issue.run_id]);
 const response={issueId:issue.id,status:input.status,revision:input.revision+1,summary};await sql.unsafe('INSERT INTO meeting_operations(id,meeting_id,request,response) VALUES($1,$2,$3,$4)',[input.requestId,record.meeting_id,sql.json(request),sql.json(response)]);await changeMeeting(sql,record.meeting_id,'전사 품질 검토 판정');return response;
}
export async function previewRepair(sql:postgres.TransactionSql,id:string,version:number,range:{start_ms:number;end_ms:number}){
 const [r]=await sql.unsafe(`SELECT r.meeting_id,r.asset_id,r.active_transcript_version,a.duration_ms::float8 AS duration,a.sha256,m.deleted_at,m.purge_requested FROM meeting_recordings r JOIN meeting_assets a ON a.id=r.asset_id JOIN meeting_meetings m ON m.id=r.meeting_id WHERE r.id=$1 AND r.deleted_at IS NULL`,[id]);if(!r||r.deleted_at||r.purge_requested)throw fail(404,'AUDIO_NOT_FOUND','복원할 녹음 원본이 필요합니다.');
 if(range.start_ms<0||range.end_ms<=range.start_ms||range.end_ms>r.duration)throw fail(400,'INVALID_REPAIR_RANGE','원본 안의 시작·종료 시간을 입력하세요.');
 const full=await fullTranscript(sql,id,version);let window;try{window=repairWindow(full.segments,{start_ms:range.start_ms,end_ms:range.end_ms},r.duration);}catch{throw fail(400,'REPAIR_WINDOW_TOO_WIDE','주변 발언을 안전하게 보존하려면 구간을 더 작게 선택하세요.');}
 const duration=window.end_ms-window.start_ms,estimated=duration/60000*.0032,maxAttempts=3;
 return {recordingId:id,baseVersion:version,assetId:r.asset_id,sourceSha256:r.sha256,window,provider:'gemini',model:'gemini-transcribe-1',maxAttempts,estimatedApiUsd:estimated,estimatedMaximumApiUsd:maxAttempts*((duration/1000*25+2000)*1.25+8192*7.5)/1e6,costBasis:'Input $1.25/1M and output $7.50/1M; typical duration estimate $0.0032/min; ceiling uses 8192 output tokens/call and at most 3 paid submissions',currentActiveVersion:Number(r.active_transcript_version),audioUrl:`/api/v1/recordings/${id}/audio`,existingVersionPreserved:true};
}
export async function queueRepair(sql:postgres.TransactionSql,id:string,input:{requestId:string;baseVersion:number;start_ms:number;end_ms:number;issueIds?:string[];estimatedMaximumApiUsd:number}){
 const preview=await previewRepair(sql,id,input.baseVersion,input);if(input.estimatedMaximumApiUsd+1e-6<preview.estimatedMaximumApiUsd)throw fail(409,'REPAIR_ESTIMATE_CHANGED','구간·비용을 다시 확인하세요.');
 const [r]=await sql.unsafe('SELECT meeting_id FROM meeting_recordings WHERE id=$1',[id]);await lockMeeting(sql,r.meeting_id);
 const {speechPolicy}=await import('./automatic.js');const policy=await speechPolicy(sql);
 const inputs={provider:'gemini',assetId:preview.assetId,sourceSha256:preview.sourceSha256,boostWords:policy.boostWords,repair:{baseVersion:input.baseVersion,window:preview.window,maxAttempts:preview.maxAttempts,issueIds:input.issueIds??[],estimatedMaximumApiUsd:preview.estimatedMaximumApiUsd},chunkDurationMs:590000,overlapMs:0,qualityProtocol:2};
 const job=await enqueue(sql,{requestId:input.requestId,type:'transcribe',meetingId:r.meeting_id,recordingId:id,dedupKey:'repair:'+input.requestId,inputs});
 await sql.unsafe(`INSERT INTO meeting_transcript_repairs(job_id,recording_id,base_version,request) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,[job.id,id,input.baseVersion,sql.json(preview)]);await changeMeeting(sql,r.meeting_id,'부분 재전사 요청 · 기존 버전 유지');return {job,preview};
}
export async function acceptRepair(sql:postgres.TransactionSql,id:string,input:{requestId:string;jobId:string;currentVersion:number}){
 const [r]=await sql.unsafe('SELECT meeting_id,active_transcript_version FROM meeting_recordings WHERE id=$1',[id]);if(!r)throw fail(404,'RECORDING_NOT_FOUND','회의를 찾을 수 없습니다.');await lockMeeting(sql,r.meeting_id);
 const {equal}=await import('../../shared/cap-collaboration.js'),request={kind:'accept-transcript-repair',recordingId:id,...input};const [prior]=await sql.unsafe('SELECT request,response FROM meeting_operations WHERE id=$1',[input.requestId]);if(prior){if(!equal(prior.request,request))throw fail(409,'REQUEST_CONFLICT','같은 요청의 내용을 변경할 수 없습니다.');return prior.response;}
 const [currentRow]=await sql.unsafe('SELECT active_transcript_version FROM meeting_recordings WHERE id=$1 FOR UPDATE',[id]);if(Number(currentRow.active_transcript_version)!==input.currentVersion)throw fail(409,'TRANSCRIPT_CHANGED','사용 중인 전사문이 바뀌었습니다. 작성본을 보존하고 다시 비교하세요.');
 const [repair]=await sql.unsafe('SELECT * FROM meeting_transcript_repairs WHERE job_id=$1 AND recording_id=$2 FOR UPDATE',[input.jobId,id]);if(!repair?.candidate_version)throw fail(409,'REPAIR_NOT_READY','비교할 재전사 결과가 아직 없습니다.');
 const base=await fullTranscript(sql,id,Number(repair.base_version)),current=await fullTranscript(sql,id,input.currentVersion),candidate=await fullTranscript(sql,id,Number(repair.candidate_version)),window=repair.request.window;
 const within=(s:any)=>s.start_ms!==null&&s.end_ms!==null&&s.start_ms<window.end_ms&&s.end_ms>window.start_ms;
 const clean=(s:any)=>({segment_id:s.segment_id,speaker:s.speaker,start_ms:s.start_ms,end_ms:s.end_ms,text:s.text});
 if(!equal(base.segments.filter(within).map(clean),current.segments.filter(within).map(clean)))throw fail(409,'REPAIR_REGION_CHANGED','이 구간이 이미 수정되었습니다. 원문과 제안을 다시 비교하세요.');
 const {mergeRepair}=await import('../../shared/meeting-quality.js'),segments=mergeRepair(current.segments,candidate.segments.filter(within),window);
 const [latest]=await sql.unsafe('SELECT max(version)::int AS version FROM meeting_transcript_versions WHERE recording_id=$1',[id]);const {storeTranscript}=await import('../archive/transcripts.js');
 const saved=await storeTranscript(sql,id,{id:input.requestId,baseVersion:latest.version,segments,body:segments.map(s=>s.text).join('\n\n'),source:'corrected',reason:'부분 재전사 제안 사용자 승인 · 전체 검수 전',activate:true});
 await sql.unsafe(`UPDATE meeting_transcript_versions SET provenance=$3 WHERE recording_id=$1 AND version=$2`,[id,saved.version,sql.json({repairJobId:input.jobId,parentVersion:input.currentVersion,window,acceptedBy:'user',reviewScope:'selected_repair_only'})]);await queueQuality(sql,id,saved.version);
 await sql.unsafe(`UPDATE meeting_transcript_repairs SET status='accepted',evidence=evidence||$2::jsonb,updated_at=clock_timestamp() WHERE job_id=$1`,[input.jobId,sql.json({acceptedVersion:saved.version,acceptedAt:new Date().toISOString()})]);
 const response={...saved};await sql.unsafe('INSERT INTO meeting_operations(id,meeting_id,request,response) VALUES($1,$2,$3,$4)',[input.requestId,r.meeting_id,sql.json(request),sql.json(response)]);return response;
}
