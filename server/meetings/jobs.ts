import {randomUUID} from 'node:crypto';
import type postgres from 'postgres';
import {equal} from '../../shared/cap-collaboration.js';
import {fail} from './workflow.js';
export async function enqueue(sql:postgres.TransactionSql,input:{requestId:string;type:string;meetingId?:string;recordingId?:string;dedupKey:string;inputs:Record<string,any>}){
  await sql.unsafe(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,['meeting-job:'+input.dedupKey]);
  const [prior]=await sql.unsafe(`SELECT * FROM meeting_jobs WHERE request_id=$1 OR dedup_key=$2`,[input.requestId,input.dedupKey]);
  if(prior){if(prior.type!==input.type||!equal(prior.inputs,input.inputs))throw fail(409,'REQUEST_CONFLICT','이미 다른 내용으로 등록한 작업입니다.');return jobView(prior);}
  const [job]=await sql.unsafe(`INSERT INTO meeting_jobs(id,request_id,type,meeting_id,recording_id,dedup_key,inputs) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING *`,[randomUUID(),input.requestId,input.type,input.meetingId??null,input.recordingId??null,input.dedupKey,sql.json(input.inputs)]);if(!job)throw Object.assign(new Error('Retry concurrent job registration'),{code:'40001'});return jobView(job);
}
export function jobView(row:any){const o=row.outputs??{},outputs=Object.fromEntries(Object.entries(o).filter(([key])=>['duplicate','duplicateOf','sha256','durationMs','version','active','analysisId','candidates','complete','purged','deletedObjects','derivedDownloads','state','reviewStatus','parts','meetingIds','originalsToReconnect','expiresAt','blockedReason','childJobId','childState','alreadyTranscribed','providerRequests','reservedApiUsd','qualityRunId','semanticRunId','summary'].includes(key)));if(o.files)outputs.files=o.files.map((f:any)=>({name:f.name,byteSize:f.byteSize,url:f.url,expiresAt:f.expiresAt}));return {id:row.id,type:row.type,state:row.state,meetingId:row.meeting_id,recordingId:row.recording_id,progress:Number(row.progress),attempts:Number(row.attempts),error:row.error_code,outputs,createdAt:new Date(row.created_at).toISOString(),updatedAt:new Date(row.updated_at).toISOString()};}
export async function claimJob(sql:postgres.TransactionSql,owner:string){
  const rawScope=process.env.MEETING_WORKER_JOB_IDS;
  const ids=rawScope===undefined?null:rawScope.split(',').map(id=>id.trim());
  if(ids&&(!ids.length||ids.length>200||ids.some(id=>!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))))throw new Error('INVALID_MEETING_WORKER_JOB_SCOPE');
  const key=process.env.GEMINI_TOKEN||process.env.GEMINI_API_KEY;
  const geminiReady=!!key&&!/SENSITIVE|REDACTED|PLACEHOLDER/i.test(key);
  const openaiKey=process.env.OPENAI_API_KEY;
  const openaiReady=!!openaiKey&&!/SENSITIVE|REDACTED|PLACEHOLDER/i.test(openaiKey);
  const [job]=await sql.unsafe(`WITH next AS(SELECT id FROM meeting_jobs WHERE (state IN ('queued','waiting') AND next_run<=now() OR state='running' AND lease_until<now()) AND attempts<max_attempts AND (type<>'transcribe' OR inputs->>'provider' IS DISTINCT FROM 'gemini' OR $2::boolean) AND (type<>'transcribe' OR inputs->>'provider' IS DISTINCT FROM 'openai' OR $4::boolean) AND ($3::uuid[] IS NULL OR id=ANY($3::uuid[])) AND (type='purge' OR meeting_id IS NULL OR NOT EXISTS(SELECT 1 FROM meeting_meetings m WHERE m.id=meeting_id AND (m.deleted_at IS NOT NULL OR m.purge_requested OR m.purged_at IS NOT NULL))) ORDER BY CASE WHEN type='auto_transcribe' THEN 1 ELSE 0 END,created_at FOR UPDATE SKIP LOCKED LIMIT 1) UPDATE meeting_jobs SET state='running',owner=$1,lease_until=now()+interval '90 seconds',attempts=attempts+1,updated_at=clock_timestamp() WHERE id IN(SELECT id FROM next) RETURNING *`,[owner,geminiReady,ids?sql.array(ids,2950):null,openaiReady]);return job??null;
}
