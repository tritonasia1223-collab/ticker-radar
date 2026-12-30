// Real isolated Postgres regression for one-query, summary-only pagination.
import 'dotenv/config';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import postgres from 'postgres';
import {MeetingRepository} from '../server/meetings/storage.js';
import {meetingList} from '../server/meetings/catalog.js';

const schema='meeting_test_list_'+randomUUID().replaceAll('-','');
assert.match(schema,/^meeting_test_[a-z0-9_]+$/);
const client=postgres(process.env.DATABASE_URL!,{prepare:false,max:1,connect_timeout:10,onnotice:()=>{}});
let created=false,cases=0;
async function isolated<T>(work:(sql:postgres.TransactionSql)=>Promise<T>){
 return client.begin('isolation level repeatable read',async sql=>{
  await sql.unsafe(`SET LOCAL search_path TO "${schema}"`);
  return work(sql);
 }) as Promise<T>;
}
async function read(page:number,filters:Record<string,string>={}){
 return isolated(async sql=>{
  let calls=0;
  const counted=new Proxy(sql,{get(target,key){if(key==='unsafe')return (...args:Parameters<typeof sql.unsafe>)=>{calls++;return sql.unsafe(...args);};return Reflect.get(target,key);}});
  const result=await meetingList(counted,page,filters);
  assert.equal(calls,1,'Each list read must use exactly one SQL round trip');
  assert.equal(result.pageSize,15);
  assert.ok(result.items.length<=15);
  assert.ok(!JSON.stringify(result).includes('전문비공개표식'),'List must not return transcript bodies');
  cases++;
  return result;
 });
}
try{
 await client.unsafe(`CREATE SCHEMA "${schema}"`);created=true;
 await isolated(async sql=>{await new MeetingRepository(sql).initialize();});
 const empty=await read(999);
 assert.deepEqual({total:empty.total,totalPages:empty.totalPages,page:empty.page,items:empty.items},{total:0,totalPages:1,page:1,items:[]});
 const seed=Array.from({length:31},(_,i)=>({id:randomUUID(),title:`목록 검증 ${String(i+1).padStart(2,'0')}`,date:`2026-12-${String(i+1).padStart(2,'0')}`,at:new Date(Date.UTC(2026,11,30,0,0,Math.min(i,29))).toISOString(),name:`meeting-${i+1}.m4a`,path:`meetings/${randomUUID()}/fixture.m4a`}));
 const extra=randomUUID(),trash=randomUUID(),pending=randomUUID(),asset1=randomUUID(),asset2=randomUUID(),transcript=randomUUID(),queued=randomUUID();
 await isolated(async sql=>{
  await sql.unsafe(`INSERT INTO meeting_meetings(id,title,meeting_date,uploaded_at,recording_order)
   SELECT id,title,date,at,jsonb_build_array(id::text) FROM jsonb_to_recordset($1) x(id uuid,title text,date date,at timestamptz)`,[sql.json(seed)]);
  await sql.unsafe(`INSERT INTO meeting_recordings(id,title,meeting_date,original_name,byte_size,content_type,object_path,storage_mode,state,uploaded_at,meeting_id,upload_status)
   SELECT id,title,date,name,1644,'audio/mp4',path,'local','ready',at,id,'stored' FROM jsonb_to_recordset($1) x(id uuid,title text,date date,name text,path text,at timestamptz)`,[sql.json(seed)]);
  await sql.unsafe(`INSERT INTO meeting_assets(id,object_path,storage_mode,sha256,byte_size,duration_ms,content_type,format,codec) VALUES
   ($1,'fixture/asset1','local',repeat('a',64),44,10000,'audio/mp4','m4a','aac'),
   ($2,'fixture/asset2','local',repeat('b',64),55,5000,'audio/mp4','m4a','aac')`,[asset1,asset2]);
  await sql.unsafe(`UPDATE meeting_recordings SET asset_id=$2 WHERE id=$1`,[seed[0].id,asset1]);
  await sql.unsafe(`INSERT INTO meeting_recordings(id,title,original_name,byte_size,content_type,object_path,storage_mode,state,uploaded_at,meeting_id,part_no,upload_status,asset_id)
   VALUES($1,'추가 파일','part-2.m4a',55,'audio/mp4','fixture/part-2','local','ready',$2,$3,2,'stored',$4)`,[extra,seed[0].at,seed[0].id,asset2]);
  await sql.unsafe(`INSERT INTO meeting_transcript_versions(id,recording_id,version,body,content_hash,review_status) VALUES($1,$2,1,$3,repeat('c',64),'reviewed')`,[transcript,seed[0].id,'전문비공개표식'.repeat(1000)+' 독립키워드']);
  await sql.unsafe(`INSERT INTO meeting_transcript_segments(transcript_id,segment_id,seq,text) VALUES($1,'seg1',1,'전사 앞 구간'),($1,'seg2',2,'전사 검색 독립키워드 인용문')`,[transcript]);
  await sql.unsafe(`UPDATE meeting_recordings SET active_transcript_version=1 WHERE id=$1`,[seed[0].id]);
  await sql.unsafe(`INSERT INTO meeting_jobs(id,request_id,type,meeting_id,recording_id,inputs,outputs,state,dedup_key)
   VALUES($1,$1,'auto_transcribe',$2,$2,'{}','{"blockedReason":"provider_not_configured"}','awaiting_configuration',$3)`,[queued,seed[1].id,'fixture:'+queued]);
  await sql.unsafe(`UPDATE meeting_meetings SET research_enabled=false WHERE id=$1`,[seed[2].id]);
  await sql.unsafe(`UPDATE meeting_meetings SET topics='["거시"]' WHERE id=$1`,[seed[3].id]);
  await sql.unsafe(`INSERT INTO meeting_meetings(id,title,deleted_at,recording_order)
   VALUES($1::uuid,'휴지통 검증',now(),jsonb_build_array(($1::uuid)::text)),($2::uuid,'업로드 전 검증',NULL,jsonb_build_array(($2::uuid)::text))`,[trash,pending]);
  await sql.unsafe(`INSERT INTO meeting_recordings(id,title,original_name,byte_size,content_type,object_path,storage_mode,state,meeting_id)
   VALUES($1,'휴지통 검증','trash.m4a',44,'audio/mp4','fixture/trash','local','ready',$1),
   ($2,'업로드 전 검증','pending.m4a',44,'audio/mp4','fixture/pending','local','pending',$2)`,[trash,pending]);
 });
 const expected=[...seed].sort((a,b)=>b.at.localeCompare(a.at)||b.id.localeCompare(a.id));
 for(const page of [1,2,3,999]){
  const value=await read(page),clamped=Math.min(page,3);
  assert.equal(value.total,31);assert.equal(value.totalPages,3);assert.equal(value.page,clamped);
  assert.deepEqual(value.items.map((r:any)=>r.id),expected.slice((clamped-1)*15,clamped*15).map(r=>r.id));
  assert.equal(value.items[0].uploadedAt,expected[(clamped-1)*15].at);
 }
 const searched=await read(999,{q:'독립키워드'}),summary=searched.items[0];
 assert.equal(searched.total,1);assert.equal(searched.page,1);assert.equal(summary.id,seed[0].id);
 assert.equal(summary.fileCount,2);assert.equal(summary.byteSize,99);assert.equal(summary.durationMs,15000);
 assert.equal(summary.transcriptCount,1);assert.equal(summary.reviewedCount,1);assert.equal(summary.match.segmentId,'seg2');
 assert.deepEqual(summary.recordings.map((r:any)=>({id:r.id,part:r.partNo,duration:r.durationMs,bytes:r.byteSize})),[{id:seed[0].id,part:1,duration:10000,bytes:44},{id:extra,part:2,duration:5000,bytes:55}]);
 assert.equal(summary.recordings[0].transcriptionStatus,'ready');
 const noMatch=await read(2,{q:'存在しない%_検索'});assert.equal(noMatch.total,0);assert.equal(noMatch.page,1);assert.deepEqual(noMatch.items,[]);
 const ready=await read(1,{transcript:'ready'});assert.equal(ready.total,1);assert.equal(ready.items[0].id,seed[0].id);
 const review=await read(1,{review:'reviewed'});assert.equal(review.total,1);assert.equal(review.items[0].id,seed[0].id);
 const job=await read(1,{transcript:'queued'});assert.equal(job.total,1);assert.equal(job.items[0].id,seed[1].id);assert.equal(job.items[0].recordings[0].transcriptionBlockedReason,'provider_not_configured');
 const topic=await read(1,{topic:'거시'});assert.equal(topic.total,1);assert.equal(topic.items[0].id,seed[3].id);
 const date=await read(1,{from:'2026-12-04',to:'2026-12-04'});assert.equal(date.total,1);assert.equal(date.items[0].id,seed[3].id);
 const excluded=await read(1,{research:'no'});assert.equal(excluded.total,1);assert.equal(excluded.items[0].id,seed[2].id);
 const removed=await read(1,{trash:'true'});assert.equal(removed.total,1);assert.equal(removed.items[0].id,trash);
 console.log(`PASS: ${cases} isolated one-query list cases; 15/15/1 pages, clamping, empty/search/filter/group summaries; no transcript bodies`);
}finally{
 if(created)await client.unsafe(`DROP SCHEMA "${schema}" CASCADE`);
 await client.end({timeout:5});
}
