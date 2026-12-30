// Isolated metadata/version regression; no audio, OpenAI or Gemini HTTP calls.
import 'dotenv/config';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import postgres from 'postgres';
import {withMeetings} from '../server/meetings/storage.js';
import {speechPolicy} from '../server/meetings/automatic.js';
import {storeTranscript} from '../server/archive/transcripts.js';
import {GEMINI_BATCH_RECORDING_IDS,planGeminiBatch,enqueueGeminiBatchItem} from './meeting-gemini-batch.js';
import {planOpenAIBatch,enqueueOpenAIBatchItem,validateOpenAIBatchManifest,assertOpenAIBatchSources} from './meeting-openai-batch.js';

const schema='meeting_test_openaibatch_'+randomUUID().replaceAll('-','');assert.match(schema,/^meeting_test_[a-z0-9_]+$/);
const client=postgres(process.env.DATABASE_URL!,{prepare:false,max:1,connect_timeout:10,onnotice:()=>{}});let created=false;
const segment=(text:string)=>({segment_id:'seg_1',seq:1,speaker:null,start_ms:null,end_ms:null,text});
try{
 await client.unsafe(`CREATE SCHEMA "${schema}"`);created=true;process.env.MEETINGS_TEST_SCHEMA=schema;await withMeetings(repo=>repo.initialize());
 await withMeetings(async repo=>{for(const [index,id] of GEMINI_BATCH_RECORDING_IDS.entries()){
  const asset=randomUUID(),hash=createHash('sha256').update('isolated-openai-'+id).digest('hex');
  await repo.sql.unsafe(`INSERT INTO meeting_assets(id,object_path,storage_mode,sha256,byte_size,duration_ms,content_type,format,codec) VALUES($1,$2,'local',$3,1644,$4,'audio/wav','wav','pcm_s16le')`,[asset,'meetings/'+id+'/sample.wav',hash,(index+1)*100000]);
  await repo.sql.unsafe(`INSERT INTO meeting_meetings(id,title,recording_order) VALUES($1,$2,$3)`,[id,'격리 OpenAI 비교 시험 '+index,repo.sql.json([id])]);
  await repo.sql.unsafe(`INSERT INTO meeting_recordings(id,title,original_name,byte_size,content_type,object_path,storage_mode,state,meeting_id,asset_id,audio_status,upload_status,uploaded_at) VALUES($1,$2,'sample.wav',1644,'audio/wav',$3,'local','ready',$1,$4,'available','stored',now())`,[id,'격리 OpenAI 비교 시험 '+index,'meetings/'+id+'/sample.wav',asset]);
 }});
 const automationBefore=await withMeetings(repo=>speechPolicy(repo.sql)),gemini=await withMeetings(repo=>planGeminiBatch(repo.sql));
 await assert.rejects(()=>withMeetings(repo=>planOpenAIBatch(repo.sql,gemini)),(e:any)=>e.publicCode==='GEMINI_BATCH_NOT_COMPLETED');
 for(const item of gemini.items){const job=await withMeetings(repo=>enqueueGeminiBatchItem(repo.sql,item));item.jobId=job.id;item.state=job.state;}
 await assert.rejects(()=>withMeetings(repo=>planOpenAIBatch(repo.sql,gemini)),(e:any)=>e.publicCode==='GEMINI_BATCH_NOT_COMPLETED');
 await withMeetings(async repo=>{for(const item of gemini.items){
  const body='Gemini 원문 '+item.recordingId,saved=await storeTranscript(repo.sql,item.recordingId,{id:item.jobId!,baseVersion:0,body,segments:[segment(body)],source:'auto',provider:'gemini',model:'gemini-transcribe-1',activate:false});
  await repo.sql.unsafe(`UPDATE meeting_jobs SET state='succeeded',outputs=$2 WHERE id=$1`,[item.jobId,repo.sql.json({version:saved.version})]);
  const half=Math.floor(item.durationMs/2);
  for(let p=1;p<=2;p++)await repo.sql.unsafe(`INSERT INTO meeting_job_parts(job_id,part_no,offset_ms,duration_ms,state,submission,result) VALUES($1,$2,$3,$4,'succeeded',$5,$6)`,[item.jobId,p,p===1?0:half,p===1?half:item.durationMs-half,repo.sql.json({chunk:{sha256:createHash('sha256').update(item.recordingId+':'+p).digest('hex'),byteSize:100+p}}),repo.sql.json({body,segments:[segment(body)]})]);
 }});
 const correctedId=GEMINI_BATCH_RECORDING_IDS[1];await withMeetings(repo=>storeTranscript(repo.sql,correctedId,{id:randomUUID(),baseVersion:1,body:'사용자 교정본',segments:[segment('사용자 교정본')],source:'corrected',activate:true}));
 const comparison=await withMeetings(repo=>planOpenAIBatch(repo.sql,gemini));
 assert.equal(comparison.provider,'openai');assert.equal(comparison.futureAutomaticTranscription,false);assert.equal(comparison.model,'gpt-transcribe');assert.equal(comparison.items.find(i=>i.recordingId===correctedId)!.activeVersionBefore,2);
 for(const item of comparison.items){assert.equal(item.geminiVersion,1);assert.deepEqual(item.inputs.boostWords,gemini.items.find(g=>g.recordingId===item.recordingId)!.inputs.boostWords);assert.equal(item.inputs.activate,false);assert.equal(item.sourceParts.length,2);}
 let [count]=await withMeetings(repo=>repo.sql.unsafe(`SELECT count(*)::int AS n FROM meeting_jobs WHERE inputs->>'provider'='openai'`));assert.equal(count.n,0,'Planning created paid comparison jobs');
 await assert.rejects(()=>withMeetings(repo=>enqueueOpenAIBatchItem(repo.sql,{...comparison.items[0],sha256:'0'.repeat(64)})),(e:any)=>e.publicCode==='BATCH_SOURCE_CHANGED');
 await withMeetings(repo=>repo.sql.unsafe(`UPDATE meeting_jobs SET state='failed' WHERE id=$1`,[comparison.items[0].geminiJobId]));
 await assert.rejects(()=>withMeetings(repo=>enqueueOpenAIBatchItem(repo.sql,comparison.items[0])),(e:any)=>e.publicCode==='GEMINI_BATCH_NOT_COMPLETED');
 await withMeetings(repo=>repo.sql.unsafe(`UPDATE meeting_jobs SET state='succeeded' WHERE id=$1`,[comparison.items[0].geminiJobId]));
 // The accepted Gemini job is the authority, even if the local manifest kept
 // its original hints. Reject both planning and enqueue before any OpenAI job.
 const changedGemini=comparison.items[0],geminiInputs=(await withMeetings(repo=>repo.sql.unsafe(`SELECT inputs FROM meeting_jobs WHERE id=$1`,[changedGemini.geminiJobId])))[0].inputs;
 await withMeetings(repo=>repo.sql.unsafe(`UPDATE meeting_jobs SET inputs=$2 WHERE id=$1`,[changedGemini.geminiJobId,repo.sql.json({...geminiInputs,boostWords:['변경된 Gemini 전문용어']})]));
 await assert.rejects(()=>withMeetings(repo=>planOpenAIBatch(repo.sql,gemini)),(e:any)=>e.publicCode==='OPENAI_BASELINE_MISMATCH');
 await assert.rejects(()=>withMeetings(repo=>enqueueOpenAIBatchItem(repo.sql,changedGemini)),(e:any)=>e.publicCode==='OPENAI_BASELINE_MISMATCH');
 [count]=await withMeetings(repo=>repo.sql.unsafe(`SELECT count(*)::int AS n FROM meeting_jobs WHERE inputs->>'provider'='openai'`));assert.equal(count.n,0,'Changed actual Gemini hints created paid comparison jobs');
 await withMeetings(repo=>repo.sql.unsafe(`UPDATE meeting_jobs SET inputs=$2 WHERE id=$1`,[changedGemini.geminiJobId,repo.sql.json(geminiInputs)]));
 const jobs=await withMeetings(async repo=>{const jobs=[];for(const item of comparison.items)jobs.push(await enqueueOpenAIBatchItem(repo.sql,item));return jobs;});
 const replay=await withMeetings(async repo=>{const jobs=[];for(const item of comparison.items)jobs.push(await enqueueOpenAIBatchItem(repo.sql,item));return jobs;});assert.deepEqual(replay.map(j=>j.id),jobs.map(j=>j.id));
 await assert.rejects(()=>withMeetings(repo=>enqueueOpenAIBatchItem(repo.sql,{...comparison.items[0],inputs:{...comparison.items[0].inputs,boostWords:['다른 기준']}})),(e:any)=>e.publicCode==='OPENAI_BASELINE_MISMATCH');
 for(const [index,item] of comparison.items.entries()){item.jobId=jobs[index].id;item.state=jobs[index].state;}
 const savedReplay=await withMeetings(async repo=>{const jobs=[];for(const item of comparison.items)jobs.push(await enqueueOpenAIBatchItem(repo.sql,item));return jobs;});assert.deepEqual(savedReplay.map(j=>j.id),jobs.map(j=>j.id));
 [count]=await withMeetings(repo=>repo.sql.unsafe(`SELECT count(*)::int AS n FROM meeting_jobs WHERE inputs->>'provider'='openai'`));assert.equal(count.n,5);
 // Simulated worker saves comparison versions with the same inactive contract.
 await withMeetings(async repo=>{for(const item of comparison.items){const text='OpenAI 비교본 '+item.recordingId,saved=await storeTranscript(repo.sql,item.recordingId,{id:item.jobId!,baseVersion:item.activeVersionBefore,body:text,segments:[segment(text)],source:'auto',provider:'openai',model:'gpt-transcribe',activate:item.inputs.activate});assert.equal(saved.active,false);const [active]=await repo.sql.unsafe(`SELECT active_transcript_version FROM meeting_recordings WHERE id=$1`,[item.recordingId]);assert.equal(active.active_transcript_version,item.activeVersionBefore);}});
 assert.deepEqual(await withMeetings(repo=>speechPolicy(repo.sql)),automationBefore);
 assertOpenAIBatchSources(comparison,await withMeetings(repo=>planOpenAIBatch(repo.sql,gemini)));
 const broken=structuredClone(comparison);broken.items[0].sourceParts[0].offsetMs=1;assert.throws(()=>validateOpenAIBatchManifest(broken));
 console.log('PASS: OpenAI exact-five comparison waits for every Gemini completion, keeps identical finance/chunk baseline, rejects changed source/baseline, deduplicates jobs, and preserves Gemini/corrected active versions and future-upload policy. No provider calls.');
}finally{delete process.env.MEETINGS_TEST_SCHEMA;if(created)await client.unsafe(`DROP SCHEMA "${schema}" CASCADE`);await client.end({timeout:5});}
