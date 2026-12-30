import "dotenv/config";
import assert from "node:assert/strict";
import {withMeetings} from "../server/meetings/storage.js";
import {researchCatalog,researchRaw,researchDocument} from "../server/archive/research.js";
// Read only. Never creates fixtures or updates existing research.
assert.equal(process.env.MEETINGS_TEST_SCHEMA,undefined);
const result=await withMeetings(async repo=>{
  const catalog=await researchCatalog(repo.sql),kinds:Record<string,number>={};let totalBytes=0,maxDocumentBytes=0,attachments=0;
  for(let start=0;start<catalog.items.length;start+=12){
    const documents=await Promise.all(catalog.items.slice(start,start+12).map(async meta=>({meta,doc:researchDocument(meta,await researchRaw(repo.sql,meta.resource_id))})));
    for(const {meta,doc} of documents){assert.ok(doc.title);const bytes=Buffer.byteLength(JSON.stringify(doc),'utf8');totalBytes+=bytes;maxDocumentBytes=Math.max(maxDocumentBytes,bytes);attachments+=doc.attachments.length;kinds[meta.kind]=(kinds[meta.kind]??0)+1;}
  }
  const [meetings]=await repo.sql.unsafe(`SELECT count(*)::int AS total FROM meeting_recordings WHERE state='ready'`);
  const [transcripts]=await repo.sql.unsafe(`SELECT count(*)::int AS total FROM meeting_transcript_versions`);
  return {readOnly:true,research:catalog.items.length,kinds,jsonBytes:totalBytes,maxDocumentBytes,attachments,meetings:Number(meetings.total),transcriptVersions:Number(transcripts.total)};
});
console.log(JSON.stringify(result));
