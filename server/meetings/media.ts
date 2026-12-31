// Worker-only module. Never import this module from the Vercel request graph.
import {createReadStream,createWriteStream} from 'node:fs';
import {mkdir,stat,rm,mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {resolve,join,sep,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createHash} from 'node:crypto';
import {get,put,del,head,list,BlobNotFoundError} from '@vercel/blob';
import {MAX_RECORDING_BYTES} from '../../shared/meetings.js';
const require=createRequire(import.meta.url);
export const ffmpeg=()=>process.env.FFMPEG_PATH||require('ffmpeg-static');
export const ffprobe=()=>process.env.FFPROBE_PATH||require('ffprobe-static').path;
export function localObject(path:string){const root=resolve(process.env.MEETINGS_LOCAL_DIR||'.local/meetings'),target=resolve(root,path);if(!target.startsWith(root+sep))throw new Error('INVALID_OBJECT_PATH');return target;}
export async function objectStream(item:{objectPath:string;mode:string}){
  if(item.mode==='local')return createReadStream(localObject(item.objectPath));
  const result=await get(item.objectPath,{access:'private',useCache:false});if(!result||result.statusCode!==200)throw new Error('ORIGINAL_MISSING');return Readable.fromWeb(result.stream as any);
}
export async function saveObject(path:string,file:string,type:string,mode:'blob'|'local'){
  if(mode==='blob'){const saved=await put(path,createReadStream(file),{access:'private',addRandomSuffix:false,allowOverwrite:true,contentType:type,multipart:true});return saved.pathname;}
  const target=localObject(path);await mkdir(dirname(target),{recursive:true});await pipeline(createReadStream(file),createWriteStream(target,{flags:'w'}));return path;
}
export async function deleteObject(path:string,mode:string){if(!/^(meetings|meeting-raw|meeting-downloads)\/[a-f0-9-]{36}\//i.test(path))throw new Error('UNOWNED_OBJECT_PATH');if(mode==='local')await rm(localObject(path),{force:true});else try{await del(path);}catch(error){if(!(error instanceof BlobNotFoundError))throw error;}}
export async function objectExists(path:string,mode:string){if(mode==='local')return stat(localObject(path)).then(()=>true,()=>false);try{await head(path);return true;}catch(error:any){if(error instanceof BlobNotFoundError||error.name==='BlobNotFoundError')return false;throw error;}}
export async function workerDirectory(jobId:string){if(!/^[a-f0-9-]{36}$/.test(jobId))throw new Error('INVALID_JOB_ID');const directory=await mkdtemp(join(tmpdir(),'fiscus-job-'+jobId+'-'));return {path:directory,async close(){const target=resolve(directory),root=resolve(tmpdir())+sep;if(!target.startsWith(root+'fiscus-job-'+jobId+'-'))throw new Error('UNOWNED_TEMP_PATH');await rm(target,{recursive:true,force:true});}};}
export function runMedia(command:string,args:string[],timeout=10*60_000):Promise<string>{return new Promise((ok,fail)=>{const child=spawn(command,args,{shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});let output='';const append=(chunk:Buffer)=>{output=(output+chunk.toString()).slice(-256000);};child.stdout.on('data',append);child.stderr.on('data',append);child.once('error',()=>fail(new Error('MEDIA_TOOL_UNAVAILABLE')));const timer=setTimeout(()=>child.kill(),timeout);child.once('close',code=>{clearTimeout(timer);code===0?ok(output):fail(new Error('INVALID_AUDIO_OR_MEDIA_TIMEOUT'));});});}
export async function materialize(item:{objectPath:string;mode:string;byteSize:number},file:string){let bytes=0;const hash=createHash('sha256');await pipeline(await objectStream(item),new Transform({transform(chunk,_encoding,next){bytes+=chunk.length;if(bytes>Math.min(MAX_RECORDING_BYTES,item.byteSize))return next(new Error('ORIGINAL_SIZE_MISMATCH'));hash.update(chunk);next(null,chunk);}}),createWriteStream(file,{flags:'wx'}));if(bytes!==item.byteSize)throw new Error('ORIGINAL_SIZE_MISMATCH');return {sha256:hash.digest('hex'),bytes};}
export async function probeAudio(file:string,originalName:string){const raw=await runMedia(ffprobe(),['-v','error','-select_streams','a:0','-show_entries','format=format_name,duration:stream=codec_name,duration','-of','json',file]),result=JSON.parse(raw),stream=result.streams?.[0],seconds=Number(result.format?.duration??stream?.duration);if(!stream?.codec_name||!Number.isFinite(seconds)||seconds<=0)throw new Error('AUDIO_TRACK_MISSING');const format=String(result.format?.format_name??''),extension=originalName.split('.').pop()?.toLowerCase(),allowed:Record<string,string[]>={mp3:['mp3'],m4a:['mov','mp4','m4a'],mp4:['mov','mp4'],aac:['aac'],wav:['wav'],flac:['flac'],ogg:['ogg'],oga:['ogg'],webm:['matroska','webm']};if(!extension||!allowed[extension]?.some(x=>format.split(',').includes(x)))throw new Error('AUDIO_CONTAINER_MISMATCH');return {durationMs:Math.round(seconds*1000),format,codec:String(stream.codec_name)};}
export type AudioSourcePart={partNo:number;offsetMs:number;durationMs:number;sha256:string;byteSize:number};
export function validateAudioSourcePlan(plan:readonly AudioSourcePart[],durationMs:number){
 if(!Number.isSafeInteger(durationMs)||durationMs<=0||!Array.isArray(plan)||!plan.length||plan.length>20000)throw Error('INVALID_COMPARISON_AUDIO_PLAN');
 let cursor=0;const validated:AudioSourcePart[]=[];
 for(const [index,part] of plan.entries()){
  if(!part||part.partNo!==index+1||!Number.isSafeInteger(part.offsetMs)||part.offsetMs!==cursor||!Number.isSafeInteger(part.durationMs)||part.durationMs<=0||part.durationMs>15*60000||part.offsetMs+part.durationMs>durationMs||!Number.isSafeInteger(part.byteSize)||part.byteSize<=0||part.byteSize>24*1024*1024||typeof part.sha256!=='string'||!/^[a-f0-9]{64}$/.test(part.sha256))throw Error('INVALID_COMPARISON_AUDIO_PLAN');
  validated.push({partNo:part.partNo,offsetMs:part.offsetMs,durationMs:part.durationMs,sha256:part.sha256,byteSize:part.byteSize});cursor+=part.durationMs;
 }
 if(cursor!==durationMs)throw Error('INVALID_COMPARISON_AUDIO_COVERAGE');
 return validated;
}
export async function splitAudio(file:string,durationMs:number,directory:string,sourcePlan?:readonly AudioSourcePart[],targetMs=590000,overlapMs=0){const parts:{partNo:number;offsetMs:number;durationMs:number;file:string;coreStartMs?:number;coreEndMs?:number}[]=[];let start=0;
  if(!Number.isInteger(overlapMs)||overlapMs<0||overlapMs>20000)throw Error('INVALID_AUDIO_OVERLAP');
  if(sourcePlan!==undefined){
    // Comparison is on the exact Gemini inputs. Reuse its boundaries and the
    // identical encoder arguments, without running silence detection again.
    for(const p of validateAudioSourcePlan(sourcePlan,durationMs)){
      const target=join(directory,'part-'+String(p.partNo).padStart(4,'0')+'.flac');await runMedia(ffmpeg(),['-hide_banner','-nostdin','-threads','1','-ss',String(p.offsetMs/1000),'-i',file,'-t',String(p.durationMs/1000),'-map','0:a:0','-ac','1','-ar','16000','-c:a','flac','-y',target]);
      if((await stat(target)).size!==p.byteSize)throw Error('COMPARISON_PART_SIZE_MISMATCH');
      if(createHash('sha256').update(await readFile(target)).digest('hex')!==p.sha256)throw Error('COMPARISON_PART_HASH_MISMATCH');
      parts.push({partNo:p.partNo,offsetMs:p.offsetMs,durationMs:p.durationMs,file:target});
    }
    return parts;
  }
  if(!Number.isSafeInteger(targetMs)||targetMs<60000||targetMs>590000)throw Error('INVALID_AUDIO_CHUNK_DURATION');
  while(start<durationMs){let end=Math.min(durationMs,start+targetMs);if(end<durationMs){const scanStart=Math.max(start,end-10000),scan=await runMedia(ffmpeg(),['-hide_banner','-nostdin','-threads','1','-ss',String(scanStart/1000),'-i',file,'-t','20','-af','silencedetect=noise=-35dB:d=0.35','-f','null','-']);const silences=[...scan.matchAll(/silence_end:\s*([\d.]+)/g)].map(m=>scanStart+Math.round(Number(m[1])*1000)).filter(x=>x>start+Math.min(300000,targetMs/2)&&x<=end+10000&&x<durationMs);if(silences.length)end=silences.sort((a,b)=>Math.abs(a-end)-Math.abs(b-end))[0];}
    const audioStart=Math.max(0,start-overlapMs),audioEnd=Math.min(durationMs,end+overlapMs),partNo=parts.length+1,target=join(directory,'part-'+String(partNo).padStart(4,'0')+'.flac');await runMedia(ffmpeg(),['-hide_banner','-nostdin','-threads','1','-ss',String(audioStart/1000),'-i',file,'-t',String((audioEnd-audioStart)/1000),'-map','0:a:0','-ac','1','-ar','16000','-c:a','flac','-y',target]);if((await stat(target)).size>24*1024*1024)throw new Error('TRANSCRIPTION_PART_TOO_LARGE');parts.push({partNo,offsetMs:audioStart,durationMs:audioEnd-audioStart,file:target,...(overlapMs?{coreStartMs:start,coreEndMs:end}:{})});start=end;}
  return parts;
}

export async function deleteOwnedPrefix(prefix:string,mode:string){if(!/^(meeting-raw|meeting-downloads)\/[a-f0-9-]{36}\/$/i.test(prefix))throw new Error('UNOWNED_PREFIX');if(mode==='blob'){let cursor:string|undefined;do{const page=await list({prefix,cursor,limit:100});for(const blob of page.blobs)await deleteObject(blob.pathname,mode);cursor=page.hasMore?page.cursor:undefined;}while(cursor);}else{const target=localObject(prefix);await rm(target,{recursive:true,force:true});}}
