import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { withMeetings } from "../server/meetings/storage.js";

// Only called inside the temporary meeting_test_* schema by test-meetings-db.ts.
export async function checkArchive(origin:string, id:string) {
  assert.match(process.env.MEETINGS_TEST_SCHEMA ?? "",/^meeting_test_[a-z0-9_]+$/);
  const get = (path:string) => fetch(new URL(path,origin));
  const json = async(path:string) => {const response=await get(path);assert.equal(response.status,200,`${path}: ${await response.clone().text()}`);return response.json() as Promise<any>;};
  const post = (path:string,body:unknown) => fetch(origin+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const page1=await json("/api/v1/meetings?limit=1");
  const baseline = page1.total;
  assert.equal(page1.items.length,1);assert.ok(baseline>=3);
  assert.equal(page1.items[0].meeting_id,id);assert.equal(page1.items[0].recordings[0].transcript_url,null);
  const collected=[...page1.items];let next=page1.next_url;
  const added=randomUUID();
  await withMeetings(async repo=>{await repo.prepare({id:added,title:"목록 읽는 도중 추가",meetingDate:null,originalName:"late.wav",byteSize:44},"local");await repo.finish(added);});
  while(next){const url=new URL(next);url.searchParams.set('limit','100');const page=await json(url.href);collected.push(...page.items);next=page.next_url;}
  assert.equal(collected.length,baseline);assert.equal(new Set(collected.map(item=>item.meeting_id)).size,baseline);assert.ok(!collected.some(item=>item.meeting_id===added));
  assert.equal((await post("/api/v1/meetings",{})).status,405);
  assert.equal((await get("/api/v1/meetings?limit=-1")).status,400);
  assert.equal((await get("/api/v1/meetings?cursor=garbage")).status,400);
  assert.equal((await get(`/api/v1/recordings/${id}/transcript`)).status,409);
  const input={id:randomUUID(),baseVersion:0,text:"검증용 원문: 첫 발언\r\n\r\n두 번째 발언 😀\n\n세 번째 발언"};
  const saved=await post(`/api/meetings/${id}/transcripts`,input);assert.equal(saved.status,201);assert.equal((await saved.json()).version,1);
  assert.equal((await post(`/api/meetings/${id}/transcripts`,input)).status,200);
  assert.equal((await post(`/api/meetings/${id}/transcripts`,{...input,id:randomUUID()})).status,200);
  const [v2a,v2b]=await Promise.all([post(`/api/meetings/${id}/transcripts`,{id:randomUUID(),baseVersion:1,text:"두 번째 버전 A"}),post(`/api/meetings/${id}/transcripts`,{id:randomUUID(),baseVersion:1,text:"두 번째 버전 B"})]);
  assert.deepEqual([v2a.status,v2b.status].sort(),[201,409]);
  const first=await json(`/api/v1/recordings/${id}/transcript?version=1&limit=1`),segments=[...first.segments];next=first.next_url;
  while(next){const page=await json(next);assert.equal(page.version,1);segments.push(...page.segments);next=page.next_url;}
  assert.equal(segments.length,3);assert.ok(segments.every(segment=>segment.speaker===null&&segment.start_ms===null));
  assert.equal(await (await get(`/api/v1/recordings/${id}/transcript?version=1&format=txt`)).text(),input.text);
  const md=await (await get(`/api/v1/recordings/${id}/transcript?version=1&format=md`)).text();assert.match(md,/transcript\/1\/seg_3/);assert.match(md,/시각 미지정/);
  assert.equal((await json(`/api/v1/meetings/${id}`)).recordings[0].transcript_version,1);
  const audio=await fetch(`${origin}/api/v1/recordings/${id}/audio?download=true`,{headers:{Range:"bytes=0-43"}});assert.equal(audio.status,206);assert.equal((await audio.arrayBuffer()).byteLength,44);
  await withMeetings(async repo=>{
    await repo.sql.unsafe(`CREATE TABLE cap_flows(id int PRIMARY KEY,slug text,title text,date text,end_date text,category text,layout text,insight text,updated_at bigint); CREATE TABLE cap_nodes(flow_id int,node_key text,kind text,in_label text,text text,ref text,ref_blue text,table_data text,pos int); CREATE TABLE cap_edges(flow_id int,from_key text,to_key text); CREATE TABLE cap_settings(key text PRIMARY KEY,value text,updated_at bigint)`);
    await repo.sql.unsafe(`INSERT INTO cap_flows VALUES(1,'test-flow','테스트 경제사','2000',NULL,'경제','timeline','{"text":"연구 인사이트"}',1000)`);
    await repo.sql.unsafe(`INSERT INTO cap_nodes VALUES(1,'node-1','text','원인','본문 보존','근거 링크','추가 설명','{"rows":[["표 수치",123]]}',1)`);
    const settings=[['insight_overview_v2',JSON.stringify({cards:[{id:'card-1',title:'테스트 인사이트',text:'질문과 근거',images:[{src:'data:image/png;base64,aGVsbG8='}]}]})],['international_event:event-1',JSON.stringify({title:'테스트 국제 사건',blocks:[{type:'html',html:'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=='}]})],['comparison_insight:note-1',JSON.stringify({title:'테스트 비교 노트',text:'비교 관측'})],['private-secret-key','must-never-export']];
    for(const [key,value] of settings)await repo.sql.unsafe(`INSERT INTO cap_settings VALUES($1,$2,1000)`,[key,value]);
  });
  const research=await json('/api/v1/research?limit=1'),all=[...research.items];next=research.next_url;
  while(next){const page=await json(next);all.push(...page.items);next=page.next_url;}
  assert.ok(['flow:test-flow','meta:card-1','intl:event-1','note:note-1'].every(id=>all.some(item=>item.resource_id===id)));
  assert.ok(!JSON.stringify(all).includes('private-secret-key'));
  const selected=all.filter(item=>['flow','meta','intl','note','weekly'].includes(item.kind)).filter((item,index,array)=>array.findIndex(prior=>prior.kind===item.kind)===index);
  const query=new URLSearchParams({documents:JSON.stringify(selected.map(({resource_id,version}:any)=>({resource_id,version})))});
  const bundled=await json('/api/v1/research/batch?'+query);assert.equal(bundled.items.length,selected.length);
  for(let i=0;i<selected.length;i++)assert.deepEqual(bundled.items[i],await json(selected[i].api_url));
  const badBatch=new URLSearchParams({documents:JSON.stringify([{resource_id:'flow:test-flow',version:1}])});assert.equal((await get('/api/v1/research/batch?'+badBatch)).status,409);
  assert.equal((await get('/api/v1/research/batch?documents=invalid')).status,400);
  await withMeetings(repo=>repo.sql.unsafe(`INSERT INTO cap_settings VALUES('comparison_insight:null-tombstone','null',1000)`));
  assert.ok(!(await json('/api/v1/research?limit=100')).items.some((item:any)=>item.resource_id.includes('null-tombstone')));
  const flow=await json('/api/v1/research/flow%3Atest-flow?version=1000');assert.match(flow.text,/본문 보존/);assert.match(flow.text,/123/);
  assert.equal((await get('/api/v1/research/flow%3Atest-flow?version=1')).status,409);
  const intl=await json('/api/v1/research/intl%3Aevent-1');assert.equal(intl.attachments.length,1);
  const attachment=await get(intl.attachments[0].url);assert.match(attachment.headers.get('content-type')??'',/text\/plain/);assert.match(attachment.headers.get('content-security-policy')??'',/sandbox/);assert.match(await attachment.text(),/<script>/);
  const bad=Buffer.from(JSON.stringify(['__proto__'])).toString('base64url');assert.equal((await get(`/api/v1/research/intl%3Aevent-1/attachment?path=${bad}`)).status,404);
  const publicResponse=await get('/api/v1/research');assert.equal(publicResponse.headers.get('access-control-allow-origin'),'*');assert.match(publicResponse.headers.get('x-robots-tag')??'',/noindex/);
  const stale=research.next_url;await withMeetings(repo=>repo.sql.unsafe(`UPDATE cap_flows SET updated_at=1001 WHERE id=1`));assert.equal((await get(stale)).status,409);
  const large=JSON.stringify({title:'큰 자료 검증',text:'한'.repeat(600000)});
  await withMeetings(repo=>repo.sql.unsafe(`INSERT INTO cap_settings VALUES('comparison_insight:large-fixture',$1,1000)`,[large]));
  const largeQuery=new URLSearchParams({documents:JSON.stringify([{resource_id:'note:large-fixture',version:1000}])});
  assert.equal((await get('/api/v1/research/batch?'+largeQuery)).status,413);
  assert.equal((await json('/api/v1/research/note%3Alarge-fixture?version=1000')).content.text.length,600000);
  console.log('PASS: public API full cursor walk + snapshot + exact byte range + immutable transcript versions/conflicts + complete transcript pages + research allowlist/attachments + changed-revision rejection');
}
