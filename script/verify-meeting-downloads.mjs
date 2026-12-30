import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';

// GET-only audit: streams originals without retaining audio and compares three
// independent 64 KiB Range reads against bytes observed during the full GET.
const ORIGIN=new URL(process.env.MEETING_AUDIT_ORIGIN||'https://ticker-radar-five.vercel.app');
assert.equal(ORIGIN.protocol,'https:');
const OUTPUT='output/meeting-large-download-verification.json';
const RANGE_BYTES=65536;
const REQUEST_TIMEOUT_MS=300000;
const allowed=url=>url.protocol==='https:'&&(url.origin===ORIGIN.origin||url.hostname.endsWith('.blob.vercel-storage.com'));
const safeError=error=>String(error?.message??error).replace(/https?:\/\/\S+/g,'[URL omitted]').slice(0,500);
async function request(url,headers={}){
 const start=performance.now(),controller=new AbortController(),timer=setTimeout(()=>controller.abort(new Error('Audit request exceeded 300 seconds')),REQUEST_TIMEOUT_MS),redirects=[];
 let current=new URL(url,ORIGIN);
 try{
  for(let count=0;count<6;count++){
   assert.ok(allowed(current),'Unexpected download origin');
   const response=await fetch(current,{method:'GET',headers,redirect:'manual',signal:controller.signal,cache:'no-store'});
   if([301,302,303,307,308].includes(response.status)){
    const location=response.headers.get('location');assert.ok(location,'Missing redirect location');
    redirects.push(response.status);await response.body?.cancel();current=new URL(location,current);continue;
   }
   return {response,redirects,finalHost:current.hostname,timeToFirstByteMs:Math.round(performance.now()-start),close:()=>clearTimeout(timer)};
  }
  throw new Error('Too many redirects');
 }catch(error){clearTimeout(timer);throw error;}
}
async function catalog(){
 const meetings=[],seen=new Set();let next=new URL('/api/v1/meetings?limit=100',ORIGIN).href;
 while(next){assert.ok(!seen.has(next),'Repeated list cursor');seen.add(next);assert.equal(new URL(next).origin,ORIGIN.origin);const r=await fetch(next,{signal:AbortSignal.timeout(60000),cache:'no-store'});assert.equal(r.status,200,'Meeting catalog failed');const page=await r.json();meetings.push(...page.items);next=page.next_url;}
 return meetings.flatMap(m=>m.recordings.filter(r=>r.audio_status==='available'&&r.audio_url&&r.download_url).map(r=>({meetingId:m.meeting_id,recordingId:r.recording_id,bytes:r.byte_size,durationMs:r.duration_ms,expectedSha256:r.sha256,audioUrl:r.audio_url,downloadUrl:r.download_url})));
}
async function verify(record){
 assert.ok(Number.isSafeInteger(record.bytes)&&record.bytes>0,'Missing exact original byte size');
 assert.match(record.expectedSha256||'',/^[a-f0-9]{64}$/,'Original has no verified SHA-256');
 const length=Math.min(RANGE_BYTES,record.bytes),positions=[0,Math.max(0,Math.floor(record.bytes/2)-Math.floor(length/2)),record.bytes-length];
 const samples=positions.map((start,index)=>({position:['beginning','middle','end'][index],start,end:start+length-1,expected:Buffer.alloc(length),copied:0}));
 const started=performance.now(),download=await request(record.downloadUrl,{'Accept-Encoding':'identity'});let bytes=0,chunkCount=0;
 const hash=createHash('sha256'),full={status:download.response.status,contentLength:download.response.headers.get('content-length'),contentType:download.response.headers.get('content-type'),acceptRanges:download.response.headers.get('accept-ranges'),etag:download.response.headers.get('etag'),redirectStatuses:download.redirects,finalHost:download.finalHost,timeToFirstByteMs:download.timeToFirstByteMs};
 try{
  assert.equal(download.response.status,200,'Full download must return 200');assert.equal(Number(full.contentLength),record.bytes,'Full Content-Length differs from metadata');assert.ok(download.response.body,'Full download body missing');
  for await(const chunk of download.response.body){
   const data=Buffer.from(chunk.buffer,chunk.byteOffset,chunk.byteLength),chunkStart=bytes,chunkEnd=bytes+data.length;
   hash.update(data);
   for(const sample of samples){const from=Math.max(chunkStart,sample.start),to=Math.min(chunkEnd,sample.end+1);if(to>from){data.copy(sample.expected,from-sample.start,from-chunkStart,to-chunkStart);sample.copied+=to-from;}}
   bytes=chunkEnd;chunkCount++;
  }
 }finally{download.close();}
 const sha256=hash.digest('hex'),fullDownloadMs=Math.round(performance.now()-started);
 assert.equal(bytes,record.bytes,'Full byte count differs from metadata');assert.equal(sha256,record.expectedSha256,'Full original SHA-256 mismatch');
 const ranges=[];
 for(const sample of samples){
  assert.equal(sample.copied,length,'Full download sample incomplete');const began=performance.now(),part=await request(record.audioUrl,{Range:`bytes=${sample.start}-${sample.end}`,'Accept-Encoding':'identity'});
  try{
   const contentRange=part.response.headers.get('content-range'),contentLength=part.response.headers.get('content-length');
   assert.equal(part.response.status,206,'Range request must return 206');assert.equal(contentRange,`bytes ${sample.start}-${sample.end}/${record.bytes}`,'Range bounds differ from request');assert.equal(Number(contentLength),length,'Range Content-Length mismatch');
   const actual=Buffer.from(await part.response.arrayBuffer());assert.equal(actual.length,length,'Incomplete Range response');assert.deepEqual(actual,sample.expected,'Range bytes differ from the complete original');
   ranges.push({position:sample.position,start:sample.start,end:sample.end,status:part.response.status,contentRange,contentLength:Number(contentLength),byteCount:actual.length,sha256:createHash('sha256').update(actual).digest('hex'),matchesFullOriginal:true,elapsedMs:Math.round(performance.now()-began),redirectStatuses:part.redirects});
  }finally{part.close();}
 }
 return {...record,bytesMiB:Number((bytes/1024/1024).toFixed(2)),full:{...full,contentLength:Number(full.contentLength),byteCount:bytes,sha256,metadataHashMatches:true,complete:true,chunkCount,elapsedMs:fullDownloadMs,averageMiBPerSecond:Number((bytes/1024/1024/(fullDownloadMs/1000)).toFixed(2))},ranges,passed:true};
}
await mkdir('output',{recursive:true});
const startedAt=new Date().toISOString(),records=await catalog(),results=[];
assert.ok(records.length,'No active originals available');
console.log(JSON.stringify({event:'catalog',recordings:records.length,totalBytes:records.reduce((sum,r)=>sum+r.bytes,0)}));
async function save(){await writeFile(OUTPUT,JSON.stringify({schemaVersion:1,startedAt,updatedAt:new Date().toISOString(),origin:ORIGIN.origin,scope:'Anonymous stable API GET, complete byte/hash and beginning/middle/end Range verification. No audio analysis or transcription.',signedStorageUrlsRetained:false,audioRetained:false,requestTimeoutMs:REQUEST_TIMEOUT_MS,totalRecordings:records.length,completedRecordings:results.length,totalBytes:results.filter(r=>r.passed).reduce((n,r)=>n+r.bytes,0),allPassed:results.length===records.length&&results.every(r=>r.passed),results},null,2));}
for(const record of records){
 try{const result=await verify(record);results.push(result);console.log(JSON.stringify({event:'verified',recordingId:record.recordingId,bytes:result.bytes,fullDownloadMs:result.full.elapsedMs,hashMatches:true,rangeStatuses:result.ranges.map(r=>r.status)}));}
 catch(error){results.push({...record,passed:false,error:safeError(error)});console.log(JSON.stringify({event:'failed',recordingId:record.recordingId,error:safeError(error)}));}
 await save();
}
console.log(JSON.stringify({event:'complete',allPassed:results.every(r=>r.passed),recordings:results.length,output:OUTPUT}));
if(!results.every(r=>r.passed))process.exitCode=1;
