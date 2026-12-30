// Explicit one-time batch for the five recordings authorized by the user.
// Future-upload automation is read for comparison only and is never changed here.
import {randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {dirname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {config} from 'dotenv';
import {z} from 'zod';
import type postgres from 'postgres';
import {withMeetings} from '../server/meetings/storage.js';
import {speechPolicy} from '../server/meetings/automatic.js';
import {enqueue,jobView} from '../server/meetings/jobs.js';
import {fail,lockMeeting,changeMeeting} from '../server/meetings/workflow.js';

export const GEMINI_BATCH_RECORDING_IDS=[
 '234bb8fc-f6da-4647-9378-a0137f47602a',
 '810492ba-084a-4050-8348-5cd380f82b50',
 'ddc016b9-7585-4105-9340-f86f8a3a1855',
 '3d0ed859-9932-4c08-8abc-7eb42f6a530d',
 'aa30576f-a641-4bb7-9ada-fdb496e42baa',
] as const;
const extraWords=['CAPEX','GPU','HBM','REITs','엔비디아','데이터센터','가스터빈','금본위제','금태환','뉴딜','대공황','스미스소니언','닉슨쇼크','브레턴우즈'];
const itemSchema=z.object({recordingId:z.string().uuid(),requestId:z.string().uuid(),meetingId:z.string().uuid(),assetId:z.string().uuid(),sha256:z.string().regex(/^[a-f0-9]{64}$/),durationMs:z.number().int().positive(),byteSize:z.number().int().positive(),originalName:z.string(),priorActiveVersion:z.number().int().positive().nullable(),inputs:z.object({assetId:z.string().uuid(),provider:z.literal('gemini'),boostWords:z.array(z.string()).max(1000)}).strict(),jobId:z.string().uuid().nullable(),state:z.string().nullable()}).strict();
export const geminiBatchManifestSchema=z.object({schemaVersion:z.literal(1),batchId:z.string().uuid(),provider:z.literal('gemini'),futureAutomaticTranscription:z.literal(false),createdAt:z.string().datetime(),recordingIds:z.array(z.string().uuid()).length(5),automationBefore:z.object({version:z.number().int().positive(),enabled:z.boolean(),provider:z.string(),boostWords:z.array(z.string()),language:z.string()}).strict(),items:z.array(itemSchema).length(5)}).strict();
export type GeminiBatchManifest=z.infer<typeof geminiBatchManifestSchema>;

export function validateGeminiBatchManifest(value:unknown){
 const manifest=geminiBatchManifestSchema.parse(value),expected=[...GEMINI_BATCH_RECORDING_IDS].sort();
 if(!isDeepStrictEqual([...manifest.recordingIds].sort(),expected)||!isDeepStrictEqual(manifest.items.map(i=>i.recordingId).sort(),expected))throw Error('Batch must contain exactly the five authorized recordings');
 if(new Set(manifest.items.map(i=>i.requestId)).size!==5)throw Error('Batch request IDs must be unique');
 if(manifest.items.some(i=>i.inputs.assetId!==i.assetId))throw Error('Batch input asset changed');
 return manifest;
}

export async function planGeminiBatch(sql:postgres.TransactionSql):Promise<GeminiBatchManifest>{
 const automationBefore=await speechPolicy(sql);
 const rows=await sql.unsafe(`SELECT r.id AS "recordingId",r.meeting_id AS "meetingId",r.asset_id AS "assetId",r.original_name AS "originalName",r.active_transcript_version AS "priorActiveVersion",a.sha256,a.duration_ms::float8 AS "durationMs",a.byte_size::float8 AS "byteSize" FROM meeting_recordings r JOIN meeting_assets a ON a.id=r.asset_id JOIN meeting_meetings m ON m.id=r.meeting_id WHERE r.id=ANY($1::uuid[]) AND r.state='ready' AND r.audio_status='available' AND r.deleted_at IS NULL AND a.purged_at IS NULL AND m.deleted_at IS NULL AND m.purged_at IS NULL AND NOT m.purge_requested ORDER BY r.id`,[sql.array([...GEMINI_BATCH_RECORDING_IDS],2950)]);
 if(rows.length!==5)throw fail(409,'BATCH_SOURCE_CHANGED','지정한 5개 검증 원본이 모두 있어야 합니다.');
 const boostWords=[...new Set([...automationBefore.boostWords,...extraWords].map(w=>w.trim()).filter(Boolean))].slice(0,1000);
 return validateGeminiBatchManifest({schemaVersion:1,batchId:randomUUID(),provider:'gemini',futureAutomaticTranscription:false,createdAt:new Date().toISOString(),recordingIds:[...GEMINI_BATCH_RECORDING_IDS],automationBefore,items:rows.map(r=>({...r,priorActiveVersion:r.priorActiveVersion==null?null:Number(r.priorActiveVersion),requestId:randomUUID(),inputs:{assetId:r.assetId,provider:'gemini',boostWords},jobId:null,state:null}))});
}

export function assertGeminiBatchSources(manifest:GeminiBatchManifest,current:GeminiBatchManifest){
 if(!isDeepStrictEqual(manifest.automationBefore,current.automationBefore))throw fail(409,'AUTOMATION_CHANGED','자동 전사 설정이 바뀌었습니다. 기존 일괄 요청과 설정을 대조하세요.');
 for(const source of manifest.items){const now=current.items.find(i=>i.recordingId===source.recordingId);if(!now||now.meetingId!==source.meetingId||now.assetId!==source.assetId||now.sha256!==source.sha256||now.durationMs!==source.durationMs||now.byteSize!==source.byteSize)throw fail(409,'BATCH_SOURCE_CHANGED','기존 요청의 원본 ID·해시·길이가 바뀌었습니다.');}
}

export async function enqueueGeminiBatchItem(sql:postgres.TransactionSql,item:GeminiBatchManifest['items'][number]){
 await lockMeeting(sql,item.meetingId);
 const [source]=await sql.unsafe(`SELECT r.asset_id,a.sha256,a.duration_ms::float8 AS duration,a.byte_size::float8 AS bytes FROM meeting_recordings r JOIN meeting_assets a ON a.id=r.asset_id JOIN meeting_meetings m ON m.id=r.meeting_id WHERE r.id=$1 AND r.meeting_id=$2 AND r.state='ready' AND r.audio_status='available' AND r.deleted_at IS NULL AND a.purged_at IS NULL AND m.deleted_at IS NULL AND m.purged_at IS NULL AND NOT m.purge_requested FOR UPDATE OF r`,[item.recordingId,item.meetingId]);
 if(!source||source.asset_id!==item.assetId||source.sha256!==item.sha256||source.duration!==item.durationMs||source.bytes!==item.byteSize)throw fail(409,'BATCH_SOURCE_CHANGED','전사 요청 전 원본 검증값이 바뀌었습니다.');
 const key='speech:'+item.assetId+':gemini';await sql.unsafe(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,[key]);
 if(item.jobId){const [saved]=await sql.unsafe(`SELECT * FROM meeting_jobs WHERE id=$1 AND recording_id=$2 AND type IN('transcribe','reuse_transcript') AND inputs->>'provider'='gemini'`,[item.jobId,item.recordingId]);if(!saved)throw fail(409,'BATCH_JOB_CHANGED','기존 일괄 작업을 찾을 수 없습니다.');return jobView(saved);}
 const [prior]=await sql.unsafe(`SELECT j.* FROM meeting_jobs j JOIN meeting_recordings r ON r.id=j.recording_id JOIN meeting_meetings m ON m.id=r.meeting_id WHERE j.type='transcribe' AND j.inputs->>'assetId'=$1 AND j.inputs->>'provider'='gemini' AND m.deleted_at IS NULL AND m.purged_at IS NULL AND j.state NOT IN('revoked','canceled') ORDER BY j.created_at DESC LIMIT 1`,[item.assetId]);
 if(prior){
  if(prior.recording_id===item.recordingId)return jobView(prior); // Includes failed/uncertain: never retry a paid submission here.
  if(prior.state!=='succeeded')throw fail(409,'SAME_AUDIO_IN_PROGRESS','같은 원본의 Gemini 작업이 있습니다. 완료·실패 상태를 먼저 확인하세요.');
  if(!Number.isInteger(prior.outputs.version))throw fail(409,'TRANSCRIPT_NOT_READY','재사용할 완료 전사 버전이 없습니다.');
  return enqueue(sql,{requestId:item.requestId,type:'reuse_transcript',recordingId:item.recordingId,meetingId:item.meetingId,dedupKey:'reuse:'+prior.id+':'+item.recordingId,inputs:{sourceRecordingId:prior.recording_id,sourceVersion:prior.outputs.version,provider:'gemini',assetId:item.assetId}});
 }
 const job=await enqueue(sql,{requestId:item.requestId,type:'transcribe',recordingId:item.recordingId,meetingId:item.meetingId,dedupKey:key,inputs:item.inputs});
 await changeMeeting(sql,item.meetingId,'기존 녹음 Gemini 전사 · 품질 검토용');
 return job;
}

async function saveManifest(file:string,manifest:GeminiBatchManifest,create=false){
 await mkdir(dirname(file),{recursive:true});
 const content=JSON.stringify(validateGeminiBatchManifest(manifest),null,2);
 if(create){await writeFile(file,content,{flag:'wx'});return;}
 const temporary=file+'.tmp-'+randomUUID();await writeFile(temporary,content,{flag:'wx'});await rename(temporary,file);
}

async function main(){
 config({path:process.env.DOTENV_CONFIG_PATH||'.env'});
 const args=process.argv.slice(2),commands=args.filter(a=>['--plan','--enqueue','--status'].includes(a));
 if(commands.length>1)throw Error('Choose only one of --plan, --enqueue or --status');
 const mode=commands[0]??'--plan',manifestIndex=args.indexOf('--manifest'),file=resolve(manifestIndex>=0?args[manifestIndex+1]??'':process.env.MEETING_GEMINI_BATCH_MANIFEST||'output/meeting-gemini-batch.json');
 if(!file.startsWith(resolve('output')+sep)||!file.endsWith('.json'))throw Error('Manifest must be a JSON file under this workspace output directory');
 if(args.some((a,i)=>!['--plan','--enqueue','--status','--confirmed','--manifest'].includes(a)&&!(manifestIndex>=0&&i===manifestIndex+1)))throw Error('Unknown batch option');
 let manifest:GeminiBatchManifest|undefined;
 try{manifest=validateGeminiBatchManifest(JSON.parse(await readFile(file,'utf8')));}catch(error:any){if(error.code!=='ENOENT')throw error;}
 if(mode==='--status'){
  if(!manifest)throw Error('No saved batch manifest; run --plan, then --enqueue --confirmed');
  const rows=await withMeetings(repo=>repo.sql.unsafe(`SELECT j.*,coalesce((SELECT jsonb_agg(jsonb_build_object('partNo',p.part_no,'offsetMs',p.offset_ms,'durationMs',p.duration_ms,'state',p.state,'attempts',p.attempts,'error',p.error_code) ORDER BY p.part_no) FROM meeting_job_parts p WHERE p.job_id=j.id),'[]'::jsonb) AS parts FROM meeting_jobs j WHERE j.id=ANY($1::uuid[]) ORDER BY j.created_at`,[repo.sql.array(manifest!.items.map(i=>i.jobId).filter((id):id is string=>!!id),2950)]));
  const automationNow=await withMeetings(repo=>speechPolicy(repo.sql));
  console.log(JSON.stringify({mode:'status',manifest:file,provider:'gemini',futureAutomaticTranscription:false,automationUnchanged:isDeepStrictEqual(manifest.automationBefore,automationNow),jobIds:manifest.items.map(i=>i.jobId).filter(Boolean),items:rows.map(row=>({...jobView(row),parts:row.parts}))},null,2));return;
 }
 const current=await withMeetings(repo=>planGeminiBatch(repo.sql));
 if(manifest)assertGeminiBatchSources(manifest,current);
 else manifest=current;
 if(mode==='--plan'){console.log(JSON.stringify({mode:'plan',manifest:file,...manifest,totalDurationMs:manifest.items.reduce((sum,i)=>sum+i.durationMs,0),jobIds:manifest.items.map(i=>i.jobId).filter(Boolean)},null,2));return;}
 if(!args.includes('--confirmed'))throw Error('Enqueue requires --confirmed for the user-authorized five-recording batch');
 const key=process.env.GEMINI_TOKEN||process.env.GEMINI_API_KEY;
 if(!key||/SENSITIVE|REDACTED|PLACEHOLDER/i.test(key))throw Error('Connect the existing Gemini key to the local worker environment first');
 try{await saveManifest(file,manifest,true);}catch(error:any){if(error.code!=='EEXIST')throw error;manifest=validateGeminiBatchManifest(JSON.parse(await readFile(file,'utf8')));assertGeminiBatchSources(manifest,current);}
 for(const item of manifest.items){const job=await withMeetings(repo=>enqueueGeminiBatchItem(repo.sql,item));item.jobId=job.id;item.state=job.state;await saveManifest(file,manifest);}
 const automationNow=await withMeetings(repo=>speechPolicy(repo.sql));
 if(!isDeepStrictEqual(manifest.automationBefore,automationNow))throw Error('Automation settings changed during enqueue; inspect before processing');
 console.log(JSON.stringify({mode:'enqueued',manifest:file,provider:'gemini',futureAutomaticTranscription:false,automationUnchanged:true,jobIds:manifest.items.map(i=>i.jobId),items:manifest.items.map(i=>({recordingId:i.recordingId,requestId:i.requestId,jobId:i.jobId,state:i.state}))},null,2));
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))void main().catch(error=>{console.error(JSON.stringify({error:error.publicCode??error.code??error.name,message:error.message}));process.exitCode=1;});
