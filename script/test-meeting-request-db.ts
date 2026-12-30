import 'dotenv/config';
import assert from 'node:assert/strict';
import postgres from 'postgres';
import {randomUUID} from 'node:crypto';
import {configureServerlessDatabase,requestDatabaseClient,withDatabaseRequest} from '../server/storage.js';
import {withMeetings} from '../server/meetings/storage.js';

const schema=`meeting_test_request_${Date.now()}_${randomUUID().slice(0,8)}`;
assert.match(schema,/^meeting_test_[a-z0-9_]+$/);
const admin=postgres(process.env.DATABASE_URL!,{prepare:false,max:1,connect_timeout:10,onnotice:()=>{}});
let created=false;
try{
 await admin.unsafe(`CREATE SCHEMA "${schema}"`);created=true;
 await admin.unsafe(`CREATE TABLE "${schema}".ownership_probe(id int PRIMARY KEY)`);
 process.env.MEETINGS_TEST_SCHEMA=schema;
 configureServerlessDatabase();
 assert.equal(requestDatabaseClient(),null);
 const first=await withDatabaseRequest(async()=>{
  const borrowed=requestDatabaseClient();assert.ok(borrowed);
  await withMeetings(async repo=>{
   const [isolation]=await repo.sql.unsafe(`SELECT current_schema() AS schema,current_setting('transaction_isolation') AS isolation`);
   assert.equal(isolation.schema,schema);assert.equal(isolation.isolation,'repeatable read');
   await repo.sql.unsafe(`INSERT INTO ownership_probe VALUES(1)`);
  });
  assert.equal(requestDatabaseClient(),borrowed);
  await assert.rejects(()=>withMeetings(async repo=>{await repo.sql.unsafe(`INSERT INTO ownership_probe VALUES(2)`);throw new Error('rollback probe');}),/rollback probe/);
  const counts=await Promise.all([0,1].map(()=>withMeetings(repo=>repo.sql.unsafe(`SELECT count(*)::int AS n FROM ownership_probe`))));
  assert.ok(counts.every(rows=>rows[0].n===1),'Rollback or concurrent transaction ownership failed');
  await borrowed.unsafe('SELECT 1'); // A repository must not close the invocation-owned connection.
  return borrowed;
 });
 assert.equal(requestDatabaseClient(),null);
 await assert.rejects(()=>first.unsafe('SELECT 1'),(error:any)=>error.code==='CONNECTION_ENDED');
 await withDatabaseRequest(async()=>{
  assert.ok(requestDatabaseClient());assert.notEqual(requestDatabaseClient(),first,'A later invocation reused the earlier socket');
  const [row]=await withMeetings(repo=>repo.sql.unsafe(`SELECT count(*)::int AS n FROM ownership_probe`));assert.equal(row.n,1);
 });
 const [standalone]=await withMeetings(repo=>repo.sql.unsafe(`SELECT count(*)::int AS n FROM ownership_probe`));assert.equal(standalone.n,1);
 assert.equal(requestDatabaseClient(),null);
 console.log('PASS: meeting transactions borrow only the active invocation connection; commit/rollback, concurrent calls, request teardown and standalone fallback remain correct.');
}finally{
 delete process.env.MEETINGS_TEST_SCHEMA;
 if(created)await admin.unsafe(`DROP SCHEMA "${schema}" CASCADE`);
 await admin.end({timeout:5});
}
