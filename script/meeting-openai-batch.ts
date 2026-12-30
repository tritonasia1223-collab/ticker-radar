// Separate, explicit comparison batch. Gemini results and future automation stay intact.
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
import {GEMINI_BATCH_RECORDING_IDS,validateGeminiBatchManifest,type GeminiBatchManifest} from './meeting-gemini-batch.js';

export const OPENAI_BATCH_RECORDING_IDS=GEMINI_BATCH_RECORDING_IDS;
const partSchema=z.object({partNo:z.number().int().positive(),offsetMs:z.number().int().nonnegative(),durationMs:z.number().int().positive().max(900000),sha256:z.string().regex(/^[a-f0-9]{64}$/),byteSize:z.number().int().positive().max(24*1024*1024)}).strict();
const comparisonSchema=z.object({provider:z.literal('gemini'),jobId:z.string().uuid(),version:z.number().int().positive(),parts:z.array(partSchema).min(1).max(20000)}).strict();
const inputSchema=z.object({assetId:z.string().uuid(),provider:z.literal('openai'),model:z.literal('gpt-transcribe'),activate:z.literal(false),boostWords:z.array(z.string()).max(1000),comparison:comparisonSchema}).strict();
const itemSchema=z.object({recordingId:z.string().uuid(),requestId:z.string().uuid(),meetingId:z.string().uuid(),assetId:z.string().uuid(),sha256:z.string().regex(/^[a-f0-9]{64}$/),durationMs:z.number().int().positive(),byteSize:z.number().int().positive(),originalName:z.string(),activeVersionBefore:z.number().int().positive(),geminiJobId:z.string().uuid(),geminiVersion:z.number().int().positive(),sourceParts:z.array(partSchema).min(1).max(20000),inputs:inputSchema,jobId:z.string().uuid().nullable(),state:z.string().nullable()}).strict();
export const openaiBatchManifestSchema=z.object({schemaVersion:z.literal(1),batchId:z.string().uuid(),provider:z.literal('openai'),model:z.literal('gpt-transcribe'),baselineGeminiBatchId:z.string().uuid(),futureAutomaticTranscription:z.literal(false),createdAt:z.string().datetime(),recordingIds:z.array(z.string().uuid()).length(5),automationBefore:z.object({version:z.number().int().positive(),enabled:z.boolean(),provider:z.string(),boostWords:z.array(z.string()),language:z.string()}).strict(),items:z.array(itemSchema).length(5)}).strict();
export type OpenAIBatchManifest=z.infer<typeof openaiBatchManifestSchema>;

export function validateOpenAIBatchManifest(value:unknown){
 const manifest=openaiBatchManifestSchema.parse(value),expected=[...OPENAI_BATCH_RECORDING_IDS].sort();
 if(!isDeepStrictEqual([...manifest.recordingIds].sort(),expected)||!isDeepStrictEqual(manifest.items.map(i=>i.recordingId).sort(),expected))throw Error('Comparison must contain exactly the five authorized recordings');
 if(new Set(manifest.items.map(i=>i.requestId)).size!==5)throw Error('Comparison request IDs must be unique');
 for(const item of manifest.items){
  const c=item.inputs.comparison;
  if(item.inputs.assetId!==item.assetId||c.jobId!==item.geminiJobId||c.version!==item.geminiVersion||!isDeepStrictEqual(c.parts,item.sourceParts))throw Error('Comparison baseline changed');
  let end=0;for(const [index,p] of item.sourceParts.entries()){if(p.partNo!==index+1||p.offsetMs!==end)throw Error('Gemini baseline chunks are not contiguous');end+=p.durationMs;}if(end!==item.durationMs)throw Error('Gemini baseline chunks do not cover the whole original');
 }
 return manifest;
}

export async function planOpenAIBatch(sql:postgres.TransactionSql,providedGemini:GeminiBatchManifest):Promise<OpenAIBatchManifest>{
 const gemini=validateGeminiBatchManifest(providedGemini),jobs=gemini.items.map(i=>i.jobId);
 if(jobs.some(id=>!id)||new Set(jobs).size!==5)throw fail(409,'GEMINI_BATCH_NOT_COMPLETED','Gemini 5건의 작업 ID가 모두 있어야 비교할 수 있습니다.');
 const automationBefore=await speechPolicy(sql);
 const rows=await sql.unsafe(`SELECT r.id AS "recordingId",r.meeting_id AS "meetingId",r.asset_id AS "assetId",r.original_name AS "originalName",r.active_transcript_version::float8 AS "activeVersionBefore",a.sha256,a.duration_ms::float8 AS "durationMs",a.byte_size::float8 AS "byteSize",j.id AS "geminiJobId",j.state AS "geminiState",j.inputs AS "geminiInputs",j.outputs AS "geminiOutputs",v.version::float8 AS "geminiVersion",v.provider AS "geminiProvider",coalesce((SELECT jsonb_agg(jsonb_build_object('partNo',p.part_no,'offsetMs',p.offset_ms::float8,'durationMs',p.duration_ms::float8,'state',p.state,'sha256',p.submission->'chunk'->>'sha256','byteSize',(p.submission->'chunk'->>'byteSize')::float8) ORDER BY p.part_no) FROM meeting_job_parts p WHERE p.job_id=j.id),'[]'::jsonb) AS parts FROM meeting_recordings r JOIN meeting_assets a ON a.id=r.asset_id JOIN meeting_meetings m ON m.id=r.meeting_id LEFT JOIN meeting_jobs j ON j.id=ANY($2::uuid[]) AND j.recording_id=r.id LEFT JOIN meeting_transcript_versions v ON v.recording_id=r.id AND v.version=CASE WHEN j.state='succeeded' THEN (j.outputs->>'version')::int END WHERE r.id=ANY($1::uuid[]) AND r.state='ready' AND r.audio_status='available' AND r.deleted_at IS NULL AND a.purged_at IS NULL AND m.deleted_at IS NULL AND m.purged_at IS NULL AND NOT m.purge_requested ORDER BY r.id`,[sql.array([...OPENAI_BATCH_RECORDING_IDS],2950),sql.array(jobs as string[],2950)]);
 if(rows.length!==5)throw fail(409,'BATCH_SOURCE_CHANGED','동일한 검증 원본 5건이 모두 있어야 비교할 수 있습니다.');
 const items=rows.map(row=>{
  const baseline=gemini.items.find(i=>i.recordingId===row.recordingId)!;
  if(row.geminiJobId!==baseline.jobId||row.geminiState!=='succeeded'||row.geminiProvider!=='gemini'||!Number.isInteger(row.geminiVersion)||row.geminiInputs?.provider!=='gemini'||row.geminiInputs?.assetId!==row.assetId||row.parts.length===0||row.parts.some((p:any)=>p.state!=='succeeded'))throw fail(409,'GEMINI_BATCH_NOT_COMPLETED','Gemini 5건 전체 전사가 완료된 뒤 OpenAI 비교를 등록하세요.');
  if(!isDeepStrictEqual(row.geminiInputs.boostWords,baseline.inputs.boostWords))throw fail(409,'OPENAI_BASELINE_MISMATCH','실제 Gemini 작업의 전문용어 기준이 시험 기록과 다릅니다. 추가 과금 없이 먼저 대조하세요.');
  if(row.assetId!==baseline.assetId||row.sha256!==baseline.sha256||row.durationMs!==baseline.durationMs||row.byteSize!==baseline.byteSize)throw fail(409,'BATCH_SOURCE_CHANGED','Gemini 시험 이후 원본 검증값이 바뀌었습니다.');
  if(!row.activeVersionBefore)throw fail(409,'GEMINI_ACTIVE_VERSION_MISSING','보존할 현재 전사 버전이 필요합니다.');
  const sourceParts=row.parts.map(({state,...part}:any)=>part),comparison={provider:'gemini' as const,jobId:row.geminiJobId,version:row.geminiVersion,parts:sourceParts};
  return {recordingId:row.recordingId,requestId:randomUUID(),meetingId:row.meetingId,assetId:row.assetId,sha256:row.sha256,durationMs:row.durationMs,byteSize:row.byteSize,originalName:row.originalName,activeVersionBefore:row.activeVersionBefore,geminiJobId:row.geminiJobId,geminiVersion:row.geminiVersion,sourceParts,inputs:{assetId:row.assetId,provider:'openai' as const,model:'gpt-transcribe' as const,activate:false as const,boostWords:[...baseline.inputs.boostWords],comparison},jobId:null,state:null};
 });
 return validateOpenAIBatchManifest({schemaVersion:1,batchId:randomUUID(),provider:'openai',model:'gpt-transcribe',baselineGeminiBatchId:gemini.batchId,futureAutomaticTranscription:false,createdAt:new Date().toISOString(),recordingIds:[...OPENAI_BATCH_RECORDING_IDS],automationBefore,items});
}

export function assertOpenAIBatchSources(manifest:OpenAIBatchManifest,current:OpenAIBatchManifest){
 if(manifest.baselineGeminiBatchId!==current.baselineGeminiBatchId||!isDeepStrictEqual(manifest.automationBefore,current.automationBefore))throw fail(409,'COMPARISON_BASELINE_CHANGED','비교 기준이나 자동 전사 정책이 바뀌었습니다.');
 for(const item of manifest.items){const now=current.items.find(i=>i.recordingId===item.recordingId);if(!now||now.assetId!==item.assetId||now.meetingId!==item.meetingId||now.sha256!==item.sha256||now.durationMs!==item.durationMs||now.byteSize!==item.byteSize||now.geminiJobId!==item.geminiJobId||now.geminiVersion!==item.geminiVersion||!isDeepStrictEqual(now.sourceParts,item.sourceParts)||!isDeepStrictEqual(now.inputs,item.inputs))throw fail(409,'BATCH_SOURCE_CHANGED','OpenAI 비교 요청의 원본·Gemini 조각 기준이 바뀌었습니다.');}
}

export async function enqueueOpenAIBatchItem(sql:postgres.TransactionSql,item:OpenAIBatchManifest['items'][number]){
 await lockMeeting(sql,item.meetingId);
 const [source]=await sql.unsafe(`SELECT r.asset_id,r.active_transcript_version,a.sha256,a.duration_ms::float8 AS duration,a.byte_size::float8 AS bytes,j.state,j.inputs AS "geminiInputs",j.outputs AS "geminiOutputs",v.version,v.provider FROM meeting_recordings r JOIN meeting_assets a ON a.id=r.asset_id JOIN meeting_meetings m ON m.id=r.meeting_id JOIN meeting_jobs j ON j.id=$3 AND j.recording_id=r.id JOIN meeting_transcript_versions v ON v.recording_id=r.id AND v.version=$4 WHERE r.id=$1 AND r.meeting_id=$2 AND r.state='ready' AND r.audio_status='available' AND r.deleted_at IS NULL AND a.purged_at IS NULL AND m.deleted_at IS NULL AND m.purged_at IS NULL AND NOT m.purge_requested FOR UPDATE OF r`,[item.recordingId,item.meetingId,item.geminiJobId,item.geminiVersion]);
 if(!source||source.asset_id!==item.assetId||source.sha256!==item.sha256||source.duration!==item.durationMs||source.bytes!==item.byteSize)throw fail(409,'BATCH_SOURCE_CHANGED','비교 요청 전 원본 검증값이 바뀌었습니다.');
 if(source.state!=='succeeded'||source.provider!=='gemini'||source.geminiInputs?.provider!=='gemini'||source.geminiInputs?.assetId!==item.assetId||Number(source.geminiOutputs?.version)!==item.geminiVersion||!source.active_transcript_version)throw fail(409,'GEMINI_BATCH_NOT_COMPLETED','Gemini 완료본과 현재 사용 중인 전사 버전이 필요합니다.');
 if(!isDeepStrictEqual(source.geminiInputs.boostWords,item.inputs.boostWords))throw fail(409,'OPENAI_BASELINE_MISMATCH','실제 Gemini와 OpenAI 작업의 전문용어 기준이 다릅니다. 추가 과금 없이 먼저 대조하세요.');
 const key='speech:'+item.assetId+':openai';await sql.unsafe(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,[key]);
 if(item.jobId){const [saved]=await sql.unsafe(`SELECT * FROM meeting_jobs WHERE id=$1 AND recording_id=$2 AND type='transcribe' AND inputs->>'provider'='openai'`,[item.jobId,item.recordingId]);if(!saved||!isDeepStrictEqual(saved.inputs,item.inputs))throw fail(409,'BATCH_JOB_CHANGED','기존 OpenAI 비교 작업의 입력 기준을 확인하세요.');return jobView(saved);}
 const [prior]=await sql.unsafe(`SELECT j.* FROM meeting_jobs j JOIN meeting_recordings r ON r.id=j.recording_id JOIN meeting_meetings m ON m.id=r.meeting_id WHERE j.type='transcribe' AND j.inputs->>'assetId'=$1 AND j.inputs->>'provider'='openai' AND m.deleted_at IS NULL AND m.purged_at IS NULL AND j.state NOT IN('revoked','canceled') ORDER BY j.created_at DESC LIMIT 1`,[item.assetId]);
 if(prior){if(prior.recording_id!==item.recordingId)throw fail(409,'SAME_AUDIO_IN_PROGRESS','같은 원본의 다른 OpenAI 작업을 먼저 확인하세요.');if(!isDeepStrictEqual(prior.inputs,item.inputs))throw fail(409,'OPENAI_BASELINE_MISMATCH','기존 OpenAI 작업이 다른 모델·조각·용어 기준입니다. 추가 과금 없이 먼저 대조하세요.');return jobView(prior);}
 const job=await enqueue(sql,{requestId:item.requestId,type:'transcribe',recordingId:item.recordingId,meetingId:item.meetingId,dedupKey:key,inputs:item.inputs});await changeMeeting(sql,item.meetingId,'기존 Gemini와 OpenAI 전사 비교 · 현재 버전 유지');return job;
}

async function saveManifest(file:string,manifest:OpenAIBatchManifest,create=false){await mkdir(dirname(file),{recursive:true});const content=JSON.stringify(validateOpenAIBatchManifest(manifest),null,2);if(create){await writeFile(file,content,{flag:'wx'});return;}const temporary=file+'.tmp-'+randomUUID();await writeFile(temporary,content,{flag:'wx'});await rename(temporary,file);}
async function main(){
 config({path:process.env.DOTENV_CONFIG_PATH||'.env'});
 const args=process.argv.slice(2),commands=args.filter(a=>['--plan','--enqueue','--status'].includes(a));if(commands.length>1)throw Error('Choose one comparison command');
 const mode=commands[0]??'--plan',manifestIndex=args.indexOf('--manifest'),geminiIndex=args.indexOf('--gemini-manifest');
 const file=resolve(manifestIndex>=0?args[manifestIndex+1]??'':process.env.MEETING_OPENAI_BATCH_MANIFEST||'output/meeting-openai-batch.json'),geminiFile=resolve(geminiIndex>=0?args[geminiIndex+1]??'':'output/meeting-gemini-batch.json');
 if([file,geminiFile].some(path=>!path.startsWith(resolve('output')+sep)||!path.endsWith('.json')))throw Error('Manifests must be JSON files under the workspace output directory');
 if(args.some((a,i)=>!['--plan','--enqueue','--status','--confirmed','--manifest','--gemini-manifest'].includes(a)&&!(manifestIndex>=0&&i===manifestIndex+1)&&!(geminiIndex>=0&&i===geminiIndex+1)))throw Error('Unknown comparison option');
 let manifest:OpenAIBatchManifest|undefined;try{manifest=validateOpenAIBatchManifest(JSON.parse(await readFile(file,'utf8')));}catch(error:any){if(error.code!=='ENOENT')throw error;}
 if(mode==='--status'){
  if(!manifest)throw Error('No saved OpenAI comparison manifest');
  const rows=await withMeetings(repo=>repo.sql.unsafe(`SELECT j.*,r.active_transcript_version AS "activeVersionNow",coalesce((SELECT jsonb_agg(jsonb_build_object('partNo',p.part_no,'offsetMs',p.offset_ms,'durationMs',p.duration_ms,'state',p.state,'attempts',p.attempts,'error',p.error_code) ORDER BY p.part_no) FROM meeting_job_parts p WHERE p.job_id=j.id),'[]'::jsonb) AS parts FROM meeting_jobs j JOIN meeting_recordings r ON r.id=j.recording_id WHERE j.id=ANY($1::uuid[]) ORDER BY j.created_at`,[repo.sql.array(manifest!.items.map(i=>i.jobId).filter((id):id is string=>!!id),2950)]));const automationNow=await withMeetings(repo=>speechPolicy(repo.sql));
  console.log(JSON.stringify({mode:'status',manifest:file,provider:'openai',model:'gpt-transcribe',futureAutomaticTranscription:false,automationUnchanged:isDeepStrictEqual(manifest.automationBefore,automationNow),jobIds:manifest.items.map(i=>i.jobId).filter(Boolean),items:rows.map(row=>({...jobView(row),activeVersionNow:row.activeVersionNow,parts:row.parts}))},null,2));return;
 }
 const gemini=validateGeminiBatchManifest(JSON.parse(await readFile(geminiFile,'utf8'))),current=await withMeetings(repo=>planOpenAIBatch(repo.sql,gemini));if(manifest)assertOpenAIBatchSources(manifest,current);else manifest=current;
 if(mode==='--plan'){console.log(JSON.stringify({mode:'plan',manifest:file,...manifest,totalDurationMs:manifest.items.reduce((sum,i)=>sum+i.durationMs,0),jobIds:manifest.items.map(i=>i.jobId).filter(Boolean)},null,2));return;}
 if(!args.includes('--confirmed'))throw Error('Comparison enqueue requires --confirmed');const key=process.env.OPENAI_API_KEY;if(!key||/SENSITIVE|REDACTED|PLACEHOLDER/i.test(key))throw Error('Connect OPENAI_API_KEY to the local worker first');
 try{await saveManifest(file,manifest,true);}catch(error:any){if(error.code!=='EEXIST')throw error;manifest=validateOpenAIBatchManifest(JSON.parse(await readFile(file,'utf8')));assertOpenAIBatchSources(manifest,current);}
 for(const item of manifest.items){const job=await withMeetings(repo=>enqueueOpenAIBatchItem(repo.sql,item));item.jobId=job.id;item.state=job.state;await saveManifest(file,manifest);}
 const automationNow=await withMeetings(repo=>speechPolicy(repo.sql));if(!isDeepStrictEqual(manifest.automationBefore,automationNow))throw Error('Automation changed while registering the comparison; inspect before processing');
 console.log(JSON.stringify({mode:'enqueued',manifest:file,provider:'openai',model:'gpt-transcribe',futureAutomaticTranscription:false,activeVersionsChanged:false,jobIds:manifest.items.map(i=>i.jobId),items:manifest.items.map(i=>({recordingId:i.recordingId,requestId:i.requestId,jobId:i.jobId,state:i.state,geminiVersion:i.geminiVersion,activeVersionBefore:i.activeVersionBefore}))},null,2));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))void main().catch(error=>{console.error(JSON.stringify({error:error.publicCode??error.code??error.name,message:error.message}));process.exitCode=1;});
