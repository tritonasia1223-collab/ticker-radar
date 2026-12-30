import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {geminiTranscript,submitGemini,pollGemini} from '../server/meetings/gemini';
import {submitTranscription,ProviderUncertain,ProviderRetry} from '../server/meetings/providers';
import {transcriptDocumentSchema} from '../shared/meeting-workflow';

function raw(text:string,words:{text:string;speaker?:string;start:number;end:number}[]){let cursor=0;return {status:'completed',model:'gemini-transcribe-1',usage:{total_input_tokens:100,total_output_tokens:20},steps:[{type:'model_output',content:[{type:'text',text,annotations:words.map(w=>{const from=Buffer.from(text).indexOf(Buffer.from(w.text),cursor);cursor=from+Buffer.byteLength(w.text);return {type:'word_info',text:w.text,speaker:w.speaker,start_index:from,end_index:cursor,start_offset:w.start+'s',end_offset:w.end+'s'};})}]}]};}
beforeEach(()=>vi.stubEnv('GEMINI_TOKEN','test-key-not-production'));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('Gemini lossless transcription',()=>{
 it('preserves Korean UTF-8 text, punctuation, speaker turns and absolute offsets',()=>{
  const text='금리는 3.5%입니다.\n네, GDP요?',source=raw(text,[{text:'금리는',speaker:'spk:0',start:.1,end:.4},{text:'3.5%입니다.',speaker:'spk:0',start:.4,end:1.5},{text:'네,',speaker:'spk:1',start:1.6,end:2},{text:'GDP요?',speaker:'spk:1',start:2,end:2.9}]);
  const parsed=geminiTranscript(source,600000,2,true);
  expect(parsed.body).toBe(text);expect(parsed.segments.map(s=>s.text).join('')).toBe(text);expect(parsed.segments).toHaveLength(2);
  expect(parsed.segments[0]).toMatchObject({speaker:'조각 2 · 화자 spk:0',start_ms:600100,end_ms:601500,segment_id:'part2_seg1'});
  expect(parsed.segments[1]).toMatchObject({speaker:'조각 2 · 화자 spk:1',start_ms:601600,end_ms:602900});
  expect(transcriptDocumentSchema.safeParse({body:parsed.body,segments:parsed.segments}).success).toBe(true);
 });
 it('preserves unannotated prefix/gap/tail as untimed text instead of dropping or guessing',()=>{
  const text='[시작] 안녕 (잡음) 반가워 [끝]',source=raw(text,[{text:'안녕',speaker:'spk:0',start:0,end:1},{text:'반가워',speaker:'spk:1',start:1,end:2}]);
  const parsed=geminiTranscript(source);expect(parsed.body).toBe(text);expect(parsed.segments.map(s=>s.text).join('')).toBe(text);
  expect(parsed.segments.filter(s=>s.start_ms===null).map(s=>s.text)).toEqual(['[시작] ',' (잡음) ',' [끝]']);
 });
 it('supports completed no-speech chunks but rejects speech with missing/corrupt alignment',()=>{
  expect(geminiTranscript(raw('',[]))).toMatchObject({body:'',segments:[]});
  expect(()=>geminiTranscript(raw('발언',[]))).toThrow('GEMINI_ALIGNMENT_MISSING');
  const source=raw('한글',[{text:'한글',start:0,end:1}]);source.steps[0].content[0].annotations[0].start_index=1;
  expect(()=>geminiTranscript(source)).toThrow('INVALID_GEMINI_WORD_INDEX');
 });
 it('bounds long monologues without losing whitespace or text',()=>{
  const tokens=Array.from({length:2500},()=>({text:'words',speaker:'spk:0',start:0,end:1})),text=tokens.map(w=>w.text).join(' ');
  const parsed=geminiTranscript(raw(text,tokens),0,1,true);expect(parsed.segments.length).toBeGreaterThan(1);expect(parsed.segments.every(s=>s.text.length<=12000)).toBe(true);expect(parsed.segments.map(s=>s.text).join('')).toBe(text);
 });
 it('keeps nonchronological provider timestamps and original text order, with quality warnings',()=>{
  // Actual full-recording annotations included a 10.24s cross-speaker jump,
  // then two smaller same-speaker jumps. Do not infer corrected timestamps.
  const text='같고 어. 어. 어. 수준이었거든요. 그래서';
  const words=[{text:'같고',speaker:'spk:1',start:233.9,end:234.1},{text:'어.',speaker:'spk:0',start:223.66,end:223.7},{text:'어.',speaker:'spk:0',start:255.1,end:255.12},{text:'어.',speaker:'spk:0',start:253.66,end:253.7},{text:'수준이었거든요.',speaker:'spk:1',start:298.56,end:299.64},{text:'그래서',speaker:'spk:1',start:298,end:298.15}];
  const parsed=geminiTranscript(raw(text,words),1800000,4,true);
  expect(parsed.body).toBe(text);expect(parsed.segments.map(s=>s.text).join('')).toBe(text);
  expect(parsed.alignmentWarnings.map(w=>[w.wordIndex,w.previousStartMs,w.startMs,w.deltaMs])).toEqual([[2,233900,223660,10240],[4,255100,253660,1440],[6,298560,298000,560]]);
  expect(parsed.segments.map(s=>[s.start_ms,s.end_ms])).toEqual([[2033900,2034100],[2023660,2023700],[2055100,2055120],[2053660,2053700],[2098560,2099640],[2098000,2098150]]);
  expect(transcriptDocumentSchema.safeParse({body:parsed.body,segments:parsed.segments}).success).toBe(true);
 });
});
describe('Gemini submission safety',()=>{
 const file=join(tmpdir(),'fiscus-gemini-unit-'+randomUUID()+'.flac');
 afterEach(async()=>{await rm(file,{force:true});});
 const setup=(inference:Response)=>{const events:string[]=[],fetch=vi.fn(async(url:unknown,init?:RequestInit)=>{
  const href=String(url);if(href.includes('/upload/')&&!href.includes('upload_id')){events.push('start');return new Response('{}',{headers:{'x-goog-upload-url':'https://generativelanguage.googleapis.com/upload/v1beta/files?upload_id=test'}});}
  if(href.includes('upload_id')){events.push('upload');return new Response(JSON.stringify({file:{name:'files/test',uri:'https://generativelanguage.googleapis.com/v1beta/files/test',state:'ACTIVE'}}));}
  if(init?.method==='DELETE'){events.push('delete');return new Response('{}');}events.push('inference');return inference;
 });vi.stubGlobal('fetch',fetch);return {events,fetch};};
 it('persists one paid result before cleanup and sends verbatim/word/speaker configuration',async()=>{
  await writeFile(file,'fake');const {events,fetch}=setup(new Response(JSON.stringify(raw('안녕',[{text:'안녕',speaker:'spk:0',start:0,end:1}]))));
  await submitGemini(file,['GDP','유로달러'],async(value,meta)=>{expect(value.status).toBe('completed');expect(meta?.fileName).toBe('files/test');events.push('durable');});
  expect(events).toEqual(['start','upload','inference','durable','delete']);const call=fetch.mock.calls.find(([url])=>String(url).endsWith('/interactions'))!;
  const body=JSON.parse(String(call[1]?.body));expect(body.generation_config.transcription_config.mode).toEqual({type:'verbatim',diarization_mode:'speaker',timestamp_granularities:['word']});expect(body.generation_config.transcription_config.custom_vocabulary).toEqual(['GDP','유로달러']);
 });
 it('never retries ambiguous paid submissions or unpersisted results',async()=>{
  await writeFile(file,'fake');const {events}=setup(new Response('{}',{status:503}));await expect(submitGemini(file)).rejects.toBeInstanceOf(ProviderUncertain);expect(events.filter(e=>e==='inference')).toHaveLength(1);expect(events).not.toContain('delete');
  const next=setup(new Response(JSON.stringify(raw('말',[{text:'말',start:0,end:1}]))));await expect(submitGemini(file,[],async()=>{throw Error('DB connection failed');})).rejects.toBeInstanceOf(ProviderUncertain);expect(next.events.filter(e=>e==='inference')).toHaveLength(1);
 });
 it('retains pending inputs and checkpoints upload identity before the paid call',async()=>{
  await writeFile(file,'fake');const {events}=setup(new Response(JSON.stringify({status:'in_progress',id:'interactions/test'})));
  await submitGemini(file,[],async()=>{events.push('durable-pending');},async(meta)=>{expect(meta.fileName).toBe('files/test');events.push('upload-checkpoint');});
  expect(events).toEqual(['start','upload','upload-checkpoint','inference','durable-pending']);
 });
 it('allows explicitly rejected 429 to retry and blocks unknown providers before network',async()=>{
  await writeFile(file,'fake');setup(new Response('{}',{status:429}));await expect(submitGemini(file)).rejects.toBeInstanceOf(ProviderRetry);
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);await expect(submitTranscription('not-a-provider',file,'id',1,'https://example.com')).rejects.toThrow('UNSUPPORTED_TRANSCRIPTION_PROVIDER');expect(fetch).not.toHaveBeenCalled();
 });
 it('polls actual bare interaction IDs as well as resource names without resubmission',async()=>{
  const fetch=vi.fn(async()=>new Response(JSON.stringify({status:'completed'})));vi.stubGlobal('fetch',fetch);
  await pollGemini('v1_test_opaque');await pollGemini('interactions/v1_test_opaque');
  expect(fetch.mock.calls.map(([url])=>String(url))).toEqual(['https://generativelanguage.googleapis.com/v1beta/interactions/v1_test_opaque','https://generativelanguage.googleapis.com/v1beta/interactions/v1_test_opaque']);
 });
});
