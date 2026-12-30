import 'dotenv/config';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import postgres from 'postgres';
import {MeetingRepository} from '../server/meetings/storage.js';
import {claimJob,enqueue} from '../server/meetings/jobs.js';
const schema='meeting_test_gemini_claim_'+randomUUID().replaceAll('-','');
assert.match(schema,/^meeting_test_[a-z0-9_]+$/);
const client=postgres(process.env.DATABASE_URL!,{prepare:false,max:1,onnotice:()=>{}});
const original={token:process.env.GEMINI_TOKEN,apiKey:process.env.GEMINI_API_KEY,openai:process.env.OPENAI_API_KEY,scope:process.env.MEETING_WORKER_JOB_IDS};
const run=<T>(work:(sql:postgres.TransactionSql)=>Promise<T>)=>client.begin(async sql=>{await sql.unsafe(`SET LOCAL search_path TO "${schema}"`);return work(sql);}) as Promise<T>;
let created=false;
try{
 await client.unsafe(`CREATE SCHEMA "${schema}"`);created=true;
 await run(sql=>new MeetingRepository(sql).initialize());
 const gemini=await run(sql=>enqueue(sql,{requestId:randomUUID(),type:'transcribe',dedupKey:'gemini-test',inputs:{provider:'gemini'}}));
 const openai=await run(sql=>enqueue(sql,{requestId:randomUUID(),type:'transcribe',dedupKey:'openai-test',inputs:{provider:'openai'}}));
 const validate=await run(sql=>enqueue(sql,{requestId:randomUUID(),type:'validate',dedupKey:'validate-test',inputs:{}}));
 delete process.env.GEMINI_TOKEN;delete process.env.GEMINI_API_KEY;delete process.env.OPENAI_API_KEY;delete process.env.MEETING_WORKER_JOB_IDS;
 assert.equal((await run(sql=>claimJob(sql,'keyless-worker')))?.id,validate.id);
 assert.equal(await run(sql=>claimJob(sql,'keyless-worker')),null,'Keyless scheduled worker claimed a transcription request');
 process.env.OPENAI_API_KEY='[SENSITIVE]';
 assert.equal(await run(sql=>claimJob(sql,'placeholder-worker')),null,'Placeholder key allowed a transcription claim');
 process.env.GEMINI_TOKEN='isolated-test-gemini-key-not-real';
 process.env.MEETING_WORKER_JOB_IDS=validate.id;
 assert.equal(await run(sql=>claimJob(sql,'scoped-worker')),null,'Scoped worker claimed another job');
 process.env.MEETING_WORKER_JOB_IDS=gemini.id;
 assert.equal((await run(sql=>claimJob(sql,'scoped-worker')))?.id,gemini.id);
 process.env.MEETING_WORKER_JOB_IDS=openai.id;
 assert.equal(await run(sql=>claimJob(sql,'gemini-only-worker')),null,'Gemini-only worker claimed OpenAI');
 process.env.OPENAI_API_KEY='isolated-test-openai-key-not-real';
 assert.equal((await run(sql=>claimJob(sql,'openai-worker')))?.id,openai.id);
 process.env.MEETING_WORKER_JOB_IDS='invalid';
 await assert.rejects(()=>run(sql=>claimJob(sql,'invalid-scope')),/INVALID_MEETING_WORKER_JOB_SCOPE/);
 console.log('PASS: keyless and placeholder workers leave Gemini/OpenAI queued; scope prevents unrelated claims; configured workers claim only supported providers.');
}finally{
 for(const [name,value] of Object.entries({GEMINI_TOKEN:original.token,GEMINI_API_KEY:original.apiKey,OPENAI_API_KEY:original.openai,MEETING_WORKER_JOB_IDS:original.scope})){if(value===undefined)delete process.env[name];else process.env[name]=value;}
 if(created)await client.unsafe(`DROP SCHEMA "${schema}" CASCADE`);
 await client.end({timeout:5});
}
