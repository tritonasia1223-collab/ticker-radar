import 'dotenv/config';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import postgres from 'postgres';
import {withMeetings} from '../server/meetings/storage.js';
import {speechPolicy} from '../server/meetings/automatic.js';
import {GEMINI_BATCH_RECORDING_IDS,planGeminiBatch,enqueueGeminiBatchItem,validateGeminiBatchManifest,assertGeminiBatchSources} from './meeting-gemini-batch.js';

const schema='meeting_test_geminibatch_'+randomUUID().replaceAll('-','');assert.match(schema,/^meeting_test_[a-z0-9_]+$/);
const client=postgres(process.env.DATABASE_URL!,{prepare:false,max:1,connect_timeout:10,onnotice:()=>{}});let created=false;
try{
 await client.unsafe(`CREATE SCHEMA "${schema}"`);created=true;process.env.MEETINGS_TEST_SCHEMA=schema;
 await withMeetings(repo=>repo.initialize());
 await withMeetings(async repo=>{
  for(const [index,id] of GEMINI_BATCH_RECORDING_IDS.entries()){
   const asset=randomUUID(),hash=createHash('sha256').update('isolated-gemini-'+id).digest('hex');
   await repo.sql.unsafe(`INSERT INTO meeting_assets(id,object_path,storage_mode,sha256,byte_size,duration_ms,content_type,format,codec) VALUES($1,$2,'local',$3,1644,$4,'audio/wav','wav','pcm_s16le')`,[asset,'meetings/'+id+'/sample.wav',hash,(index+1)*100000]);
   await repo.sql.unsafe(`INSERT INTO meeting_meetings(id,title,recording_order) VALUES($1,$2,$3)`,[id,'격리 Gemini 일괄 시험 '+index,repo.sql.json([id])]);
   await repo.sql.unsafe(`INSERT INTO meeting_recordings(id,title,original_name,byte_size,content_type,object_path,storage_mode,state,meeting_id,asset_id,audio_status,upload_status,uploaded_at) VALUES($1,$2,'sample.wav',1644,'audio/wav',$3,'local','ready',$1,$4,'available','stored',now())`,[id,'격리 Gemini 일괄 시험 '+index,'meetings/'+id+'/sample.wav',asset]);
  }
 });
 const before=await withMeetings(repo=>speechPolicy(repo.sql));
 const manifest=await withMeetings(repo=>planGeminiBatch(repo.sql));
 assert.deepEqual([...manifest.recordingIds].sort(),[...GEMINI_BATCH_RECORDING_IDS].sort());assert.equal(manifest.futureAutomaticTranscription,false);
 assert.ok(manifest.items.every(i=>i.inputs.provider==='gemini'&&i.inputs.boostWords.includes('CAPEX')&&i.inputs.boostWords.includes('GPU')));
 let [count]=await withMeetings(repo=>repo.sql.unsafe(`SELECT count(*)::int AS n FROM meeting_jobs`));assert.equal(count.n,0,'Planning created jobs');
 await assert.rejects(()=>withMeetings(repo=>enqueueGeminiBatchItem(repo.sql,{...manifest.items[0],sha256:'0'.repeat(64)})),(error:any)=>error.publicCode==='BATCH_SOURCE_CHANGED');
 const jobs=await withMeetings(async repo=>{const jobs=[];for(const item of manifest.items)jobs.push(await enqueueGeminiBatchItem(repo.sql,item));return jobs;});
 assert.equal(jobs.length,5);assert.ok(jobs.every(j=>j.state==='queued'&&j.type==='transcribe'));
 const replay=await withMeetings(async repo=>{const jobs=[];for(const item of manifest.items)jobs.push(await enqueueGeminiBatchItem(repo.sql,item));return jobs;});
 assert.deepEqual(replay.map(j=>j.id),jobs.map(j=>j.id),'A replay without saved job IDs created extra paid jobs');
 for(const [index,item] of manifest.items.entries()){item.jobId=jobs[index].id;item.state=jobs[index].state;}
 const savedReplay=await withMeetings(async repo=>{const jobs=[];for(const item of manifest.items)jobs.push(await enqueueGeminiBatchItem(repo.sql,item));return jobs;});assert.deepEqual(savedReplay.map(j=>j.id),jobs.map(j=>j.id));
 [count]=await withMeetings(repo=>repo.sql.unsafe(`SELECT count(*)::int AS n FROM meeting_jobs`));assert.equal(count.n,5);
 const after=await withMeetings(repo=>speechPolicy(repo.sql));assert.deepEqual(after,before,'Existing-file batch changed future-upload automation');
 assertGeminiBatchSources(manifest,await withMeetings(repo=>planGeminiBatch(repo.sql)));
 assert.throws(()=>validateGeminiBatchManifest({...manifest,recordingIds:[...manifest.recordingIds.slice(1),randomUUID()]}));
 console.log('PASS: exact-five Gemini plan is read-only; source guard, five canonical paid jobs, replay/saved-ID idempotence, finance hints and unchanged future-upload policy. No provider requests.');
}finally{delete process.env.MEETINGS_TEST_SCHEMA;if(created)await client.unsafe(`DROP SCHEMA "${schema}" CASCADE`);await client.end({timeout:5});}
