import {randomUUID} from 'node:crypto';
import type postgres from 'postgres';
import {z} from 'zod';
import {equal} from '../../shared/cap-collaboration.js';
import {enqueue,jobView} from './jobs.js';
import {changeMeeting,fail,lockMeeting} from './workflow.js';

export const DEFAULT_SPEECH_WORDS=['유로달러','브레턴우즈','스테이블코인','금리','MBS','ABS','CDS','FOMC','QE','QT','LIBOR','SOFR','GDP','CPI','PCE','연방준비제도'];
export const speechPolicySchema=z.object({enabled:z.boolean(),provider:z.enum(['clova','gemini']),boostWords:z.array(z.string().trim().min(2).max(100)).max(100)}).strict();
export type SpeechPolicy=z.infer<typeof speechPolicySchema>;
export const speechProviderConfigured=(provider:string='clova')=>provider==='gemini'?!!(process.env.GEMINI_TOKEN||process.env.GEMINI_API_KEY)&&!/SENSITIVE|REDACTED|PLACEHOLDER/i.test(process.env.GEMINI_TOKEN||process.env.GEMINI_API_KEY||''):!!(process.env.CLOVA_SPEECH_SECRET&&process.env.CLOVA_SPEECH_INVOKE_URL);
export type SpeechReadiness=boolean|{clova:boolean;gemini:boolean};
export const speechReadiness=()=>({clova:speechProviderConfigured('clova'),gemini:speechProviderConfigured('gemini')});
const ready=(configured:SpeechReadiness,provider:string)=>typeof configured==='boolean'?configured:configured[provider as 'clova'|'gemini']===true;
export async function speechPolicy(sql:postgres.TransactionSql){const [row]=await sql.unsafe(`SELECT version,doc FROM meeting_automation_settings WHERE id=1`);return {version:Number(row.version),...speechPolicySchema.parse(row.doc),language:'enko' as const};}
export async function saveSpeechPolicy(sql:postgres.TransactionSql,input:SpeechPolicy&{version:number}){await sql.unsafe(`SELECT pg_advisory_xact_lock(hashtextextended('meeting-automation-settings',0))`);const prior=await speechPolicy(sql);if(prior.version!==input.version)throw fail(409,'SETTINGS_CHANGED','자동 전사 설정이 바뀌었습니다. 다시 확인하세요.');const doc=speechPolicySchema.parse({enabled:input.enabled,provider:input.provider,boostWords:input.boostWords});const [row]=await sql.unsafe(`UPDATE meeting_automation_settings SET doc=$1,version=version+1,updated_at=clock_timestamp() WHERE id=1 RETURNING version`,[sql.json(doc)]);return {version:Number(row.version),...doc,language:'enko' as const};}

export async function requestAutomaticSpeech(sql:postgres.TransactionSql,recordingId:string,options:{automatic?:boolean;force?:boolean;scope?:string;configured?:boolean}={}){
 const policy=await speechPolicy(sql),automatic=options.automatic!==false;
 const [recording]=await sql.unsafe(`SELECT r.id,r.meeting_id,r.state,r.asset_id,r.audio_status,r.active_transcript_version,m.deleted_at,m.purged_at,m.purge_requested FROM meeting_recordings r JOIN meeting_meetings m ON m.id=r.meeting_id WHERE r.id=$1 AND r.deleted_at IS NULL`,[recordingId]);
 if(!recording||recording.deleted_at||recording.purged_at||recording.purge_requested)return {recordingId,status:'unavailable',job:null};
 if(automatic&&!policy.enabled)return {recordingId,status:'automatic_disabled',job:null};
 if(recording.active_transcript_version&&!options.force)return {recordingId,status:'already_transcribed',job:null};
 if(recording.audio_status==='missing'&&recording.state==='ready')return {recordingId,status:'original_missing',job:null};
 let key='auto-transcribe:'+recordingId+':'+policy.provider+(options.force?':'+options.scope:'');
 const inputs={provider:policy.provider,boostWords:policy.boostWords,language:'enko',automatic,force:!!options.force};
 await lockMeeting(sql,recording.meeting_id);
 let [prior]=await sql.unsafe(`SELECT * FROM meeting_jobs WHERE dedup_key=$1`,[key]);
 if(prior)return {recordingId,status:prior.state,job:jobView(prior)};
 const job=await enqueue(sql,{requestId:randomUUID(),type:'auto_transcribe',recordingId,meetingId:recording.meeting_id,dedupKey:key,inputs});
 const configured=options.configured??speechProviderConfigured(policy.provider),state=recording.state!=='ready'||!recording.asset_id?'waiting_validation':!configured?'awaiting_configuration':'queued',reason=state==='waiting_validation'?'original_not_verified':state==='awaiting_configuration'?'provider_not_configured':null;
 const [saved]=await sql.unsafe(`UPDATE meeting_jobs SET state=$2,outputs=$3 WHERE id=$1 RETURNING *`,[job.id,state,sql.json({blockedReason:reason})]);
 await changeMeeting(sql,recording.meeting_id,'자동 전사 요청 등록');
 return {recordingId,status:state,job:jobView(saved)};
}

export async function batchSpeech(sql:postgres.TransactionSql,input:{id:string;recordingIds?:string[];force:boolean},configured:boolean){
 await sql.unsafe(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,['meeting-speech-batch:'+input.id]);
 const request={kind:'batch-transcription',id:input.id,force:input.force,...(input.recordingIds?{recordingIds:input.recordingIds}:{})},[prior]=await sql.unsafe(`SELECT request,response FROM meeting_operations WHERE id=$1`,[input.id]);
 if(prior){if(!equal(prior.request,request))throw fail(409,'REQUEST_CONFLICT','동일한 일괄 요청 ID의 내용을 바꿀 수 없습니다.');return prior.response;}
 const rows=await sql.unsafe(`SELECT r.id,r.meeting_id FROM meeting_recordings r JOIN meeting_meetings m ON m.id=r.meeting_id WHERE ($1::uuid[] IS NULL OR r.id=ANY($1::uuid[])) AND r.deleted_at IS NULL AND m.deleted_at IS NULL AND m.purged_at IS NULL AND NOT m.purge_requested ORDER BY r.meeting_id,r.id LIMIT 201`,[input.recordingIds?sql.array(input.recordingIds,2950):null]);
 if(rows.length>200)throw fail(413,'BATCH_TOO_LARGE','한 번에 200개 이하의 녹음을 선택해 전사하세요.');
 const items=[];for(const row of rows)items.push(await requestAutomaticSpeech(sql,row.id,{automatic:false,force:input.force,scope:input.id,configured}));
 const found=new Set(rows.map(r=>r.id));for(const id of input.recordingIds??[])if(!found.has(id))items.push({recordingId:id,status:'unavailable',job:null});
 const response={requestId:input.id,total:items.length,items};await sql.unsafe(`INSERT INTO meeting_operations(id,meeting_id,request,response) VALUES($1,$2,$3,$4)`,[input.id,rows[0]?.meeting_id??input.id,sql.json(request),sql.json(response as any)]);return response;
}

// Called by the worker, not the browser. Missing credentials never consume a
// provider call and blocked requests remain durable without busy polling.
export async function sweepAutomaticSpeech(sql:postgres.TransactionSql,readiness:SpeechReadiness){
 const configured=ready(readiness,(await speechPolicy(sql)).provider);
 const policy=await speechPolicy(sql);
 if(policy.enabled){const rows=await sql.unsafe(`SELECT r.id FROM meeting_recordings r JOIN meeting_meetings m ON m.id=r.meeting_id WHERE r.state='ready' AND r.audio_status='available' AND r.asset_id IS NOT NULL AND r.active_transcript_version IS NULL AND r.deleted_at IS NULL AND m.deleted_at IS NULL AND m.purged_at IS NULL AND NOT m.purge_requested AND NOT EXISTS(SELECT 1 FROM meeting_jobs j WHERE j.recording_id=r.id AND j.type='auto_transcribe') ORDER BY r.meeting_id,r.id LIMIT 200`);for(const r of rows)await requestAutomaticSpeech(sql,r.id,{configured});}
 const [woken]=await sql.unsafe(`WITH candidates AS(SELECT j.id FROM meeting_jobs j JOIN meeting_recordings r ON r.id=j.recording_id JOIN meeting_meetings m ON m.id=r.meeting_id WHERE j.type='auto_transcribe' AND j.state IN('awaiting_configuration','waiting_validation','paused') AND r.state='ready' AND r.asset_id IS NOT NULL AND r.audio_status='available' AND r.deleted_at IS NULL AND m.deleted_at IS NULL AND m.purged_at IS NULL AND NOT m.purge_requested AND ((j.inputs->>'provider'='gemini' AND $2::boolean) OR (j.inputs->>'provider'='clova' AND $1::boolean))) UPDATE meeting_jobs SET state='queued',error_code=NULL,attempts=0,next_run=now(),outputs=outputs-'blockedReason',updated_at=clock_timestamp() WHERE id IN(SELECT id FROM candidates) RETURNING id`,[ready(readiness,'clova'),ready(readiness,'gemini')]);
 return {providerConfigured:configured,enabled:policy.enabled,woke:!!woken};
}

export async function processAutomaticSpeech(sql:postgres.TransactionSql,job:any,readiness:SpeechReadiness){
 const configured=ready(readiness,job.inputs.provider);
 const policy=await speechPolicy(sql),[r]=await sql.unsafe(`SELECT r.*,m.deleted_at,m.purged_at,m.purge_requested FROM meeting_recordings r JOIN meeting_meetings m ON m.id=r.meeting_id WHERE r.id=$1`,[job.recording_id]);
 if(!r||r.deleted_at||r.purged_at||r.purge_requested)throw new Error('RECORDING_REMOVED');await lockMeeting(sql,r.meeting_id);await sql.unsafe(`SELECT id FROM meeting_recordings WHERE id=$1 FOR UPDATE`,[r.id]);
 if(!r.asset_id||r.state!=='ready')return {done:false,state:'waiting_validation',outputs:{...job.outputs,blockedReason:'original_not_verified'}};
 if(!configured)return {done:false,state:'awaiting_configuration',outputs:{...job.outputs,blockedReason:'provider_not_configured'}};
 if(r.active_transcript_version&&!job.inputs.force&&!job.outputs.childJobId)return {done:true,outputs:{version:Number(r.active_transcript_version),alreadyTranscribed:true}};
 const key='speech:'+r.asset_id+':'+job.inputs.provider;await sql.unsafe(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,[key]);
 let child:any;if(job.outputs.childJobId)[child]=await sql.unsafe(`SELECT * FROM meeting_jobs WHERE id=$1`,[job.outputs.childJobId]);
 if(!child&&!job.inputs.force)[child]=await sql.unsafe(`SELECT j.* FROM meeting_jobs j JOIN meeting_recordings source ON source.id=j.recording_id JOIN meeting_meetings m ON m.id=source.meeting_id WHERE j.type='transcribe' AND j.inputs->'repair' IS NULL AND j.inputs->>'assetId'=$1 AND j.inputs->>'provider'=$2 AND m.deleted_at IS NULL AND m.purged_at IS NULL AND j.state NOT IN('revoked','canceled') ORDER BY j.created_at DESC LIMIT 1`,[r.asset_id,job.inputs.provider]);
 if(!child){await sql.unsafe(`UPDATE meeting_jobs SET dedup_key=dedup_key||':retired:'||id::text WHERE dedup_key=$1 AND state IN('revoked','canceled')`,[key]);const {semanticPolicy}=await import('./semantic.js');const glossary=await semanticPolicy(sql);const queued=await enqueue(sql,{requestId:randomUUID(),type:'transcribe',recordingId:r.id,meetingId:r.meeting_id,dedupKey:job.inputs.force?key+':'+job.id:key,inputs:{assetId:r.asset_id,provider:job.inputs.provider,boostWords:[...new Set([...(job.inputs.boostWords??policy.boostWords),...glossary.terms])].slice(0,1000),language:'enko',policyVersion:policy.version,...(job.inputs.provider==='gemini'?{chunkDurationMs:295000,overlapMs:15000,qualityProtocol:2}:{})}});[child]=await sql.unsafe(`SELECT * FROM meeting_jobs WHERE id=$1`,[queued.id]);await changeMeeting(sql,r.meeting_id,'자동 전사 시작 대기');}
 if(child.state==='succeeded'&&child.recording_id!==r.id){const reused=await enqueue(sql,{requestId:randomUUID(),type:'reuse_transcript',recordingId:r.id,meetingId:r.meeting_id,dedupKey:'reuse:'+child.id+':'+r.id,inputs:{sourceRecordingId:child.recording_id,sourceVersion:child.outputs.version,provider:job.inputs.provider,assetId:r.asset_id}});[child]=await sql.unsafe(`SELECT * FROM meeting_jobs WHERE id=$1`,[reused.id]);}
 const outputs={childJobId:child.id,childState:child.state,blockedReason:null};
 if(child.state==='succeeded')return {done:true,outputs:{...outputs,version:child.outputs.version,active:child.outputs.active}};
 if(['failed','needs_attention','revoked','canceled'].includes(child.state))return {done:false,state:child.state==='needs_attention'?'needs_attention':'failed',error:child.error_code??'TRANSCRIPTION_CHILD_FAILED',outputs};
 return {done:false,delay:10,progress:Number(child.progress),outputs};
}

export const speechJobSql=(alias='r')=>`(SELECT jsonb_build_object('id',j.id,'state',coalesce(child.state,j.state),'orchestrationState',j.state,'type',j.type,'hasChild',child.id IS NOT NULL,'blockedReason',coalesce(child.outputs->>'blockedReason',j.outputs->>'blockedReason'),'submitted',EXISTS(SELECT 1 FROM meeting_job_parts p WHERE p.job_id=coalesce(child.id,j.id) AND (p.request_token IS NOT NULL OR p.state IN('running','callback','succeeded')))) FROM meeting_jobs j LEFT JOIN meeting_jobs child ON child.id::text=j.outputs->>'childJobId' WHERE j.recording_id=${alias}.id AND j.type IN('transcribe','reuse_transcript','auto_transcribe') ORDER BY j.created_at DESC LIMIT 1)`;
export function recordingSpeechState(activeVersion:number|null,job:any){const state=job?.state;if(state==='running')return job?.type==='auto_transcribe'&&!job?.hasChild?'queued':'running';if(state==='waiting'&&job?.submitted)return 'running';if(['queued','waiting','waiting_validation','awaiting_configuration','paused'].includes(state))return 'queued';if(['failed','needs_attention'].includes(state))return 'failed';return activeVersion?'ready':'none';}
