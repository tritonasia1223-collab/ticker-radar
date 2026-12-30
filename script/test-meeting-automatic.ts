import 'dotenv/config';
import assert from 'node:assert/strict';
import postgres from 'postgres';
import express from 'express';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {withMeetings} from '../server/meetings/storage.js';
import {enqueue} from '../server/meetings/jobs.js';
import {processNext} from '../server/meetings/processor.js';
import {requestAutomaticSpeech,sweepAutomaticSpeech,batchSpeech,saveSpeechPolicy,speechPolicy} from '../server/meetings/automatic.js';
import {fullTranscript,storeTranscript} from '../server/archive/transcripts.js';
import {readMeeting} from '../server/meetings/workflow.js';
import {meetingList,publicMeetingDetail} from '../server/meetings/catalog.js';
import {registerMeetingRoutes} from '../server/meetings/routes.js';
import {callbackSignature} from '../server/meetings/providers.js';
import {localObject,workerDirectory} from '../server/meetings/media.js';
const schema='meeting_test_auto_'+randomUUID().replaceAll('-','');assert.match(schema,/^meeting_test_[a-z0-9_]+$/);
const database=postgres(process.env.DATABASE_URL!,{prepare:false,max:1,onnotice:()=>{}}),root=await workerDirectory(randomUUID());
process.env.MEETINGS_TEST_SCHEMA=schema;process.env.MEETINGS_LOCAL_DIR=root.path;process.env.MEETINGS_ADMIN_SECRET='isolated-automatic-transcription-key';process.env.NODE_ENV='test';delete process.env.BLOB_READ_WRITE_TOKEN;delete process.env.CLOVA_SPEECH_SECRET;delete process.env.CLOVA_SPEECH_INVOKE_URL;
const actualFetch=globalThis.fetch;let server:ReturnType<express.Express['listen']>|undefined,calls=0;
try{
 await database.unsafe(`CREATE SCHEMA "${schema}"`);await withMeetings(repo=>repo.initialize());
 const wav=Buffer.alloc(1644);wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(1600,40);
 const ids=[randomUUID(),randomUUID()];for(const id of ids){const r=await withMeetings(repo=>repo.prepare({id,title:'격리 자동 전사 시험',meetingDate:null,originalName:'sample.wav',byteSize:wav.length},'local'));await mkdir(dirname(localObject(r.objectPath)),{recursive:true});await writeFile(localObject(r.objectPath),wav);await withMeetings(repo=>enqueue(repo.sql,{requestId:id,type:'validate',recordingId:id,meetingId:id,dedupKey:'validate:'+id,inputs:{recordingId:id}}));assert.equal((await processNext('validation-test'))?.state,'succeeded');}
 await withMeetings(async repo=>{await repo.finish(ids[1]);await requestAutomaticSpeech(repo.sql,ids[1]);});
 let auto=await withMeetings(repo=>repo.sql.unsafe(`SELECT * FROM meeting_jobs WHERE type='auto_transcribe' ORDER BY created_at`));assert.equal(auto.length,2);assert.ok(auto.every(j=>j.state==='awaiting_configuration'));
 const blocked=await withMeetings(repo=>publicMeetingDetail(repo.sql,ids[0]));assert.equal(blocked.recordings[0].transcription_status,'queued');assert.equal(blocked.recordings[0].transcription_blocked_reason,'provider_not_configured');assert.equal(blocked.recordings[0].transcript_version,null);assert.equal(blocked.recordings[0].transcript_url,null);
 const batchId=randomUUID(),batchInput={id:batchId,force:false};const batch=await withMeetings(repo=>batchSpeech(repo.sql,batchInput,false));assert.equal(batch.total,2);assert.deepEqual(await withMeetings(repo=>batchSpeech(repo.sql,batchInput,false)),batch);assert.equal((await withMeetings(repo=>repo.sql.unsafe(`SELECT * FROM meeting_jobs WHERE type='transcribe'`))).length,0);
 const policy=await withMeetings(repo=>speechPolicy(repo.sql));await withMeetings(repo=>saveSpeechPolicy(repo.sql,{...policy,enabled:false}));assert.equal((await withMeetings(repo=>requestAutomaticSpeech(repo.sql,ids[0]))).status,'automatic_disabled');const manualWhileDisabled=await withMeetings(repo=>batchSpeech(repo.sql,{id:randomUUID(),force:false},false));assert.equal(manualWhileDisabled.items.length,2);console.log('PASS: missing credentials durable; policy affects new requests only; batch request retry idempotent');
 const app=express();app.use(express.json());registerMeetingRoutes(app);server=app.listen(0,'127.0.0.1');await new Promise<void>(ok=>server!.once('listening',ok));const addr=server.address();assert.ok(addr&&typeof addr==='object');process.env.ARCHIVE_PUBLIC_ORIGIN='http://127.0.0.1:'+addr.port;
 process.env.CLOVA_SPEECH_SECRET='isolated-fake-provider-key';process.env.CLOVA_SPEECH_INVOKE_URL='https://isolated.clovaspeech-gw.ncloud.com/test';
 globalThis.fetch=async(input,options)=>{const url=String(input);if(url.startsWith(process.env.CLOVA_SPEECH_INVOKE_URL!)){calls++;assert.ok(url.endsWith('/recognizer/url'));const body=JSON.parse(String(options?.body));assert.ok(ids.some(id=>body.url.endsWith('/api/v1/recordings/'+id+'/audio')));assert.equal(body.language,'enko');assert.equal(body.fullText,true);assert.equal(body.diarization.enable,true);assert.equal(body.wordAlignment,true);assert.equal(body.sed.enable,false);assert.ok(body.boostings[0].words.includes('MBS'));return new Response(JSON.stringify({result:'SUCCEEDED',token:'isolated-provider-token'}),{status:200,headers:{'Content-Type':'application/json'}});}return actualFetch(input,options);};
 await withMeetings(repo=>sweepAutomaticSpeech(repo.sql,true));
 let submitted:any=null;for(let i=0;i<3;i++){const result=await processNext('orchestrator-test');if(result?.type==='transcribe')submitted=result;}
 let paid=await withMeetings(repo=>repo.sql.unsafe(`SELECT * FROM meeting_jobs WHERE type='transcribe'`));assert.equal(paid.length,1,'same bytes must create only one paid child');
 assert.equal(submitted?.type,'transcribe');assert.equal(calls,1);
 const running=await withMeetings(repo=>readMeeting(repo.sql,paid[0].meeting_id));assert.equal(running.recordings[0].transcriptionStatus,'running');const list=await withMeetings(repo=>meetingList(repo.sql,1,{transcript:'running'}));assert.ok(list.total>=1);assert.equal(list.items[0].recordings[0].transcriptionStatus,'running');
 const raw={result:'COMPLETED',text:'유로달러와 MBS의 금리를 확인한다.\n반론과 근거도 모두 보존한다.',segments:[{start:0,end:40,text:'유로달러와 MBS의 금리를 확인한다.',diarization:{label:'A'}},{start:50,end:90,text:'반론과 근거도 모두 보존한다.',diarization:{label:'B'}}]};
 const callback=await actualFetch(process.env.ARCHIVE_PUBLIC_ORIGIN+'/api/meetings/stt/callback/'+paid[0].id+'/1?sig='+callbackSignature(paid[0].id,1),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(raw)});assert.equal(callback.status,200);
 for(let i=0;i<20;i++){await withMeetings(repo=>repo.sql.unsafe(`UPDATE meeting_jobs SET next_run=now() WHERE id=(SELECT id FROM meeting_jobs WHERE state='waiting' ORDER BY next_run,created_at LIMIT 1)`));const result=await processNext('completion-test');if(!result)break;}
 assert.equal(calls,1,'reuse must not call speech provider again');
 for(const id of ids){const full=await withMeetings(repo=>fullTranscript(repo.sql,id,null));assert.equal(full.body,raw.text);assert.equal(full.segments.length,2);assert.equal(full.segments[0].start_ms,0);assert.equal(full.segments[1].speaker,'화자 B');const publicRecord=(await withMeetings(repo=>publicMeetingDetail(repo.sql,id))).recordings[0];assert.equal(publicRecord.transcription_status,'ready');assert.ok(publicRecord.transcript_version);assert.ok(publicRecord.transcript_url?.includes('version=1'));}
 // A crashed submit must demand confirmation and be recoverable after that explicit check.
 auto=await withMeetings(repo=>repo.sql.unsafe(`SELECT * FROM meeting_jobs WHERE type='auto_transcribe' ORDER BY created_at`));const parent=auto[0];paid=await withMeetings(repo=>repo.sql.unsafe(`SELECT * FROM meeting_jobs WHERE type='transcribe'`));await withMeetings(async repo=>{await repo.sql.unsafe(`UPDATE meeting_jobs SET state='needs_attention' WHERE id=ANY($1::uuid[])`,[repo.sql.array([parent.id,paid[0].id],2950)]);await repo.sql.unsafe(`UPDATE meeting_jobs SET outputs=$2 WHERE id=$1`,[parent.id,repo.sql.json({childJobId:paid[0].id,childState:'needs_attention'})]);await repo.sql.unsafe(`UPDATE meeting_job_parts SET state='submitting',request_token=NULL WHERE job_id=$1`,[paid[0].id]);});
 const retryUrl=process.env.ARCHIVE_PUBLIC_ORIGIN+'/api/meetings/jobs/'+parent.id+'/retry',headers={'Content-Type':'application/json','X-Meeting-Admin':process.env.MEETINGS_ADMIN_SECRET!};assert.equal((await actualFetch(retryUrl,{method:'POST',headers,body:'{}'})).status,409);assert.equal((await actualFetch(retryUrl,{method:'POST',headers,body:JSON.stringify({confirmedNoProviderJob:true})})).status,200);const [part]=await withMeetings(repo=>repo.sql.unsafe(`SELECT state FROM meeting_job_parts WHERE job_id=$1`,[paid[0].id]));assert.equal(part.state,'queued');
 console.log('PASS: validation → durable config wait → batch idempotency → one paid full-source submission → signed callback → exact full body/timed speakers → duplicate reuse; crash retry confirmation');
}finally{globalThis.fetch=actualFetch;if(server)await new Promise<void>(ok=>server!.close(()=>ok()));await database.unsafe(`DROP SCHEMA "${schema}" CASCADE`);await database.end();await root.close();}
