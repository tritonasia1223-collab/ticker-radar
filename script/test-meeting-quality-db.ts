// Actual isolated Postgres/FFmpeg/storage; provider HTTP is exclusively mocked.
import 'dotenv/config';
import assert from 'node:assert/strict';
import postgres from 'postgres';
import express from 'express';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {withMeetings} from '../server/meetings/storage.js';
import {enqueue} from '../server/meetings/jobs.js';
import {processNext} from '../server/meetings/processor.js';
import {workerDirectory,ffmpeg,runMedia,localObject} from '../server/meetings/media.js';
import {storeTranscript,fullTranscript} from '../server/archive/transcripts.js';
import {queueQuality,readQuality,previewRepair,queueRepair,acceptRepair,decideIssue} from '../server/meetings/quality.js';
import {meetingList,publicMeetingPage} from '../server/meetings/catalog.js';
import {queueSemantic,semanticPreview} from '../server/meetings/semantic.js';
import {exportBackup,restoreBackup} from '../server/meetings/backup.js';
import {QUALITY_ALGORITHM} from '../shared/meeting-quality.js';
import {registerMeetingRoutes} from '../server/meetings/routes.js';
import {registerArchiveRoutes} from '../server/archive/routes.js';
const schema='meeting_test_quality_'+randomUUID().replaceAll('-',''),restoredSchema=schema+'_restore',db=postgres(process.env.DATABASE_URL!,{prepare:false,max:1,onnotice:()=>{}}),temporary=await workerDirectory(randomUUID());
process.env.MEETINGS_TEST_SCHEMA=schema;process.env.MEETINGS_LOCAL_DIR=temporary.path;process.env.GEMINI_TOKEN='isolated-mock-key';process.env.MEETINGS_ADMIN_SECRET='isolated-quality-admin-secret-minimum-32-characters';process.env.NODE_ENV='test';delete process.env.BLOB_READ_WRITE_TOKEN;delete process.env.CLOVA_SPEECH_SECRET;delete process.env.CLOVA_SPEECH_INVOKE_URL;delete process.env.MEETING_WORKER_JOB_IDS;
const fetchActual=globalThis.fetch;let server:any,paid=0;
const seg=(id:string,start:number,end:number,text:string)=>({segment_id:id,seq:id==='before'?1:2,speaker:'조각 1 · 화자 A',start_ms:start,end_ms:end,text});
const json=(value:any,headers:any={})=>new Response(JSON.stringify(value),{status:200,headers:{'Content-Type':'application/json',...headers}});
try{
 await db.unsafe(`CREATE SCHEMA "${schema}"`);await withMeetings(repo=>repo.initialize());
 const id=randomUUID(),fixture=join(temporary.path,'fixture.wav');await runMedia(ffmpeg(),['-hide_banner','-nostdin','-f','lavfi','-i','anullsrc=r=8000:cl=mono','-t','180','-c:a','pcm_s16le','-y',fixture]);
 const fixtureBytes=(await stat(fixture)).size,record=await withMeetings(repo=>repo.prepare({id,title:'품질 검사 격리 회의',meetingDate:null,originalName:'fixture.wav',byteSize:fixtureBytes},'local'));await mkdir(dirname(localObject(record.objectPath)),{recursive:true});await writeFile(localObject(record.objectPath),await readFile(fixture));
 await withMeetings(repo=>enqueue(repo.sql,{requestId:id,type:'validate',recordingId:id,meetingId:id,dedupKey:'validate:'+id,inputs:{}}));assert.equal((await processNext('test-validate'))?.state,'succeeded');
 const source=(await withMeetings(repo=>repo.get(id)))!,segments=[seg('before',0,5000,'기존 앞말'),seg('after',65000,70000,'기존 뒷말')];
 await withMeetings(async repo=>{await storeTranscript(repo.sql,id,{id:randomUUID(),baseVersion:0,body:segments.map(s=>s.text).join('\n\n'),segments,source:'auto',provider:'gemini'});await repo.sql.unsafe('INSERT INTO meeting_vad_cache(asset_id,algorithm,source_sha256,result) VALUES($1,$2,$3,$4)',[source.assetId,QUALITY_ALGORITHM,source.sha256,repo.sql.json({configuration:{fixture:true},decodedDurationMs:180000,speechMs:30000,speech:[{start_ms:0,end_ms:5000},{start_ms:20000,end_ms:40000},{start_ms:65000,end_ms:70000}]})]);});
 const check=await withMeetings(repo=>queueQuality(repo.sql,id,1));process.env.MEETING_WORKER_JOB_IDS=check.job.id;assert.equal((await processNext('test-quality'))?.state,'succeeded');
 const quality=await withMeetings(repo=>readQuality(repo.sql,id,1));assert.equal(quality.quality_status,'missing_speech');assert.equal(quality.review_status,'unreviewed');assert.equal(quality.quality_check.missing_speech_count,1);
 const app=express();app.use(express.json());registerMeetingRoutes(app);registerArchiveRoutes(app);server=app.listen(0,'127.0.0.1');await new Promise<void>(ok=>server.once('listening',ok));const origin='http://127.0.0.1:'+server.address().port;
 const list=await withMeetings(repo=>meetingList(repo.sql,1));assert.equal(list.items[0].recordings[0].qualityStatus,'missing_speech');const catalog=await withMeetings(repo=>publicMeetingPage(repo.sql,{},25));assert.ok(catalog.items[0].recordings[0].quality_url);
 const get=await fetchActual(origin+`/api/v1/recordings/${id}/quality?version=1`);assert.equal(get.status,200);assert.equal((await get.json()).quality_issues.length,1);
 const preview=await withMeetings(repo=>previewRepair(repo.sql,id,1,{start_ms:20000,end_ms:40000}));assert.deepEqual([preview.window.start_ms,preview.window.end_ms],[5000,55000]);
 const input={requestId:randomUUID(),baseVersion:1,start_ms:20000,end_ms:40000,estimatedMaximumApiUsd:preview.estimatedMaximumApiUsd},repair=await withMeetings(repo=>queueRepair(repo.sql,id,input));assert.equal((await withMeetings(repo=>queueRepair(repo.sql,id,input))).job.id,repair.job.id);
 let cursor=0;const text='정부 적자가 개선됐다.',annotations=['정부','적자가','개선됐다.'].map((word,index)=>{const from=Buffer.from(text).indexOf(Buffer.from(word),cursor),to=from+Buffer.byteLength(word);cursor=to;return {type:'word_info',text:word,start_index:from,end_index:to,speaker:'spk:0',start_offset:[15,20,25][index]+'.000s',end_offset:[20,25,35][index]+'.000s'};});
 let adaptiveMode=false,adaptiveCalls=0,adaptiveJobId='';
 globalThis.fetch=async(input,options)=>{const url=new URL(String(input)),method=options?.method??'GET';if(url.hostname==='127.0.0.1')return fetchActual(input,options);assert.equal(url.hostname,'generativelanguage.googleapis.com');
  if(url.pathname==='/upload/v1beta/files')return url.search?json({file:{name:'files/mock-repair',uri:'https://generativelanguage.googleapis.com/v1beta/files/mock-repair',state:'ACTIVE'}}):json({},{'x-goog-upload-url':'https://generativelanguage.googleapis.com/upload/v1beta/files?upload_id=mock'});
  if(url.pathname==='/v1beta/interactions'&&method==='POST'){paid++;const request=JSON.parse(String(options?.body));assert.equal(request.generation_config.max_output_tokens,8192);
   if(adaptiveMode){adaptiveCalls++;assert.ok(adaptiveCalls<=3,'Adaptive retry exceeded approved limit');const [part]=await withMeetings(repo=>repo.sql.unsafe("SELECT * FROM meeting_job_parts WHERE job_id=$1 AND state='submitting' ORDER BY part_no LIMIT 1",[adaptiveJobId]));const offset=Number(part.offset_ms)/1000;
    const words=annotations.map((word,index)=>({...word,start_offset:([20,25,30][index]-offset).toFixed(3)+'s',end_offset:([25,30,40][index]-offset).toFixed(3)+'s'}));
    return json({id:'interactions/adaptive-'+adaptiveCalls,model:'gemini-transcribe-1',status:adaptiveCalls===1?'incomplete':'completed',steps:[{type:'model_output',content:[{type:'text',text,annotations:words}]}],usage:{total_input_tokens:1251,total_output_tokens:20}});
   }assert.equal(paid,1);return json({id:'interactions/mock-repair',model:'gemini-transcribe-1',status:'completed',steps:[{type:'model_output',content:[{type:'text',text,annotations}]}],usage:{total_input_tokens:1251,total_output_tokens:20}});}
  if(method==='DELETE')return json({});throw Error('Unexpected provider route');
 };
 process.env.MEETING_WORKER_JOB_IDS=repair.job.id;assert.equal((await processNext('test-repair'))?.state,'waiting');await withMeetings(repo=>repo.sql.unsafe('UPDATE meeting_jobs SET next_run=now() WHERE id=$1',[repair.job.id]));assert.equal((await processNext('test-assembly'))?.state,'succeeded');
 assert.equal(paid,1);assert.equal((await withMeetings(repo=>fullTranscript(repo.sql,id,null))).version,1);const candidate=await withMeetings(repo=>fullTranscript(repo.sql,id,2));assert.ok(candidate.body.includes(text));assert.equal(candidate.segments[0].segment_id,'before');assert.equal(candidate.segments.at(-1)!.segment_id,'after');
 const [candidateCheck]=await withMeetings(repo=>repo.sql.unsafe("SELECT id FROM meeting_jobs WHERE type='quality_check' AND inputs->>'version'='2'"));process.env.MEETING_WORKER_JOB_IDS=candidateCheck.id;assert.equal((await processNext('test-recheck'))?.state,'succeeded');const rechecked=await withMeetings(repo=>readQuality(repo.sql,id,2));assert.equal(rechecked.quality_check.missing_speech_count,0);assert.equal(rechecked.quality_status,'needs_review','The intentionally sparse mock text must remain flagged, even after acoustic coverage is restored');
 // A later independent edit outside the repair must survive acceptance.
 await withMeetings(repo=>storeTranscript(repo.sql,id,{id:randomUUID(),baseVersion:2,body:'독립 교정\n\n기존 뒷말',segments:[{...segments[0],text:'독립 교정'},segments[1]],source:'corrected',activate:true}));
 await assert.rejects(()=>withMeetings(repo=>acceptRepair(repo.sql,id,{requestId:randomUUID(),jobId:repair.job.id,currentVersion:1})),(error:any)=>error.publicCode==='TRANSCRIPT_CHANGED');
 const acceptance={requestId:randomUUID(),jobId:repair.job.id,currentVersion:3},accepted=await withMeetings(repo=>acceptRepair(repo.sql,id,acceptance));assert.equal(accepted.version,4);assert.deepEqual(await withMeetings(repo=>acceptRepair(repo.sql,id,acceptance)),accepted);
 const active=await withMeetings(repo=>fullTranscript(repo.sql,id,null));assert.equal(active.segments[0].text,'독립 교정');assert.ok(active.body.includes(text));assert.equal(active.review_status,'unreviewed');assert.equal((await withMeetings(repo=>fullTranscript(repo.sql,id,1))).body,'기존 앞말\n\n기존 뒷말');
 const issue=quality.quality_issues[0],decision={requestId:randomUUID(),issueId:issue.issue_id,revision:1,status:'normal' as const,reason:'격리 시험에서 정상 판정 경합 검증'};const decided=await withMeetings(repo=>decideIssue(repo.sql,id,decision));assert.deepEqual(await withMeetings(repo=>decideIssue(repo.sql,id,decision)),decided);await assert.rejects(()=>withMeetings(repo=>decideIssue(repo.sql,id,{...decision,requestId:randomUUID()})),(error:any)=>error.publicCode==='ISSUE_CHANGED');
 console.log('PASS: partial candidate, public quality API, VAD recheck, source preservation and concurrent-edit acceptance.');
 // A terminal incomplete response is archived once and subdivided; it is never
 // coerced to completed. The approved initial+two-request budget remains fixed.
 const adaptive=await withMeetings(repo=>queueRepair(repo.sql,id,{...input,requestId:randomUUID()}));adaptiveMode=true;adaptiveJobId=adaptive.job.id;process.env.MEETING_WORKER_JOB_IDS=adaptiveJobId;
 for(let step=0;step<5;step++){await withMeetings(repo=>repo.sql.unsafe("UPDATE meeting_jobs SET next_run=now() WHERE id=$1",[adaptiveJobId]));const result=await processNext('test-adaptive');assert.ok(result);assert.ok(!['failed','needs_attention'].includes(result.state),JSON.stringify(result));if(result.state==='succeeded')break;}
 const [adaptiveSaved]=await withMeetings(repo=>repo.sql.unsafe('SELECT * FROM meeting_jobs WHERE id=$1',[adaptiveJobId]));assert.equal(adaptiveSaved.state,'succeeded');assert.equal(adaptiveCalls,3);assert.equal(adaptiveSaved.outputs.providerRequests,3);
 const adaptiveParts=await withMeetings(repo=>repo.sql.unsafe('SELECT * FROM meeting_job_parts WHERE job_id=$1 ORDER BY part_no',[adaptiveJobId]));assert.equal(adaptiveParts.length,2);assert.equal(adaptiveParts[0].submission.previousAttempts.length,1);assert.equal(adaptiveParts[0].submission.previousAttempts[0].providerStatus,'incomplete');assert.ok(adaptiveParts[0].submission.previousAttempts[0].usage);assert.equal((await withMeetings(repo=>fullTranscript(repo.sql,id,adaptiveSaved.outputs.version))).body.replace(/\s/g,''),'기존앞말정부적자가개선됐다.기존뒷말');assert.equal((await withMeetings(repo=>fullTranscript(repo.sql,id,null))).version,4);

 const semanticEstimate=await withMeetings(repo=>semanticPreview(repo.sql,id,1));await assert.rejects(()=>withMeetings(repo=>queueSemantic(repo.sql,id,1,.000001)),(error:any)=>error.publicCode==='SEMANTIC_BUDGET_REQUIRED');
 const semantic=await withMeetings(repo=>queueSemantic(repo.sql,id,1,semanticEstimate.estimatedMaximumApiUsd));let semanticCalls=0;
 globalThis.fetch=async(input,options)=>{const url=String(input);if(url.includes(':countTokens'))return json({totalTokens:1000});if(url.includes(':generateContent')){semanticCalls++;const request=JSON.parse(String(options?.body));assert.ok(request.systemInstruction.parts[0].text.includes('14.'));assert.equal(request.generationConfig.maxOutputTokens,4096);return json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({issues:[{segment_id:'before',quote:'기존 앞말',category:'direction',reason:'격리 검증용 의심 항목, 실제 오류 주장 아님',context_segment_ids:['after']}]})}]}}],usageMetadata:{promptTokenCount:1000,candidatesTokenCount:100,totalTokenCount:1100}});}throw Error('Unexpected semantic provider request');};
 process.env.MEETING_WORKER_JOB_IDS=semantic.job.id;for(let n=0;n<3;n++){await withMeetings(repo=>repo.sql.unsafe('UPDATE meeting_jobs SET next_run=now() WHERE id=$1',[semantic.job.id]));const r=await processNext('test-semantic');assert.ok(r&&!['failed','needs_attention'].includes(r.state),JSON.stringify(r));if(r.state==='succeeded')break;}
 assert.equal(semanticCalls,1);const semanticQuality=await withMeetings(repo=>readQuality(repo.sql,id,1));assert.equal(semanticQuality.quality_check.semantic_checked,true);assert.equal(semanticQuality.quality_check.semantic_warning_count,1);assert.equal(semanticQuality.review_status,'unreviewed');assert.equal((await withMeetings(repo=>fullTranscript(repo.sql,id,1))).body,'기존 앞말\n\n기존 뒷말');
 const backup=await withMeetings(repo=>exportBackup(repo.sql,[id]));assert.ok(backup.backup.meetings[0].recordings[0].quality_archive.issues.length>=2);assert.ok(backup.backup.meetings[0].recordings[0].transcripts.some((v:any)=>v.provenance?.repair));

 await db.unsafe(`CREATE SCHEMA "${restoredSchema}"`);process.env.MEETINGS_TEST_SCHEMA=restoredSchema;await withMeetings(repo=>repo.initialize());await withMeetings(repo=>restoreBackup(repo.sql,backup,randomUUID()));const restored=await withMeetings(repo=>fullTranscript(repo.sql,id,1));assert.equal(restored.body,'기존 앞말\n\n기존 뒷말');const restoredQuality=await withMeetings(repo=>readQuality(repo.sql,id,1));assert.equal(restoredQuality.quality_status,'not_checked');assert.ok(restoredQuality.provenance.restoredQualityArchive.issues.length>=2);assert.equal(restoredQuality.provenance.requiresOriginalRevalidation,true);process.env.MEETINGS_TEST_SCHEMA=schema;
 console.log('PASS: semantic budget refusal, actual system principles, raw/usage checkpoint, grounded flags, unchanged transcript and human review, quality/provenance backup. All provider HTTP mocked.');
 console.log('PASS: acoustic findings + public API + scoped partial ASR + raw/cost checkpoint + inactive immutable candidate + VAD recheck + stale/conflict handling + acceptance preserving independent corrections + v1 IDs/body + human review separation. All provider HTTP mocked.');
}finally{globalThis.fetch=fetchActual;if(server)await new Promise<void>(ok=>server.close(ok));await db.unsafe(`DROP SCHEMA IF EXISTS "${restoredSchema}" CASCADE`);await db.unsafe(`DROP SCHEMA "${schema}" CASCADE`);await db.end({timeout:5});await temporary.close();}
