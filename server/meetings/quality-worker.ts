// Worker-only acoustical validation; never imported from request handlers.
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {withMeetings} from './storage.js';
import {materialize,saveObject,probeAudio,deleteObject} from './media.js';
import {detectSpeech,VAD_CONFIG} from './vad.js';
import {fullTranscript} from '../archive/transcripts.js';
import {acousticFindings,QUALITY_ALGORITHM} from '../../shared/meeting-quality.js';
import {finishQuality} from './quality.js';
export async function processQuality(job:any,directory:string,assertActive:()=>Promise<void>){
 const {record,transcript,run,cached}=await withMeetings(async repo=>{
  const record=await repo.get(job.recording_id);if(!record||record.assetId!==job.inputs.assetId||record.sha256!==job.inputs.sourceSha256)throw Error('QUALITY_SOURCE_CHANGED');
  const [run]=await repo.sql.unsafe('SELECT * FROM meeting_quality_runs WHERE job_id=$1',[job.id]);if(!run)throw Error('QUALITY_RUN_MISSING');
  const [cached]=await repo.sql.unsafe('SELECT result FROM meeting_vad_cache WHERE asset_id=$1 AND algorithm=$2 AND source_sha256=$3',[record.assetId,QUALITY_ALGORITHM,record.sha256]);
  await repo.sql.unsafe("UPDATE meeting_quality_runs SET state='checking',updated_at=clock_timestamp() WHERE id=$1 AND state<>'completed'",[run.id]);await repo.sql.unsafe("UPDATE meeting_transcript_versions SET quality_status='checking' WHERE recording_id=$1 AND version=$2 AND quality_run_id=$3",[record.id,job.inputs.version,run.id]);
  return {record,transcript:await fullTranscript(repo.sql,record.id,job.inputs.version),run,cached:cached?.result};
 });
 if(run.state==='completed')return {done:true,outputs:{qualityRunId:run.id,summary:run.summary}};
 let vad=cached;
 if(!vad){const original=join(directory,'quality-original.audio'),copied=await materialize(record,original);if(copied.sha256!==record.sha256)throw Error('QUALITY_ORIGINAL_HASH_MISMATCH');const probe=await probeAudio(original,record.originalName);if(Math.abs(probe.durationMs-record.durationMs!)>25)throw Error('QUALITY_ORIGINAL_DURATION_CHANGED');
  vad=await detectSpeech(original,directory);if(Math.abs(vad.decodedDurationMs-record.durationMs!)>50)throw Error('QUALITY_DECODE_DURATION_MISMATCH');
  await assertActive();await withMeetings(repo=>repo.sql.unsafe(`INSERT INTO meeting_vad_cache(asset_id,algorithm,source_sha256,result) VALUES($1,$2,$3,$4) ON CONFLICT(asset_id,algorithm) DO UPDATE SET result=excluded.result,source_sha256=excluded.source_sha256`,[record.assetId,QUALITY_ALGORITHM,record.sha256,repo.sql.json(vad)]));
 }
 const findings=acousticFindings(vad.speech,transcript.segments,record.durationMs!);
 const evidence={algorithm:QUALITY_ALGORITHM,vad_configuration:VAD_CONFIG,decoded_duration_ms:vad.decodedDurationMs,source_sha256:record.sha256,transcript_sha256:createHash('sha256').update(transcript.body).digest('hex'),speech_ms:vad.speechMs,semantic_checked:false,human_review_unchanged:true,limitations:'VAD is probabilistic and cannot detect semantically wrong words inside otherwise aligned speech. Findings require review.'};
 await assertActive();await writeFile(join(directory,'quality-evidence.json'),JSON.stringify({evidence,findings,speech:vad.speech}));const rawPath=`meeting-raw/${job.id}/quality-evidence.json`,mode=process.env.BLOB_READ_WRITE_TOKEN?'blob':'local';await saveObject(rawPath,join(directory,'quality-evidence.json'),'application/json',mode);try{await assertActive();}catch(error){await deleteObject(rawPath,mode);throw error;}
 const summary=await withMeetings(repo=>finishQuality(repo.sql,{recordingId:record.id,version:job.inputs.version,runId:run.id,findings,evidence:{...evidence,raw_path:rawPath}}));
 const {applyEconomicRules}=await import('./economic-rules.js');const rules=await withMeetings(repo=>applyEconomicRules(repo.sql,record.id,job.inputs.version));const {semanticPolicy,queueSemantic}=await import('./semantic.js');await withMeetings(async repo=>{const policy=await semanticPolicy(repo.sql);if(policy.enabled)try{await queueSemantic(repo.sql,record.id,job.inputs.version,policy.maximumApiUsdPerRecording,undefined,{automatic:true});}catch(error:any){await repo.sql.unsafe("UPDATE meeting_quality_runs SET evidence=evidence||$2::jsonb WHERE id=$1",[run.id,repo.sql.json({semantic_status:error.publicCode==='SEMANTIC_BUDGET_REQUIRED'?'budget_required':'queue_failed',semantic_error:error.publicCode??'SEMANTIC_QUEUE_FAILED'})]);}});
 return {done:true,outputs:{qualityRunId:run.id,summary:rules?.summary??summary,rawPath}};
}
