import 'dotenv/config';
import assert from 'node:assert/strict';
import postgres from 'postgres';
import {randomUUID} from 'node:crypto';
import {eq} from 'drizzle-orm';
import {integer,jsonb,pgSchema} from 'drizzle-orm/pg-core';
import {configureServerlessDatabase,db,requestDatabaseClient,withDatabaseRequest} from '../server/storage.js';
import {withMeetings} from '../server/meetings/storage.js';

const schema=`meeting_test_request_${Date.now()}_${randomUUID().slice(0,8)}`;
assert.match(schema,/^meeting_test_[a-z0-9_]+$/);
const admin=postgres(process.env.DATABASE_URL!,{prepare:false,max:1,connect_timeout:10,onnotice:()=>{}});
const jsonTable=pgSchema(schema).table('ownership_json',{id:integer('id').primaryKey(),payload:jsonb('payload').notNull()});
const documents=[{probe:'객체',nested:{n:1},items:['x',null]},[{id:'회의'},2],null,'문자열',false,42];
let created=false;
try{
 await admin.unsafe(`CREATE SCHEMA "${schema}"`);created=true;
 await admin.unsafe(`CREATE TABLE "${schema}".ownership_probe(id int PRIMARY KEY)`);
 await admin.unsafe(`CREATE TABLE "${schema}".ownership_json(id int PRIMARY KEY,payload jsonb NOT NULL)`);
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
  await withMeetings(async repo=>{
   // Exercise unsafe and tagged queries plus the json/array helper contracts.
   const params=documents.flatMap((doc,index)=>[index+1,repo.sql.json(doc)]);
   await repo.sql.unsafe(`INSERT INTO ownership_json(id,payload) VALUES ${documents.map((_,index)=>`($${index*2+1},$${index*2+2})`).join(',')}`,params);
   const rows=await repo.sql.unsafe(`SELECT payload FROM ownership_json ORDER BY id`);
   assert.deepEqual(rows.map(row=>row.payload),documents,'Borrowed raw JSON values were altered or double-encoded');
   const [tagged]=await repo.sql`SELECT ${repo.sql.json(documents[0])}::jsonb AS value,${repo.sql.array([1,2],23)}::integer[] AS ids`;
   assert.deepEqual(tagged.value,documents[0]);assert.deepEqual(tagged.ids,[1,2]);
   const [nullValue]=await repo.sql.unsafe(`SELECT jsonb_typeof(payload) AS kind,payload IS NULL AS sql_null FROM ownership_json WHERE id=3`);
   assert.equal(nullValue.kind,'null');assert.equal(nullValue.sql_null,false);
  });
  // Drizzle must retain its existing encoding on the same client after raw use.
  const ormDocument={probe:'Drizzle',nested:{active:true},items:[1,'한글']};
  await db.insert(jsonTable).values({id:100,payload:ormDocument});
  const [ormRow]=await db.select().from(jsonTable).where(eq(jsonTable.id,100));
  assert.deepEqual(ormRow.payload,ormDocument,'Raw adapter changed Drizzle JSON semantics');
  await withMeetings(async repo=>{const [row]=await repo.sql.unsafe(`SELECT payload FROM ownership_json WHERE id=100`);assert.deepEqual(row.payload,ormDocument);});
  await assert.rejects(()=>withMeetings(async repo=>{await repo.sql.unsafe(`INSERT INTO ownership_probe VALUES(2)`);await repo.sql.unsafe(`INSERT INTO ownership_json VALUES(999,$1)`,[repo.sql.json({rollback:true})]);throw new Error('rollback probe');}),/rollback probe/);
  const counts=await Promise.all([0,1].map(()=>withMeetings(repo=>repo.sql.unsafe(`SELECT count(*)::int AS n FROM ownership_probe`))));
  assert.ok(counts.every(rows=>rows[0].n===1),'Rollback or concurrent transaction ownership failed');
  const [rolledBack]=await withMeetings(repo=>repo.sql.unsafe(`SELECT count(*)::int AS n FROM ownership_json WHERE id=999`));assert.equal(rolledBack.n,0);
  await borrowed.unsafe('SELECT 1'); // A repository must not close the invocation-owned connection.
  return borrowed;
 });
 assert.equal(requestDatabaseClient(),null);
 await assert.rejects(()=>first.unsafe('SELECT 1'),(error:any)=>error.code==='CONNECTION_ENDED');
 await withDatabaseRequest(async()=>{
  assert.ok(requestDatabaseClient());assert.notEqual(requestDatabaseClient(),first,'A later invocation reused the earlier socket');
  const [row]=await withMeetings(repo=>repo.sql.unsafe(`SELECT count(*)::int AS n FROM ownership_probe`));assert.equal(row.n,1);
  const [snapshot]=await withMeetings(repo=>repo.sql.unsafe(`SELECT jsonb_agg(payload ORDER BY id) AS body FROM ownership_json WHERE id<100`));assert.deepEqual(snapshot.body,documents);
 });
 const [standalone]=await withMeetings(async repo=>{
  const [roundtrip]=await repo.sql.unsafe(`SELECT $1::jsonb AS object,$2::jsonb AS array,$3::jsonb AS null_value`,[repo.sql.json(documents[0]),repo.sql.json(documents[1]),repo.sql.json(null)]);
  assert.deepEqual(roundtrip,{object:documents[0],array:documents[1],null_value:null},'Standalone postgres.js JSON behavior changed');
  return repo.sql.unsafe(`SELECT count(*)::int AS n FROM ownership_probe`);
 });assert.equal(standalone.n,1);
 assert.equal(requestDatabaseClient(),null);
 console.log('PASS: borrowed raw JSON object/array/null/scalars, tagged SQL/array helpers, snapshot insert/read, mixed Drizzle encoding, rollback, concurrent calls, teardown/new requests and standalone ownership remain correct.');
}finally{
 delete process.env.MEETINGS_TEST_SCHEMA;
 if(created)await admin.unsafe(`DROP SCHEMA "${schema}" CASCADE`);
 await admin.end({timeout:5});
}
