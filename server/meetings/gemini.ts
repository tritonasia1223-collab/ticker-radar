// Worker-only Gemini ASR transport and lossless, UTF-8 aware alignment.
import {readFile} from 'node:fs/promises';
import type {Segment} from '../../shared/meeting-workflow.js';
import {ProviderRetry,ProviderUncertain} from './provider-errors.js';

export const GEMINI_TRANSCRIPTION_MODEL='gemini-transcribe-1';
export const GEMINI_MAX_OUTPUT_TOKENS=8192;
const API='https://generativelanguage.googleapis.com/v1beta';
export const geminiKey=()=>process.env.GEMINI_TOKEN||process.env.GEMINI_API_KEY||'';
const keyHeaders=()=>{const key=geminiKey();if(!key||/SENSITIVE|REDACTED|PLACEHOLDER/i.test(key))throw Error('GEMINI_KEY_NOT_CONFIGURED');return {'x-goog-api-key':key};};
const fileName=(value:unknown)=>{if(typeof value!=='string'||!/^files\/[A-Za-z0-9_-]+$/.test(value))throw Error('INVALID_GEMINI_FILE');return value;};
const errorCode=(stage:string,status:number)=>`${stage}_${status}`;
async function json(response:Response,stage:string){try{return await response.json();}catch{throw new Error(stage+'_UNREADABLE');}}
async function requireOk(response:Response,stage:string,paid=false){
 if(response.ok)return;
 await response.body?.cancel();
 if(response.status===429)throw new ProviderRetry('GEMINI_RATE_LIMITED');
 if(paid&&response.status>=500)throw new ProviderUncertain('GEMINI_SUBMISSION_UNCERTAIN');
 throw Error(errorCode(stage,response.status));
}
export async function deleteGeminiFile(name:string){
 const response=await fetch(API+'/'+fileName(name),{method:'DELETE',headers:keyHeaders(),signal:AbortSignal.timeout(30000)});
 // Google's file getter can also return 403 for an already absent resource.
 if(!response.ok&&response.status!==404&&response.status!==403)throw Error('GEMINI_FILE_CLEANUP_'+response.status);
}
export async function pollGemini(token:string){
 if(!/^(?:interactions\/)?[A-Za-z0-9_-]{1,512}$/.test(token))throw Error('INVALID_GEMINI_INTERACTION');
 const path=token.startsWith('interactions/')?token:'interactions/'+token;
 let response:Response;try{response=await fetch(API+'/'+path,{headers:keyHeaders(),signal:AbortSignal.timeout(30000)});}catch{throw new ProviderRetry('GEMINI_POLL_UNAVAILABLE');}
 if(!response.ok){await response.body?.cancel();throw new ProviderRetry('GEMINI_POLL_UNAVAILABLE');}
 return json(response,'GEMINI_POLL');
}
export async function submitGemini(file:string,boostWords:string[]=[],onReceived?:(raw:any,meta?:{fileName:string})=>Promise<void>,onUploaded?:(meta:{fileName:string})=>Promise<void>){
 const headers=keyHeaders(),media=await readFile(file);if(media.length>24*1024*1024)throw Error('GEMINI_PART_TOO_LARGE');
 let remote:string|undefined,paidSubmitted=false,terminalResult=false;
 try{
  let response:Response;try{response=await fetch('https://generativelanguage.googleapis.com/upload/v1beta/files',{method:'POST',headers:{...headers,'Content-Type':'application/json','X-Goog-Upload-Protocol':'resumable','X-Goog-Upload-Command':'start','X-Goog-Upload-Header-Content-Length':String(media.length),'X-Goog-Upload-Header-Content-Type':'audio/flac'},body:JSON.stringify({file:{display_name:'FISCUS meeting transcription part'}}),signal:AbortSignal.timeout(30000)});}catch{throw new ProviderRetry('GEMINI_UPLOAD_UNAVAILABLE');}
  await requireOk(response,'GEMINI_UPLOAD_START');
  const location=response.headers.get('x-goog-upload-url');if(!location)throw Error('GEMINI_UPLOAD_URL_MISSING');const upload=new URL(location);if(upload.protocol!=='https:'||upload.hostname!=='generativelanguage.googleapis.com')throw Error('INVALID_GEMINI_UPLOAD_ORIGIN');
  try{response=await fetch(upload,{method:'POST',headers:{...headers,'Content-Type':'audio/flac','Content-Length':String(media.length),'X-Goog-Upload-Offset':'0','X-Goog-Upload-Command':'upload, finalize'},body:media,signal:AbortSignal.timeout(90000)});}catch{throw new ProviderRetry('GEMINI_UPLOAD_UNAVAILABLE');}
  await requireOk(response,'GEMINI_UPLOAD');let saved=(await json(response,'GEMINI_UPLOAD')).file;remote=fileName(saved?.name);
  for(let i=0;saved.state==='PROCESSING'&&i<60;i++){
   await new Promise(ok=>setTimeout(ok,1000));response=await fetch(API+'/'+remote,{headers,signal:AbortSignal.timeout(30000)});await requireOk(response,'GEMINI_FILE_READY');saved=await json(response,'GEMINI_FILE_READY');
  }
  if(saved.state!=='ACTIVE')throw new ProviderRetry('GEMINI_FILE_NOT_READY');
  const uri=new URL(saved.uri);if(uri.protocol!=='https:'||uri.hostname!=='generativelanguage.googleapis.com'||!uri.pathname.endsWith('/'+remote))throw Error('INVALID_GEMINI_FILE_URI');
  const request={model:GEMINI_TRANSCRIPTION_MODEL,input:[{type:'audio',uri:uri.toString(),mime_type:'audio/flac'}],generation_config:{max_output_tokens:GEMINI_MAX_OUTPUT_TOKENS,transcription_config:{language_codes:['ko-KR','en-US'],custom_vocabulary:[...new Set(boostWords.filter(w=>typeof w==='string'&&w.trim()).map(w=>w.trim()))].slice(0,1000),mode:{type:'verbatim',diarization_mode:'speaker',timestamp_granularities:['word']}}}};
  // Retain the upload identity before any billable submission. A timeout may
  // mean the provider is still reading it, so the worker must be able to find it.
  if(onUploaded){try{await onUploaded({fileName:remote});}catch{throw new ProviderRetry('GEMINI_UPLOAD_CHECKPOINT_UNAVAILABLE');}}
  paidSubmitted=true;
  try{response=await fetch(API+'/interactions',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(request),signal:AbortSignal.timeout(240000)});}catch{throw new ProviderUncertain('GEMINI_SUBMISSION_UNCERTAIN');}
  if(response.status>=400&&response.status<500)paidSubmitted=false;
  await requireOk(response,'GEMINI_TRANSCRIPTION',true);
  let raw:any;try{raw=await response.json();}catch{throw new ProviderUncertain('GEMINI_RESULT_UNREADABLE');}
  terminalResult=['completed','failed','cancelled','canceled','incomplete'].includes(raw.status);
  // The worker persists this response before parsing or deleting the remote file.
  if(onReceived){try{await onReceived(raw,{fileName:remote});}catch{throw new ProviderUncertain('GEMINI_RESULT_PERSISTENCE_UNCERTAIN');}}return raw;
 }finally{
  if(remote&&(!paidSubmitted||terminalResult)){try{await deleteGeminiFile(remote);}catch{console.error('[meetings] Gemini upload cleanup pending');/* Never resubmit ASR for cleanup. */}}
 }
}

function offsetMs(value:unknown){if(typeof value!=='string'||!/^\d+(?:\.\d+)?s$/.test(value))throw Error('INVALID_GEMINI_ALIGNMENT');const ms=Math.round(Number(value.slice(0,-1))*1000);if(!Number.isSafeInteger(ms)||ms<0)throw Error('INVALID_GEMINI_ALIGNMENT');return ms;}
export function geminiWords(raw:any,offset:number,partNo:number,prefix=''){
 // Run the lossless parser first: malformed byte indices must never silently
 // discard text. Word-level ownership is used only by the new overlap protocol.
 geminiTranscript(raw,offset,partNo,true);
 const segments:Segment[]=[];
 for(const content of (raw.steps??[]).filter((s:any)=>s.type==='model_output').flatMap((s:any)=>s.content??[]).filter((c:any)=>c.type==='text')){
  const bytes=Buffer.from(content.text,'utf8');let cursor=0;
  for(const word of (content.annotations??[]).filter((w:any)=>w.type==='word_info')){
   const from=word.start_index??bytes.indexOf(Buffer.from(word.text),cursor),to=word.end_index??from+Buffer.byteLength(word.text),start=offsetMs(word.start_offset),end=offsetMs(word.end_offset);
   const gap=bytes.subarray(cursor,from).toString('utf8');if(gap.trim())segments.push({segment_id:`${prefix}part${partNo}_unaligned${segments.length+1}`,seq:segments.length+1,speaker:null,start_ms:null,end_ms:null,text:gap});
   segments.push({segment_id:`${prefix}part${partNo}_word${segments.length+1}`,seq:segments.length+1,speaker:word.speaker==null?null:`조각 ${partNo} · 화자 ${word.speaker}`,start_ms:end>start?offset+start:null,end_ms:end>start?offset+end:null,text:bytes.subarray(gap.trim()?from:cursor,to).toString('utf8')});cursor=to;
  }
  if(cursor<bytes.length&&segments.length){const tail=bytes.subarray(cursor).toString('utf8');if(tail.trim())segments.push({segment_id:`${prefix}part${partNo}_unaligned${segments.length+1}`,seq:segments.length+1,speaker:null,start_ms:null,end_ms:null,text:tail});else segments.at(-1)!.text+=tail;}
 }return segments;
}
export function geminiTranscript(raw:any,offset=0,partNo=1,multipart=false){
 if(raw?.status!=='completed')throw Error('GEMINI_TRANSCRIPTION_NOT_COMPLETED');
 const contents=(raw.steps??[]).filter((s:any)=>s.type==='model_output').flatMap((s:any)=>s.content??[]).filter((c:any)=>c.type==='text');
 if(!contents.length)throw Error('GEMINI_TEXT_CONTENT_MISSING');
 const segments:Segment[]=[],bodies:string[]=[],alignmentWarnings:{kind:'word_start_regression';partNo:number;wordIndex:number;previousStartMs:number;startMs:number;deltaMs:number}[]=[];let wordIndex=0;
 for(const content of contents){
  if(typeof content.text!=='string'||content.text.includes('\0'))throw Error('INVALID_GEMINI_TEXT');
  const body=content.text,bytes=Buffer.from(body,'utf8'),words=(content.annotations??[]).filter((w:any)=>w.type==='word_info');bodies.push(body);
  if(!body.trim()){if(words.length)throw Error('INVALID_GEMINI_WORDS');continue;}
  if(!words.length)throw Error('GEMINI_ALIGNMENT_MISSING');
  const groups:{speaker:string|null;start:number|null;end:number|null;from:number;to:number}[]=[];let cursor=0,group:typeof groups[number]|undefined,previousStart:number|null=null;
  for(const word of words){
   if(typeof word.text!=='string'||!word.text)throw Error('INVALID_GEMINI_WORD');
   const start=offsetMs(word.start_offset),end=offsetMs(word.end_offset);
   if(end<start)throw Error('INVALID_GEMINI_ALIGNMENT');
   // Annotation order follows the transcript, not necessarily chronological
   // order: overlapping speakers and provider alignment errors can move back.
   // Preserve that evidence exactly instead of sorting text or changing times.
   wordIndex++;const regresses=previousStart!==null&&start<previousStart;
   if(regresses)alignmentWarnings.push({kind:'word_start_regression',partNo,wordIndex,previousStartMs:previousStart!,startMs:start,deltaMs:previousStart!-start});
   previousStart=start;
   const from=word.start_index??bytes.indexOf(Buffer.from(word.text),cursor),to=word.end_index??(from+Buffer.byteLength(word.text));
   if(!Number.isInteger(from)||!Number.isInteger(to)||from<cursor||to<=from||to>bytes.length||bytes.subarray(from,to).toString('utf8')!==word.text)throw Error('INVALID_GEMINI_WORD_INDEX');
   const speaker=word.speaker==null?null:String(word.speaker);if(speaker!==null&&(!speaker||speaker.length>90))throw Error('INVALID_GEMINI_SPEAKER');
   // Retain provider text outside the word annotations without inventing a
   // speaker or a timestamp for that text (punctuation/labels may be untimed).
   const unaligned=bytes.subarray(cursor,from).toString('utf8').trim().length>0;
   if(unaligned){groups.push({speaker:null,start:null,end:null,from:cursor,to:from});group=undefined;}
   if(!group||regresses||group.speaker!==speaker||to-group.from>8000||start-group.start!>30000&&start-group.end!>600){group={speaker,start,end,from:unaligned?from:cursor,to};groups.push(group);}else{group.end=Math.max(group.end!,end);group.to=to;}
   cursor=to;
  }
  if(bytes.subarray(cursor).toString('utf8').trim())groups.push({speaker:null,start:null,end:null,from:cursor,to:bytes.length});else groups.at(-1)!.to=bytes.length;
  const contentSegments=groups.map((g,index):Segment=>({segment_id:`part${partNo}_seg${segments.length+index+1}`,seq:segments.length+index+1,speaker:g.speaker===null?null:`${multipart?'조각 '+partNo+' · ':''}화자 ${g.speaker}`,start_ms:g.start!==null&&g.end!>g.start?offset+g.start:null,end_ms:g.start!==null&&g.end!>g.start?offset+g.end!:null,text:bytes.subarray(g.from,g.to).toString('utf8')}));
  if(contentSegments.some(s=>s.text.length>12000))throw Error('GEMINI_SEGMENT_TOO_LARGE');
  if(contentSegments.map(s=>s.text).join('')!==body)throw Error('GEMINI_TEXT_NOT_PRESERVED');segments.push(...contentSegments);
 }
 return {body:bodies.join('\n'),segments,model:GEMINI_TRANSCRIPTION_MODEL,usage:raw.usage??null,alignmentWarnings};
}
