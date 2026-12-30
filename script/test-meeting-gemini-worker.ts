// Actual isolated DB + FFmpeg + local files; all Google HTTP is mocked.
import 'dotenv/config';
import assert from 'node:assert/strict';
import postgres from 'postgres';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {withMeetings} from '../server/meetings/storage.js';
import {enqueue} from '../server/meetings/jobs.js';
import {processNext} from '../server/meetings/processor.js';
import {speechPolicy} from '../server/meetings/automatic.js';
import {fullTranscript} from '../server/archive/transcripts.js';
import {localObject,workerDirectory,runMedia,ffmpeg} from '../server/meetings/media.js';

const schema='meeting_test_geminiworker_'+randomUUID().replaceAll('-','');assert.match(schema,/^meeting_test_[a-z0-9_]+$/);
const database=postgres(process.env.DATABASE_URL!,{prepare:false,max:1,connect_timeout:10,onnotice:()=>{}}),temporary=await workerDirectory(randomUUID());
const originalFetch=globalThis.fetch;let created=false,paidCalls=0,uploads=0,polled=false,jobId='',sourceId='',activeFiles=new Set<string>();
process.env.MEETINGS_TEST_SCHEMA=schema;process.env.MEETINGS_LOCAL_DIR=temporary.path;process.env.NODE_ENV='test';
delete process.env.BLOB_READ_WRITE_TOKEN;delete process.env.CLOVA_SPEECH_SECRET;delete process.env.CLOVA_SPEECH_INVOKE_URL;
process.env.GEMINI_TOKEN='isolated-mocked-gemini-key';delete process.env.GEMINI_API_KEY;
delete process.env.MEETING_WORKER_JOB_IDS;
const body='금리, CAPEX.\n다음 발언 2026년.';
let cursor=0;
const annotations=['금리,','CAPEX.','다음','발언','2026년.'].map((text,index)=>{const bytes=Buffer.from(body,'utf8'),from=bytes.indexOf(Buffer.from(text),cursor),to=from+Buffer.byteLength(text);cursor=to;return {type:'word_info',text,speaker:index<2?'spk:0':'spk:1',start_offset:`${(index*.3+.1).toFixed(3)}s`,end_offset:`${(index*.3+.3).toFixed(3)}s`,start_index:from,end_index:to};});
const complete={id:'interactions/test-one',status:'completed',model:'gemini-transcribe-1',steps:[{type:'model_output',content:[{type:'text',text:body,annotations}]}],usage:{total_input_tokens:25,total_output_tokens:12,total_tokens:37}};
const silence={id:'interactions/test-two',status:'completed',model:'gemini-transcribe-1',steps:[{type:'model_output',content:[{type:'text',text:'',annotations:[]}]}],usage:{total_input_tokens:25,total_output_tokens:0,total_tokens:25}};
const json=(value:unknown,status=200,headers:Record<string,string>={})=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json',...headers}});
async function due(){await withMeetings(repo=>repo.sql.unsafe(`UPDATE meeting_jobs SET next_run=now() WHERE id=$1 AND state='waiting'`,[jobId]));}
try{
 await database.unsafe(`CREATE SCHEMA "${schema}"`);created=true;await withMeetings(repo=>repo.initialize());
 const automationBefore=await withMeetings(repo=>speechPolicy(repo.sql));
 // 610s of silence remains small on disk and forces two real FFmpeg chunks.
 const fixture=join(temporary.path,'fixture.wav');await runMedia(ffmpeg(),['-hide_banner','-nostdin','-f','lavfi','-i','anullsrc=r=8000:cl=mono','-t','610','-c:a','pcm_s16le','-y',fixture]);
 sourceId=randomUUID();const fixtureBytes=(await stat(fixture)).size,prepared=await withMeetings(repo=>repo.prepare({id:sourceId,title:'격리 Gemini 작업자 시험',meetingDate:null,originalName:'sample.wav',byteSize:fixtureBytes},'local'));
 await mkdir(dirname(localObject(prepared.objectPath)),{recursive:true});await writeFile(localObject(prepared.objectPath),await readFile(fixture));
 await withMeetings(repo=>enqueue(repo.sql,{requestId:sourceId,type:'validate',recordingId:sourceId,meetingId:sourceId,dedupKey:'validate:'+sourceId,inputs:{recordingId:sourceId}}));
 assert.equal((await processNext('gemini-validation'))?.state,'succeeded');
 const record=await withMeetings(repo=>repo.get(sourceId));assert.equal(record?.durationMs,610000);assert.ok(record?.assetId);
 const job=await withMeetings(repo=>enqueue(repo.sql,{requestId:randomUUID(),type:'transcribe',recordingId:sourceId,meetingId:sourceId,dedupKey:'speech:'+record!.assetId+':gemini',inputs:{provider:'gemini',assetId:record!.assetId,boostWords:['CAPEX','GPU','유로달러']}}));jobId=job.id;
 process.env.MEETING_WORKER_JOB_IDS=jobId;
 globalThis.fetch=async(input,options)=>{
  const url=new URL(String(input)),method=options?.method??'GET';
  assert.equal(url.hostname,'generativelanguage.googleapis.com','No real third-party HTTP is allowed in this test');
  if(url.pathname==='/upload/v1beta/files'&&method==='POST'&&!url.search){return json({},200,{'x-goog-upload-url':'https://generativelanguage.googleapis.com/upload/v1beta/files?upload_id=test'});}
  if(url.pathname==='/upload/v1beta/files'&&method==='POST'&&url.search){uploads++;const name='files/test-'+uploads;activeFiles.add(name);return json({file:{name,uri:'https://generativelanguage.googleapis.com/v1beta/'+name,mimeType:'audio/flac',state:'ACTIVE'}});}
  if(url.pathname==='/v1beta/interactions'&&method==='POST'){
   paidCalls++;assert.ok(paidCalls<=2,'A chunk was submitted twice');const request=JSON.parse(String(options?.body));assert.equal(request.model,'gemini-transcribe-1');assert.equal(request.generation_config.transcription_config.mode.type,'verbatim');assert.equal(request.generation_config.transcription_config.mode.diarization_mode,'speaker');assert.deepEqual(request.generation_config.transcription_config.mode.timestamp_granularities,['word']);assert.ok(request.generation_config.transcription_config.custom_vocabulary.includes('CAPEX'));
   const [checkpoint]=await withMeetings(repo=>repo.sql.unsafe(`SELECT state,submission FROM meeting_job_parts WHERE job_id=$1 AND part_no=$2`,[jobId,paidCalls]));assert.equal(checkpoint.state,'submitting');assert.equal(checkpoint.submission.geminiFile,'files/test-'+paidCalls,'Remote file ID was not checkpointed before paid submission');
   return json(paidCalls===1?complete:{id:'interactions/test-two',status:'in_progress',steps:[]});
  }
  if(url.pathname==='/v1beta/interactions/test-two'&&method==='GET'){
   polled=true;assert.ok(activeFiles.has('files/test-2'),'Async source upload was deleted before completion');return json(silence);
  }
  if(url.pathname.startsWith('/v1beta/files/')&&method==='DELETE'){
   const name=url.pathname.slice('/v1beta/'.length);if(!activeFiles.has(name))return json({},404);
   const part=Number(name.split('-').at(-1));if(part===2)assert.ok(polled,'Pending async upload was deleted before polling');
   const [checkpoint]=await withMeetings(repo=>repo.sql.unsafe(`SELECT state,result,submission FROM meeting_job_parts WHERE job_id=$1 AND part_no=$2`,[jobId,part]));assert.equal(checkpoint.state,'callback');assert.equal(checkpoint.result.status,'completed','Provider response must be durable before file cleanup');assert.equal(checkpoint.submission.geminiFile,name);
   activeFiles.delete(name);return json({});
  }
  throw Error('Unexpected mocked Google endpoint '+url.pathname);
 };
 for(let step=0;step<6;step++){await due();const result=await processNext('gemini-worker-integration');assert.ok(result);assert.ok(!['failed','needs_attention'].includes(result.state),JSON.stringify(result));if(result.state==='succeeded')break;}
 const [savedJob]=await withMeetings(repo=>repo.sql.unsafe(`SELECT * FROM meeting_jobs WHERE id=$1`,[jobId]));assert.equal(savedJob.state,'succeeded');assert.equal(paidCalls,2);assert.equal(uploads,2);assert.equal(activeFiles.size,0);assert.ok(polled);
 const parts=await withMeetings(repo=>repo.sql.unsafe(`SELECT * FROM meeting_job_parts WHERE job_id=$1 ORDER BY part_no`,[jobId]));assert.equal(parts.length,2);assert.ok(parts.every(p=>p.state==='succeeded'));assert.equal(Number(parts[0].offset_ms),0);assert.equal(Number(parts[0].duration_ms),Number(parts[1].offset_ms));assert.equal(Number(parts[1].offset_ms)+Number(parts[1].duration_ms),610000);
 assert.equal(parts[0].result.body,body);assert.equal(parts[1].result.body,'');assert.deepEqual(parts[1].result.segments,[]);
 for(const part of parts){assert.ok(part.submission.rawPath);const raw=JSON.parse(await readFile(localObject(part.submission.rawPath),'utf8'));assert.equal(raw.status,'completed');assert.ok(part.submission.usage);}
 const full=await withMeetings(repo=>fullTranscript(repo.sql,sourceId,null));assert.equal(full.body,body+'\n\n');assert.equal(full.segments.map(s=>s.text).join(''),body);assert.equal(full.segments.length,2);assert.ok(full.segments[0].speaker?.startsWith('조각 1 · '));assert.equal(full.version,1);
 assert.equal(await processNext('gemini-no-resubmit'),null);assert.equal(paidCalls,2);
 // Inject a malformed durable callback to prove a parsing failure cannot bill again.
 const malformed=structuredClone(complete);malformed.steps[0].content[0].annotations[0].start_offset='999999s';malformed.steps[0].content[0].annotations[0].end_offset='1000000s';
 await withMeetings(async repo=>{await repo.sql.unsafe(`UPDATE meeting_job_parts SET state='callback',result=$2 WHERE job_id=$1 AND part_no=1`,[jobId,repo.sql.json(malformed)]);await repo.sql.unsafe(`UPDATE meeting_jobs SET state='queued',next_run=now(),owner=NULL,lease_until=NULL WHERE id=$1`,[jobId]);});
 const failed=await processNext('gemini-durable-parser-failure');assert.equal(failed?.state,'failed');assert.equal(paidCalls,2);
 await withMeetings(async repo=>{await repo.sql.unsafe(`UPDATE meeting_job_parts SET result=$2 WHERE job_id=$1 AND part_no=1`,[jobId,repo.sql.json(complete)]);await repo.sql.unsafe(`UPDATE meeting_jobs SET state='queued',attempts=0,error_code=NULL,next_run=now(),owner=NULL,lease_until=NULL WHERE id=$1`,[jobId]);});
 assert.equal((await processNext('gemini-durable-parser-recovery'))?.state,'waiting');await due();assert.equal((await processNext('gemini-durable-finalize'))?.state,'succeeded');assert.equal(paidCalls,2);
 const [versionCount]=await withMeetings(repo=>repo.sql.unsafe(`SELECT count(*)::int AS n FROM meeting_transcript_versions WHERE recording_id=$1`,[sourceId]));assert.equal(versionCount.n,1,'Durable replay created duplicate transcript version');
 assert.deepEqual(await withMeetings(repo=>speechPolicy(repo.sql)),automationBefore);
 console.log('PASS: actual FFmpeg two-part validation → mocked Gemini upload/file checkpoint → one ASR per chunk → durable UTF-8 full text/timed speakers → async silent chunk completion → raw/usage persistence → callback parser failure/recovery without ASR resubmit or duplicate version; future policy unchanged.');
}finally{globalThis.fetch=originalFetch;delete process.env.MEETINGS_TEST_SCHEMA;delete process.env.MEETING_WORKER_JOB_IDS;if(created)await database.unsafe(`DROP SCHEMA "${schema}" CASCADE`);await database.end({timeout:5});await temporary.close();}
