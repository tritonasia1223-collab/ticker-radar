import 'dotenv/config';
import {config} from 'dotenv';
import {mkdir,readFile,writeFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {withMeetings} from '../server/meetings/storage.js';
import {fullTranscript} from '../server/archive/transcripts.js';
import {materialize,objectStream,workerDirectory} from '../server/meetings/media.js';
import {detectSpeech} from '../server/meetings/vad.js';
import {acousticFindings,summarizeQuality} from '../shared/meeting-quality.js';
config({path:'.env.local'});
const manifest=JSON.parse(await readFile('output/meeting-gemini-batch.json','utf8'));
const root=resolve('output/meeting-quality-audit');await mkdir(root,{recursive:true});const results=[];
for(const item of manifest.items){
 const directory=join(root,item.recordingId);await mkdir(directory,{recursive:true});
 const {record,transcript,parts}=await withMeetings(async repo=>{const record=await repo.get(item.recordingId);if(!record)throw Error('SOURCE_MISSING');return {record,transcript:await fullTranscript(repo.sql,item.recordingId,1),parts:await repo.sql.unsafe('SELECT * FROM meeting_job_parts WHERE job_id=$1 ORDER BY part_no',[item.jobId])};});
 const original=join(directory,'original.audio');let sourcePresent=false;try{sourcePresent=(await stat(original)).size===record.byteSize&&createHash('sha256').update(await readFile(original)).digest('hex')===record.sha256;}catch{}
 if(!sourcePresent){await materialize(record,original);if(createHash('sha256').update(await readFile(original)).digest('hex')!==record.sha256)throw Error('ORIGINAL_HASH_MISMATCH');}
 const partProof=[];
 for(const part of parts){const segments=part.result?.segments??[],times=segments.filter((s:any)=>s.end_ms!==null).map((s:any)=>s.end_ms);const proof:any={partNo:part.part_no,offsetMs:Number(part.offset_ms),durationMs:Number(part.duration_ms),lastTranscriptMs:times.length?Math.max(...times):null,characters:part.result?.body?.length,state:part.state,usage:part.submission?.usage,rawPath:part.submission?.rawPath};
  if((item.recordingId==='810492ba-084a-4050-8348-5cd380f82b50'&&[3,8].includes(part.part_no))||(item.recordingId==='234bb8fc-f6da-4647-9378-a0137f47602a'&&part.part_no===5)){
   const chunks=[];for await(const chunk of await objectStream({objectPath:part.submission.rawPath,mode:record.mode}))chunks.push(chunk);const raw=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   await writeFile(join(directory,`part-${part.part_no}-raw.json`),JSON.stringify(raw));proof.providerStatus=raw.status;proof.model=raw.model;proof.finishReason=raw.finishReason??raw.finish_reason??raw.incomplete_details??null;proof.rawKeys=Object.keys(raw);proof.rawCharacters=(raw.steps??[]).filter((s:any)=>s.type==='model_output').flatMap((s:any)=>s.content??[]).map((c:any)=>c.text??'').join('\n').length;
  }partProof.push(proof);
 }
 await writeFile(join(directory,'provider-diagnosis.json'),JSON.stringify(partProof,null,2));await writeFile(join(directory,'transcript-v1.json'),JSON.stringify(transcript));
 let vad:any;try{vad=JSON.parse(await readFile(join(directory,'vad.json'),'utf8'));if(vad.sourceSha256!==record.sha256)throw Error('CACHE_SOURCE_CHANGED');}catch{const temp=await workerDirectory(item.recordingId);try{vad={...await detectSpeech(original,temp.path,fraction=>console.log(JSON.stringify({recordingId:item.recordingId,vadProgress:Math.round(fraction*100)}))),sourceSha256:record.sha256};await writeFile(join(directory,'vad.json'),JSON.stringify(vad));}finally{await temp.close();}}
 const findings=acousticFindings(vad.speech,transcript.segments,record.durationMs!),summary=summarizeQuality(findings,true);
 const proof={recordingId:item.recordingId,meetingId:record.meetingId,originalName:record.originalName,sourceSha256:record.sha256,durationMs:record.durationMs,transcriptVersion:1,characters:transcript.body.length,vad:{...vad,speech:undefined},summary,findings,parts:partProof,paidRequests:0};
 await writeFile(join(directory,'acoustic-report.json'),JSON.stringify(proof,null,2));results.push(proof);console.log(JSON.stringify({recordingId:item.recordingId,summary,parts:partProof.length,paidRequests:0}));
}
await writeFile(join(root,'all-five-acoustic-report.json'),JSON.stringify({at:new Date().toISOString(),results,paidRequests:0},null,2));
