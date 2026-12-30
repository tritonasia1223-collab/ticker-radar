// Read-only head-to-head collection. Never submits audio, mutates jobs or changes active versions.
import 'dotenv/config';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import postgres from 'postgres';
import {validateOpenAIBatchManifest} from './meeting-openai-batch.js';

type CostPart={part_no?:number;duration_ms:number;submission?:{usage?:Record<string,unknown>|null;rawPath?:string;previousAttempts?:any[]}};
export function priorComparisonAttempts(parts:CostPart[]){
 const seen=new Set<string>(),finalPaths=new Set(parts.map(p=>p.submission?.rawPath).filter(Boolean)),previous:any[]=[];
 for(const [partIndex,part] of parts.entries())for(const [index,attempt] of (part.submission?.previousAttempts??[]).entries()){
  const rawPath=attempt.rawPath??attempt.submission?.rawPath,id=attempt.interactionId??attempt.result?.id??attempt.raw?.id,identity=id?'interaction:'+id:rawPath?'raw:'+rawPath:'part:'+partIndex+':attempt:'+index;
  if(seen.has(identity)||rawPath&&finalPaths.has(rawPath))continue;seen.add(identity);
  previous.push({partNo:part.part_no??partIndex+1,submittedDurationMs:part.duration_ms,providerStatus:attempt.providerStatus??attempt.status??attempt.result?.status??attempt.raw?.status??null,usage:attempt.usage??attempt.submission?.usage??attempt.result?.usage??attempt.raw?.usage??null,rawPreserved:!!rawPath,identityKnown:!!(id||rawPath)});
 }
 return previous;
}
export function geminiComparisonCost(parts:CostPart[]){
 assert.ok(parts.length>0,'No Gemini parts to price');const valid=(u:any)=>u&&Number.isFinite(u.total_input_tokens)&&u.total_input_tokens>=0&&Number.isFinite(u.total_output_tokens)&&u.total_output_tokens>=0;
 const successfulUsage=parts.map(p=>p.submission?.usage),previousAttempts=priorComparisonAttempts(parts),successfulUsageComplete=successfulUsage.every(valid),previousUsageComplete=previousAttempts.every(a=>valid(a.usage)),usageComplete=successfulUsageComplete&&previousUsageComplete;
 const successfulInputTokens=successfulUsageComplete?successfulUsage.reduce((n,u)=>n+Number(u!.total_input_tokens),0):null,successfulOutputTokens=successfulUsageComplete?successfulUsage.reduce((n,u)=>n+Number(u!.total_output_tokens),0):null,previousInputTokens=previousUsageComplete?previousAttempts.reduce((n,a)=>n+a.usage.total_input_tokens,0):null,previousOutputTokens=previousUsageComplete?previousAttempts.reduce((n,a)=>n+a.usage.total_output_tokens,0):null;
 const inputTokens=usageComplete?successfulInputTokens!+previousInputTokens!:null,outputTokens=usageComplete?successfulOutputTokens!+previousOutputTokens!:null;
 return {usageComplete,successfulUsageComplete,previousUsageComplete,inputTokens,outputTokens,successfulInputTokens,successfulOutputTokens,previousInputTokens,previousOutputTokens,successfulEstimatedApiUsd:successfulUsageComplete?(successfulInputTokens!*1.25+successfulOutputTokens!*7.5)/1e6:null,previousAttemptsEstimatedApiUsd:previousUsageComplete?(previousInputTokens!*1.25+previousOutputTokens!*7.5)/1e6:null,estimatedApiUsd:usageComplete?(inputTokens!*1.25+outputTokens!*7.5)/1e6:null,previousAttempts};
}
export function openaiComparisonCost(parts:CostPart[]){
 assert.ok(parts.length>0,'No submitted parts to price');
 const entry=(part:CostPart)=>{
  assert.ok(Number.isFinite(part.duration_ms)&&part.duration_ms>0,'Invalid submitted duration');
  const usage=part.submission?.usage,reported=typeof usage?.seconds==='number'?usage.seconds:typeof usage?.duration_seconds==='number'?usage.duration_seconds:null;
  if(reported!==null)assert.ok(Number.isFinite(reported)&&reported>=0,'Invalid provider duration');
  const submittedSeconds=part.duration_ms/1000;return {submittedSeconds,providerSeconds:reported,costSeconds:reported??submittedSeconds,basis:reported===null?'verified_submitted_duration_fallback':'provider_reported_seconds'};
 };
 const entries=parts.map(entry),previousAttempts=priorComparisonAttempts(parts).map(attempt=>({...attempt,...entry({duration_ms:attempt.submittedDurationMs,submission:{usage:attempt.usage}})}));
 const submittedSeconds=entries.reduce((n,e)=>n+e.submittedSeconds,0),costSeconds=entries.reduce((n,e)=>n+e.costSeconds,0),reportedParts=entries.filter(e=>e.providerSeconds!==null).length;
 const previousCostSeconds=previousAttempts.reduce((n,a)=>n+a.costSeconds,0),successfulEstimatedApiUsd=costSeconds/60*.0045,previousAttemptsEstimatedApiUsd=previousCostSeconds/60*.0045;
 return {submittedSeconds,costSeconds,previousCostSeconds,reportedParts,totalParts:entries.length,allProviderDurationsReported:reportedParts===entries.length,successfulEstimatedApiUsd,previousAttemptsEstimatedApiUsd,estimatedApiUsd:successfulEstimatedApiUsd+previousAttemptsEstimatedApiUsd,costBasis:'Published gpt-transcribe $0.0045/min. Successful and unique preserved earlier responses are counted separately. Uses usage.seconds/duration_seconds when reported; otherwise the verified submitted duration per recorded response, which can overestimate a failed request. Estimate, not invoice.',entries,previousAttempts};
}
export function compareInputParts(expected:{partNo:number;offsetMs:number;durationMs:number;sha256:string;byteSize:number}[],actual:any[]){
 assert.equal(actual.length,expected.length,'Providers submitted different chunk counts');
 for(const [index,p] of actual.entries()){const e=expected[index],chunk=p.submission?.chunk;assert.equal(Number(p.part_no),e.partNo);assert.equal(Number(p.offset_ms),e.offsetMs);assert.equal(Number(p.duration_ms),e.durationMs);assert.equal(chunk?.sha256,e.sha256,'Providers received different audio bytes');assert.equal(Number(chunk?.byteSize),e.byteSize);}
}
const normalize=(s:any)=>({segment_id:s.segment_id,seq:s.seq,speaker:s.speaker,start_ms:s.start_ms,end_ms:s.end_ms,text:s.text});
const sha=(text:string)=>createHash('sha256').update(text,'utf8').digest('hex'),literal=(text:string)=>text.replace(/\s+/gu,'');
async function main(){
 const origin=new URL(process.env.ARCHIVE_PUBLIC_ORIGIN||'https://ticker-radar-five.vercel.app');assert.equal(origin.protocol,'https:');
 const manifest=validateOpenAIBatchManifest(JSON.parse(await readFile(resolve(process.env.MEETING_OPENAI_MANIFEST||process.env.MEETING_OPENAI_BATCH_MANIFEST||'output/meeting-openai-batch.json'),'utf8'))),directory=resolve('output/meeting-openai-comparison');await mkdir(directory,{recursive:true});
 const recordings:any[]=[],texts=new Map<string,Record<string,{txt:string;md:string;full:any;version:number;meta:any}>>();
 async function response(path:string){const url=new URL(path,origin);assert.equal(url.origin,origin.origin);const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(90000)});assert.equal(r.status,200,'Read API '+url.pathname+' returned '+r.status);return r;}
 const json=async(path:string)=>(await response(path)).json();
 for(const item of manifest.items){
  assert.ok(item.jobId,'Missing registered OpenAI comparison job');
  const detail=await json('/api/v1/meetings/'+item.meetingId),recording=detail.recordings.find((r:any)=>r.recording_id===item.recordingId);assert.ok(recording);assert.equal(recording.sha256,item.sha256);assert.equal(recording.duration_ms,item.durationMs);assert.equal(recording.byte_size,item.byteSize);assert.equal(recording.audio_status,'available');
  const versions=await json('/api/meetings/'+item.recordingId+'/transcripts'),gemini=versions.find((v:any)=>v.version===item.geminiVersion&&v.provider==='gemini'),openai=versions.filter((v:any)=>v.provider==='openai'&&v.model===manifest.model).sort((a:any,b:any)=>b.version-a.version)[0];assert.ok(gemini);assert.ok(openai,'No completed OpenAI version for '+item.recordingId);assert.equal(openai.active,false,'OpenAI comparison is currently active; investigate explicit user selection or unintended activation');
  const active=versions.find((v:any)=>v.active);assert.ok(active);assert.ok(active.provider==='gemini'||active.source==='corrected','Expected the Gemini or user-corrected active version to remain in use');
  const pair:Record<string,{txt:string;md:string;full:any;version:number;meta:any}>={};
  for(const [provider,chosen] of Object.entries({gemini,openai}) as [string,any][]){
   const version=Number(chosen.version),base='/api/v1/recordings/'+item.recordingId+'/transcript?version='+version,txt=await(await response(base+'&format=txt')).text(),md=await(await response(base+'&format=md')).text(),full=await json(base+'&format=json&download=true');
   assert.ok(txt.trim());assert.equal(full.version,version);assert.equal(full.body,txt);assert.equal(full.next_cursor,null);assert.equal(full.next_url,null);assert.ok(Array.isArray(full.segments)&&full.segments.length>0);assert.equal(literal(full.segments.map((s:any)=>s.text).join('\n')),literal(txt),'Full text and segments differ beyond whitespace');
   const paged:any[]=[],seen=new Set<string>();let next:string|null=base+'&format=json&limit=500',pages=0;
   while(next){assert.ok(!seen.has(next));seen.add(next);const page=await json(next);assert.equal(page.version,version);paged.push(...page.segments);next=page.next_url;pages++;assert.ok(pages<=200);}
   assert.deepEqual(paged.map(normalize),full.segments.map(normalize),'Transcript pagination omitted or duplicated text');
   for(const [index,s] of full.segments.entries()){assert.equal(s.seq,index+1);assert.ok(s.text.length>0);const marker='| '+s.segment_id+'\n\n',at=md.indexOf(marker);assert.ok(at>=0);assert.equal(md.indexOf(marker,at+marker.length),-1);assert.equal(md.slice(at+marker.length,at+marker.length+s.text.length),s.text);if(provider==='openai'){assert.equal(s.speaker,null,'Text-only OpenAI adapter must not invent speakers');assert.equal(s.start_ms,null);assert.equal(s.end_ms,null);}}
   const destination=join(directory,item.recordingId);await mkdir(destination,{recursive:true});const prefix=join(destination,provider+'-v'+version);await writeFile(prefix+'.txt',txt);await writeFile(prefix+'.md',md);await writeFile(prefix+'.json',JSON.stringify(full,null,2));
   pair[provider]={txt,md,full,version,meta:{provider,model:chosen.model,version,active:chosen.active,reviewStatus:chosen.reviewStatus,characters:txt.length,whitespaceUnits:txt.trim().split(/\s+/u).filter(Boolean).length,segments:full.segments.length,timedSegments:full.segments.filter((s:any)=>s.start_ms!==null).length,speakerScopes:new Set(full.segments.map((s:any)=>s.speaker).filter(Boolean)).size,pages,textSha256:sha(txt),markdownSha256:sha(md),fullJsonSha256:sha(JSON.stringify(full)),urls:{txt:origin.origin+base+'&format=txt',markdown:origin.origin+base+'&format=md',json:origin.origin+base+'&format=json&download=true'},files:{txt:prefix+'.txt',markdown:prefix+'.md',json:prefix+'.json'}}};
  }
  texts.set(item.recordingId,pair);
  recordings.push({recordingId:item.recordingId,meetingId:item.meetingId,title:detail.title,originalName:item.originalName,sha256:item.sha256,durationMs:item.durationMs,activeVersionBefore:item.activeVersionBefore,activeVersionNow:active.version,activeIsGeminiOrCorrected:true,openaiComparisonInactive:true,gemini:pair.gemini.meta,openai:pair.openai.meta,textExactMatch:pair.gemini.txt===pair.openai.txt,textMatchIgnoringWhitespace:literal(pair.gemini.txt)===literal(pair.openai.txt),textDifferenceIsNotAnAccuracyScore:true});
  console.log(JSON.stringify({event:'provider_pair_exported',recordingId:item.recordingId,geminiVersion:pair.gemini.version,openaiVersion:pair.openai.version}));
 }
 let database:any=null;
 if(process.argv.includes('--db')){
  assert.ok(process.env.DATABASE_URL,'DATABASE_URL required for --db');const sql=postgres(process.env.DATABASE_URL,{prepare:false,max:1,connect_timeout:10,onnotice:()=>{}});
  try{database=await sql.begin('isolation level repeatable read',async tx=>{
   await tx.unsafe('SET TRANSACTION READ ONLY');const [policy]=await tx.unsafe('SELECT version,doc FROM meeting_automation_settings WHERE id=1'),expected=manifest.automationBefore;assert.deepEqual({version:Number(policy.version),enabled:policy.doc.enabled,provider:policy.doc.provider,boostWords:policy.doc.boostWords},{version:expected.version,enabled:expected.enabled,provider:expected.provider,boostWords:expected.boostWords},'Future-upload automatic policy changed');
   const pairs=[];
   for(const item of manifest.items){
    const pair=texts.get(item.recordingId)!,partSets:Record<string,any[]>={},jobs:Record<string,any>={};
    for(const [provider,id] of Object.entries({gemini:item.geminiJobId,openai:item.jobId})){const [job]=await tx.unsafe('SELECT id,type,state,recording_id,inputs,outputs FROM meeting_jobs WHERE id=$1',[id]);assert.ok(job);assert.equal(job.type,'transcribe');assert.equal(job.state,'succeeded');assert.equal(job.recording_id,item.recordingId);assert.equal(job.inputs.provider,provider);assert.equal(Number(job.outputs.version),pair[provider].version);if(provider==='openai')assert.ok(isDeepStrictEqual(job.inputs,item.inputs),'OpenAI model/hints/comparison baseline changed');
     const parts=await tx.unsafe('SELECT part_no,offset_ms::float8 AS offset_ms,duration_ms::float8 AS duration_ms,state,result,submission FROM meeting_job_parts WHERE job_id=$1 ORDER BY part_no',[id]);compareInputParts(item.sourceParts,parts);assert.ok(parts.every(p=>p.state==='succeeded'&&p.submission?.rawPath));
     assert.equal(parts.map(p=>p.result.body).join('\n\n'),pair[provider].txt);assert.deepEqual(parts.flatMap(p=>p.result.segments).map((s:any,index:number)=>({...normalize(s),seq:index+1})),pair[provider].full.segments.map(normalize));partSets[provider]=parts;jobs[provider]=job;
    }
    const openaiCost=openaiComparisonCost(partSets.openai),geminiCost=geminiComparisonCost(partSets.gemini);
    pairs.push({recordingId:item.recordingId,identicalInputChunksVerified:true,parts:item.sourceParts.length,coveredDurationMs:item.sourceParts.reduce((n,p)=>n+p.durationMs,0),gemini:{jobId:item.geminiJobId,version:item.geminiVersion,...geminiCost},openai:{jobId:item.jobId,version:pair.openai.version,...openaiCost},reviewExcerpts:item.sourceParts.map((part,index)=>({partNo:part.partNo,sourceOffsetMs:part.offsetMs,sourceDurationMs:part.durationMs,geminiStart:partSets.gemini[index].result.body.slice(0,160),openaiStart:partSets.openai[index].result.body.slice(0,160),geminiEnd:partSets.gemini[index].result.body.slice(-160),openaiEnd:partSets.openai[index].result.body.slice(-160),differencesAreListeningReviewTargetsNotConfirmedErrors:true}))});
   }
   return {readOnly:true,automationUnchanged:true,allInputChunksIdentical:true,pairs};
  });}finally{await sql.end({timeout:5});}
 }
 const result={at:new Date().toISOString(),comparison:'Gemini vs OpenAI, identical five originals',allFiveProviderPairsExported:true,sourceHashesAndDurationsPreserved:true,activeGeminiOrCorrectedVersionsRetained:true,futureAutomaticTranscriptionChanged:false,qualityGroundTruthVerified:false,textDifferencesAreNotAccuracyScores:true,textStatisticsNote:'Whitespace-unit counts are not ground-truth words; Korean spacing and punctuation can differ.',featureDifference:'Gemini includes speaker/time annotations. This OpenAI gpt-transcribe adapter returns full text without invented speaker/time data.',costsAreEstimatesNotInvoices:true,priceSources:{gemini:'https://aistudio.google.com/docs/models/gemini-transcribe-1#pricing',openai:'https://developers.openai.com/api/docs/models/gpt-transcribe'},totalGeminiEstimatedUsd:database?.pairs.every((p:any)=>p.gemini.usageComplete)?database.pairs.reduce((n:number,p:any)=>n+p.gemini.estimatedApiUsd,0):null,totalOpenaiEstimatedUsd:database?database.pairs.reduce((n:number,p:any)=>n+p.openai.estimatedApiUsd,0):manifest.items.reduce((n,i)=>n+i.durationMs/1000/60*.0045,0),totalGeminiSuccessfulOnlyUsd:database?.pairs.every((p:any)=>p.gemini.successfulUsageComplete)?database.pairs.reduce((n:number,p:any)=>n+p.gemini.successfulEstimatedApiUsd,0):null,totalGeminiPreviousAttemptsUsd:database?.pairs.every((p:any)=>p.gemini.previousUsageComplete)?database.pairs.reduce((n:number,p:any)=>n+p.gemini.previousAttemptsEstimatedApiUsd,0):null,totalOpenaiSuccessfulOnlyUsd:database?database.pairs.reduce((n:number,p:any)=>n+p.openai.successfulEstimatedApiUsd,0):manifest.items.reduce((n,i)=>n+i.durationMs/1000/60*.0045,0),totalOpenaiPreviousAttemptsUsd:database?database.pairs.reduce((n:number,p:any)=>n+p.openai.previousAttemptsEstimatedApiUsd,0):null,openaiCostUsesDbParts:!!database,recordings,database};
 await writeFile('output/meeting-openai-full-verification.json',JSON.stringify(result,null,2));
 const lines=['# Gemini · OpenAI 전사 비교','', '동일한 기존 5개 원본의 공급자별 전문입니다. 전사문 차이와 길이는 정확도 점수가 아니며, 원음 대조 전에는 어느 쪽이 더 정확한지 단정하지 않습니다. OpenAI 비교본은 비활성 버전으로 보관하고 기존 Gemini/교정본을 유지합니다.','', '| 회의 | Gemini | OpenAI | 현재 사용 버전 |','|---|---|---|---|',...recordings.map(r=>`| ${r.title.replace(/\|/g,'\\|')} | [v${r.gemini.version} TXT](${r.gemini.files.txt.replaceAll('\\','/')}) · ${r.gemini.characters.toLocaleString()}자 | [v${r.openai.version} TXT](${r.openai.files.txt.replaceAll('\\','/')}) · ${r.openai.characters.toLocaleString()}자 | v${r.activeVersionNow} |`),'',`Gemini 예상 API 비용 (보존된 이전 응답 포함): ${result.totalGeminiEstimatedUsd===null?'사용량 미확인':'$'+result.totalGeminiEstimatedUsd.toFixed(5)}`,`OpenAI 예상 API 비용 (보존된 이전 응답 포함): $${result.totalOpenaiEstimatedUsd.toFixed(5)}`,'','Gemini는 실제 입력·출력 토큰에 공개 단가를 적용합니다. OpenAI는 반환된 초 단위 사용량을 우선하고 누락 시 검증된 제출 길이로 계산합니다. 보존된 이전 응답·재시도의 사용량도 응답 ID/원문 경로로 중복 제거해 별도 합산합니다. 실패 요청에 사용량이 없으면 제출 길이 추정이라 과대 추정될 수 있습니다. 세금·저장소 등과 청구서 반올림은 포함하지 않습니다.','', '각 하위 폴더에 두 공급자의 TXT·Markdown·전체 JSON을 함께 보관했습니다.'];
 await writeFile(join(directory,'README.md'),lines.join('\n')+'\n');console.log(JSON.stringify({event:'all_five_comparison_verified',databaseVerified:!!database,output:'output/meeting-openai-full-verification.json',review:join(directory,'README.md')}));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))void main().catch(error=>{console.error(error.message);process.exitCode=1;});
