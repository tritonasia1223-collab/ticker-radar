// Worker-only bounded subdivision of a durably received incomplete ASR response.
import {randomUUID,createHash} from 'node:crypto';
import {join} from 'node:path';
import {readFile,stat} from 'node:fs/promises';
import {withMeetings} from './storage.js';
import {materialize,runMedia,ffmpeg,saveObject} from './media.js';
import {GEMINI_MAX_OUTPUT_TOKENS} from './gemini.js';
export async function refineIncomplete(job:any,part:any,parts:any[],raw:any,rawPath:string,directory:string,assertActive:()=>Promise<void>){
 const depth=Number(part.submission?.retryDepth??0),chunk=part.submission?.chunk;
 if(!chunk||depth>=2||Number(part.duration_ms)<=30000)throw Error('GEMINI_INCOMPLETE_REVIEW_REQUIRED');
 const group=part.submission?.retryGroup??String(part.part_no);if(Number(job.outputs?.requestsByGroup?.[group]??0)+2>3)throw Error('GEMINI_PART_RETRY_LIMIT_REVIEW_REQUIRED');
 const maxCalls=job.inputs.repair?.maxAttempts??Math.max(parts.length*3,3),already=Number(job.outputs?.providerRequests??0);
 if(already+2>maxCalls)throw Error('GEMINI_RETRY_LIMIT_REVIEW_REQUIRED');
 if(parts.some(p=>Number(p.part_no)>Number(part.part_no)&&(p.state!=='queued'||Number(p.attempts)!==0||p.request_token)))throw Error('ADAPTIVE_TAIL_ALREADY_SUBMITTED');
 const record=await withMeetings(repo=>repo.get(job.recording_id));if(!record||record.assetId!==job.inputs.assetId)throw Error('ADAPTIVE_SOURCE_CHANGED');
 const original=join(directory,'adaptive-original.audio'),hash=await materialize(record,original);if(hash.sha256!==record.sha256)throw Error('ORIGINAL_HASH_MISMATCH');
 const coreStart=Number(chunk.coreStartMs??part.offset_ms),coreEnd=Number(chunk.coreEndMs??(Number(part.offset_ms)+Number(part.duration_ms))),mid=Math.round((coreStart+coreEnd)/2),generation=randomUUID(),newParts:any[]=[];
 for(const [i,bounds]of [[coreStart,mid],[mid,coreEnd]].entries()){
  // Context stays inside the original failed request for a partial repair.
  const lower=job.inputs.repair?.window.start_ms??0,upper=job.inputs.repair?.window.end_ms??record.durationMs!,start=Math.max(lower,bounds[0]-15000),end=Math.min(upper,bounds[1]+15000),file=join(directory,`adaptive-${i}.flac`);
  await runMedia(ffmpeg(),['-hide_banner','-nostdin','-threads','1','-ss',String(start/1000),'-i',original,'-t',String((end-start)/1000),'-map','0:a:0','-ac','1','-ar','16000','-c:a','flac','-y',file]);await assertActive();
  const path=`meeting-raw/${job.id}/adaptive-${generation}-${i}.flac`,bytes=(await stat(file)).size,sha256=createHash('sha256').update(await readFile(file)).digest('hex'),mode=process.env.BLOB_READ_WRITE_TOKEN?'blob':'local';await saveObject(path,file,'audio/flac',mode);
  newParts.push({offset:start,duration:end-start,chunk:{objectPath:path,byteSize:bytes,sha256,mode,coreStartMs:bounds[0],coreEndMs:bounds[1]}});
 }
 await assertActive();
 const outputs=await withMeetings(async repo=>{
  const [current]=await repo.sql.unsafe('SELECT * FROM meeting_jobs WHERE id=$1 AND owner=$2 AND state=\'running\' FOR UPDATE',[job.id,job.owner]);if(!current)throw Error('JOB_CANCELED_OR_SOURCE_REMOVED');
  const rows=await repo.sql.unsafe('SELECT * FROM meeting_job_parts WHERE job_id=$1 ORDER BY part_no FOR UPDATE',[job.id]),target=rows.find(p=>Number(p.part_no)===Number(part.part_no));if(target?.state!=='callback'||target.result?.id!==raw.id)throw Error('ADAPTIVE_CALLBACK_CHANGED');
  for(const later of rows.filter(p=>Number(p.part_no)>Number(part.part_no)).reverse()){if(later.state!=='queued'||Number(later.attempts)!==0)throw Error('ADAPTIVE_TAIL_CHANGED');await repo.sql.unsafe('UPDATE meeting_job_parts SET part_no=part_no+1 WHERE job_id=$1 AND part_no=$2',[job.id,later.part_no]);}
  const history=[...(target.submission.previousAttempts??[]),{interactionId:raw.id,providerStatus:raw.status,rawPath,usage:raw.usage,at:new Date().toISOString(),reason:Number(raw.usage?.total_output_tokens)>=GEMINI_MAX_OUTPUT_TOKENS?'output_limit':'provider_incomplete',submission:{...target.submission,previousAttempts:undefined},raw}];
  const first={retryGroup:group,chunk:newParts[0].chunk,retryDepth:depth+1,previousAttempts:history},second={retryGroup:group,chunk:newParts[1].chunk,retryDepth:depth+1};
  await repo.sql.unsafe(`UPDATE meeting_job_parts SET offset_ms=$3,duration_ms=$4,state='queued',attempts=0,request_token=NULL,result=NULL,submission=$5 WHERE job_id=$1 AND part_no=$2`,[job.id,part.part_no,newParts[0].offset,newParts[0].duration,repo.sql.json(first)]);
  await repo.sql.unsafe(`INSERT INTO meeting_job_parts(job_id,part_no,offset_ms,duration_ms,submission) VALUES($1,$2,$3,$4,$5)`,[job.id,Number(part.part_no)+1,newParts[1].offset,newParts[1].duration,repo.sql.json(second)]);
  const outputs={...current.outputs,chunksReady:true,chunkCount:rows.length+1,adaptiveSplitCount:Number(current.outputs.adaptiveSplitCount??0)+1};await repo.sql.unsafe('UPDATE meeting_jobs SET outputs=$2 WHERE id=$1',[job.id,repo.sql.json(outputs)]);return outputs;
 });
 return outputs;
}
