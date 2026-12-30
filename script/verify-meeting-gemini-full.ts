// Read-only verification of the explicitly selected five Gemini transcripts.
// No provider requests, audio downloads, queue mutations or schema changes.
import 'dotenv/config';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import postgres from 'postgres';

const origin=new URL(process.env.ARCHIVE_PUBLIC_ORIGIN||'https://ticker-radar-five.vercel.app');
assert.equal(origin.protocol,'https:');
const manifestPath=process.env.MEETING_GEMINI_MANIFEST||'output/meeting-gemini-batch.json';
const manifest=JSON.parse(await readFile(resolve(manifestPath),'utf8'));
const baseline=JSON.parse(await readFile('output/meeting-automatic-public-verification.json','utf8'));
assert.equal(manifest.provider,'gemini');assert.equal(manifest.futureAutomaticTranscription,false);
assert.equal(manifest.items.length,5);assert.equal(new Set(manifest.items.map((item:any)=>item.recordingId)).size,5);
assert.deepEqual([...manifest.recordingIds].sort(),baseline.recordings.map((r:any)=>r.recording_id).sort());
const directory=resolve('output/meeting-gemini-full');await mkdir(directory,{recursive:true});
const sha=(value:string)=>createHash('sha256').update(value,'utf8').digest('hex');
const literal=(value:string)=>value.replace(/\s+/gu,'');
const normalize=(s:any)=>({segment_id:s.segment_id,seq:s.seq,speaker:s.speaker,start_ms:s.start_ms,end_ms:s.end_ms,text:s.text});
const proofs:any[]=[],contents=new Map<string,{txt:string;segments:any[];version:number}>();
async function request(path:string){const url=new URL(path,origin);assert.equal(url.origin,origin.origin);const response=await fetch(url,{signal:AbortSignal.timeout(90000),cache:'no-store'});assert.equal(response.status,200,`Read API failed: ${url.pathname} (${response.status})`);return response;}
async function json(path:string){return (await request(path)).json();}
for(const item of manifest.items){
 const previous=baseline.recordings.find((r:any)=>r.recording_id===item.recordingId);assert.ok(previous);
 const detail=await json('/api/v1/meetings/'+item.meetingId),recording=detail.recordings.find((r:any)=>r.recording_id===item.recordingId);assert.ok(recording);
 assert.equal(recording.sha256,previous.sha256);assert.equal(recording.duration_ms,previous.duration_ms);assert.equal(recording.byte_size,previous.byte_size);assert.equal(recording.audio_status,'available');
 const versions=await json('/api/meetings/'+item.recordingId+'/transcripts');
 const candidates=versions.filter((v:any)=>v.provider==='gemini'&&v.model==='gemini-transcribe-1').sort((a:any,b:any)=>b.version-a.version);
 const chosen=candidates.find((v:any)=>v.active)??candidates[0];assert.ok(chosen,'No completed Gemini version for '+item.recordingId);assert.equal(chosen.reviewStatus,'unreviewed','Machine output must not be labelled human-reviewed');
 const version=Number(chosen.version),base='/api/v1/recordings/'+item.recordingId+'/transcript?version='+version;
 const txt=await(await request(base+'&format=txt')).text(),md=await(await request(base+'&format=md')).text(),full=await json(base+'&format=json&download=true');
 assert.equal(full.version,version);assert.equal(full.next_cursor,null);assert.equal(full.next_url,null);assert.ok(Array.isArray(full.segments)&&full.segments.length>0);assert.ok(txt.trim());assert.equal(full.body,txt,'Full JSON authoritative body differs from TXT');
 assert.equal(literal(txt),literal(full.segments.map((s:any)=>s.text).join('\n')),'TXT body and full JSON disagree beyond whitespace');
 const paged:any[]=[],seen=new Set<string>();let next:string|null=base+'&format=json&limit=500',pages=0;
 while(next){assert.ok(!seen.has(next),'Repeated transcript cursor');seen.add(next);const page=await json(next);assert.equal(page.version,version);assert.ok(page.segments.length<=500);paged.push(...page.segments);next=page.next_url;pages++;assert.ok(pages<=200,'Unbounded transcript pagination');}
 assert.deepEqual(paged.map(normalize),full.segments.map(normalize),'Paginated JSON omitted, duplicated or changed segments');
 let priorStart=-1,priorSeq=0;const gaps:any[]=[],timingRegressions:any[]=[],parts=new Set<number>(),speakers=new Set<string>(),timed:any[]=[],untimed:any[]=[];
 for(const s of full.segments){
  assert.equal(s.seq,priorSeq+1);assert.ok(typeof s.text==='string'&&s.text.trim());assert.equal(s.start_ms===null,s.end_ms===null);priorSeq=s.seq;
  if(s.start_ms===null)untimed.push(s);else{assert.ok(Number.isSafeInteger(s.start_ms)&&Number.isSafeInteger(s.end_ms));assert.ok(s.start_ms>=0&&s.end_ms>s.start_ms&&s.end_ms<=recording.duration_ms);if(s.start_ms<priorStart)timingRegressions.push({segmentId:s.segment_id,startMs:s.start_ms,priorStartMs:priorStart,regressionMs:priorStart-s.start_ms});priorStart=s.start_ms;timed.push(s);}
  const part=/^part(\d+)_/.exec(s.segment_id);assert.ok(part,'Missing original chunk identity');const partNo=Number(part[1]);parts.add(partNo);
  if(s.speaker!==null){assert.equal(typeof s.speaker,'string');assert.ok(s.speaker.trim());speakers.add(s.speaker);}
  const marker='| '+s.segment_id+'\n\n',position=md.indexOf(marker);assert.ok(position>=0,'Markdown is missing segment '+s.segment_id);assert.equal(md.indexOf(marker,position+marker.length),-1,'Markdown repeats segment '+s.segment_id);assert.equal(md.slice(position+marker.length,position+marker.length+s.text.length),s.text,'Markdown changed a segment');
  assert.ok(s.source_url?.includes('/transcript/'+version+'/'+s.segment_id));
 }
 assert.ok(timed.length>0,'No time-aligned speech segments');assert.ok(speakers.size>0,'No returned speaker labels');
 if(parts.size>1)for(const s of full.segments){if(s.speaker===null)continue;const partNo=Number(/^part(\d+)_/.exec(s.segment_id)![1]);assert.ok(s.speaker.startsWith('조각 '+partNo+' · '),'Cross-chunk speaker labels must retain independent scope');}
 for(let i=1;i<timed.length;i++){const a=timed[i-1],b=timed[i];if(b.start_ms-a.end_ms>30000)gaps.push({after:a.segment_id,before:b.segment_id,gapMs:b.start_ms-a.end_ms});}
 const filename=item.recordingId+'-v'+version;
 await writeFile(join(directory,filename+'.txt'),txt);await writeFile(join(directory,filename+'.md'),md);await writeFile(join(directory,filename+'.json'),JSON.stringify(full,null,2));
 const proof={recordingId:item.recordingId,meetingId:detail.meeting_id,title:detail.title,originalName:recording.original_name,durationMs:recording.duration_ms,sha256:recording.sha256,byteSize:recording.byte_size,jobId:item.jobId,version,active:!!chosen.active,reviewStatus:chosen.reviewStatus,provider:'gemini',model:'gemini-transcribe-1',characters:txt.length,segmentCount:full.segments.length,timedSegmentCount:timed.length,untimedSegmentCount:untimed.length,untimedCharacters:untimed.reduce((n,s)=>n+s.text.length,0),unlabelledTimedSegments:timed.filter(s=>s.speaker===null).length,pages,speakerScopes:speakers.size,partsWithText:parts.size,firstSpeechMs:Math.min(...timed.map(s=>s.start_ms)),lastSpeechMs:Math.max(...timed.map(s=>s.end_ms)),gapsOver30Seconds:gaps,timingRegressions,timingRegressionsRequireListeningReview:true,firstAndLastSpeechAreNotCoverageProof:true,textSha256:sha(txt),markdownSha256:sha(md),fullJsonSha256:sha(JSON.stringify(full)),urls:{txt:origin.origin+base+'&format=txt',markdown:origin.origin+base+'&format=md',json:origin.origin+base+'&format=json&download=true',source:recording.audio_url}};
 proofs.push(proof);contents.set(item.recordingId,{txt,segments:full.segments,version});
 console.log(JSON.stringify({event:'public_transcript_verified',recordingId:item.recordingId,version,characters:txt.length,segments:full.segments.length,pages}));
}
let databaseProof:any=null;
if(process.argv.includes('--db')){
 assert.ok(process.env.DATABASE_URL,'DATABASE_URL required for --db');
 const sql=postgres(process.env.DATABASE_URL,{prepare:false,max:1,connect_timeout:10,onnotice:()=>{}});
 try{databaseProof=await sql.begin('isolation level repeatable read',async tx=>{
  await tx.unsafe('SET TRANSACTION READ ONLY');
  const [automation]=await tx.unsafe('SELECT version,doc FROM meeting_automation_settings WHERE id=1');
  const expected=manifest.automationBefore;assert.ok(expected,'Missing automation baseline');
  assert.deepEqual({version:Number(automation.version),enabled:automation.doc.enabled,provider:automation.doc.provider,boostWords:automation.doc.boostWords},{version:Number(expected.version),enabled:expected.enabled,provider:expected.provider,boostWords:expected.boostWords},'Future automatic policy changed before user quality approval');
  const jobs=[];
  for(const item of manifest.items){
   assert.ok(item.jobId,'Missing Gemini job ID');const [job]=await tx.unsafe('SELECT id,type,state,recording_id,inputs,outputs FROM meeting_jobs WHERE id=$1',[item.jobId]);assert.ok(job);assert.equal(job.type,'transcribe');assert.equal(job.inputs.provider,'gemini');assert.equal(job.recording_id,item.recordingId);assert.equal(job.state,'succeeded');
   const saved=contents.get(item.recordingId)!;assert.equal(Number(job.outputs.version),saved.version);
   const parts=await tx.unsafe('SELECT part_no,offset_ms::float8 AS offset_ms,duration_ms::float8 AS duration_ms,state,result,submission FROM meeting_job_parts WHERE job_id=$1 ORDER BY part_no',[job.id]);assert.ok(parts.length>0);
   let end=0;const joined:string[]=[],segments:any[]=[],usage:any[]=[];
   for(const p of parts){assert.equal(p.part_no,joined.length+1);assert.equal(p.state,'succeeded');assert.equal(p.offset_ms,end,'Audio chunks omitted or overlapped original time');assert.ok(p.duration_ms>0&&p.duration_ms<=900000,'Gemini diarization chunk exceeds 15 minutes');end=p.offset_ms+p.duration_ms;assert.equal(typeof p.result.body,'string');assert.ok(Array.isArray(p.result.segments));
    for(const s of p.result.segments){assert.ok(s.segment_id.startsWith('part'+p.part_no+'_'));if(s.start_ms!==null)assert.ok(s.start_ms>=p.offset_ms&&s.end_ms<=end,'Segment crossed its original chunk bounds');}
    joined.push(p.result.body);segments.push(...p.result.segments);assert.ok(p.submission?.rawPath,'Missing durable provider response');if(p.submission.usage)usage.push(p.submission.usage);
   }
   assert.equal(end,item.durationMs,'Not all original audio time was submitted');assert.equal(joined.join('\n\n'),saved.txt,'Persisted chunk bodies and public TXT differ');
   assert.deepEqual(segments.map((s:any,index:number)=>({...normalize(s),seq:index+1})),saved.segments.map(normalize),'Chunk segments and public full JSON differ');
   const validUsage=(u:any)=>u&&Number.isFinite(u.total_input_tokens)&&Number.isFinite(u.total_output_tokens);
   const successfulUsageComplete=usage.length===parts.length&&usage.every(validUsage);
   const successfulInputTokens=successfulUsageComplete?usage.reduce((n,u)=>n+u.total_input_tokens,0):null,successfulOutputTokens=successfulUsageComplete?usage.reduce((n,u)=>n+u.total_output_tokens,0):null;
   const priorAttempts:any[]=[],seenAttempts=new Set<string>(),finalRawPaths=new Set(parts.map(p=>p.submission?.rawPath).filter(Boolean));
   for(const p of parts)for(const [index,attempt] of (p.submission?.previousAttempts??[]).entries()){
    const rawPath=attempt.rawPath??attempt.submission?.rawPath,interactionId=attempt.interactionId??attempt.result?.id??attempt.raw?.id;
    const identity=interactionId?'interaction:'+interactionId:rawPath?'raw:'+rawPath:'part:'+p.part_no+':attempt:'+index;
    if(seenAttempts.has(identity)||rawPath&&finalRawPaths.has(rawPath))continue;seenAttempts.add(identity);
    const previousUsage=attempt.usage??attempt.submission?.usage??attempt.result?.usage??attempt.raw?.usage??null;
    priorAttempts.push({partNo:p.part_no,providerStatus:attempt.providerStatus??attempt.status??attempt.result?.status??attempt.raw?.status??null,reason:attempt.reason??null,usage:previousUsage,usageValid:!!validUsage(previousUsage),rawPreserved:!!rawPath});
   }
   const previousUsageComplete=priorAttempts.every(a=>a.usageValid),usageComplete=successfulUsageComplete&&previousUsageComplete;
   const previousAttemptInputTokens=previousUsageComplete?priorAttempts.reduce((n,a)=>n+a.usage.total_input_tokens,0):null,previousAttemptOutputTokens=previousUsageComplete?priorAttempts.reduce((n,a)=>n+a.usage.total_output_tokens,0):null;
   const inputTokens=usageComplete?successfulInputTokens!+previousAttemptInputTokens!:null,outputTokens=usageComplete?successfulOutputTokens!+previousAttemptOutputTokens!:null;
   const alignmentWarnings=parts.flatMap(p=>{const warnings=p.submission?.alignmentWarnings??p.result?.alignmentWarnings;if(!Array.isArray(warnings))return [];return warnings.map((w:any)=>{assert.equal(w.kind,'word_start_regression');assert.ok(Number.isInteger(w.wordIndex)&&w.wordIndex>0);assert.ok(Number.isFinite(w.startMs)&&w.startMs>=0&&Number.isFinite(w.previousStartMs)&&w.previousStartMs>=0);assert.equal(w.deltaMs,w.previousStartMs-w.startMs);return {...w,partNo:Number(p.part_no),partOffsetMs:p.offset_ms,originalStartMs:p.offset_ms+w.startMs,originalPreviousStartMs:p.offset_ms+w.previousStartMs};});});
   jobs.push({jobId:job.id,recordingId:item.recordingId,state:job.state,parts:parts.length,coveredDurationMs:end,silentParts:parts.filter(p=>!p.result.segments.length).length,providerRawResponses:parts.length,remoteCleanupPendingParts:parts.filter(p=>p.submission?.geminiCleanupPending).map(p=>p.part_no),wordAlignmentWarningCount:alignmentWarnings.length,alignmentWarnings,wordWarningMetadataParts:parts.filter(p=>Array.isArray(p.submission?.alignmentWarnings??p.result?.alignmentWarnings)).length,wordWarningNote:'Returned word starts can regress for overlapping speech or backchannels; these are review locations, not confirmed recognition errors. Older successful strict-parser parts may have no warning metadata.',usageComplete,successfulUsageComplete,previousUsageComplete,inputTokens,outputTokens,successfulInputTokens,successfulOutputTokens,previousAttemptInputTokens,previousAttemptOutputTokens,successfulEstimatedApiUsd:successfulUsageComplete?(successfulInputTokens!*1.25+successfulOutputTokens!*7.5)/1e6:null,previousAttemptsEstimatedApiUsd:previousUsageComplete?(previousAttemptInputTokens!*1.25+previousAttemptOutputTokens!*7.5)/1e6:null,previousAttempts:priorAttempts,estimatedApiUsd:usageComplete?(inputTokens!*1.25+outputTokens!*7.5)/1e6:null,usage});
  }
  return {readOnly:true,automaticPolicyUnchanged:true,automaticProvider:automation.doc.provider,jobs};
 });}finally{await sql.end({timeout:5});}
}
const totalEstimatedApiUsd=databaseProof?.jobs.every((j:any)=>j.usageComplete)?databaseProof.jobs.reduce((n:number,j:any)=>n+j.estimatedApiUsd,0):null;
const successfulEstimatedApiUsd=databaseProof?.jobs.every((j:any)=>j.successfulUsageComplete)?databaseProof.jobs.reduce((n:number,j:any)=>n+j.successfulEstimatedApiUsd,0):null,previousAttemptsEstimatedApiUsd=databaseProof?.jobs.every((j:any)=>j.previousUsageComplete)?databaseProof.jobs.reduce((n:number,j:any)=>n+j.previousAttemptsEstimatedApiUsd,0):null;
const result={at:new Date().toISOString(),provider:'gemini',model:'gemini-transcribe-1',allFiveCompleted:true,totalDurationMs:proofs.reduce((n,p)=>n+p.durationMs,0),allOriginalHashesAndDurationsPreserved:true,fullTxtMarkdownJsonAndPagesVerified:true,futureAutomaticTranscriptionEnabled:false,qualityGroundTruthVerified:false,totalEstimatedApiUsd,successfulEstimatedApiUsd,previousAttemptsEstimatedApiUsd,costBasis:'Published input $1.25/1M and output $7.50/1M tokens; arithmetic estimate, not an invoice. Preserved failed/incomplete attempts are counted once, separately from final successful parts.',coverageNote:'Contiguous submitted chunks prove input coverage. Text/audio omissions, financial terms, dates and real speaker identity still require listening review. Gaps may be silence.',recordings:proofs,database:databaseProof};
await writeFile('output/meeting-gemini-full-verification.json',JSON.stringify(result,null,2));
console.log(JSON.stringify({event:'all_five_verified',recordings:proofs.length,totalDurationMs:result.totalDurationMs,databaseVerified:!!databaseProof,output:'output/meeting-gemini-full-verification.json'}));
