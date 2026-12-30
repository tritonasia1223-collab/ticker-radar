import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {submitTranscription,normalizeTranscription,transcriptionBody,ProviderRetry,ProviderUncertain} from '../server/meetings/providers';

const file=join(tmpdir(),'fiscus-openai-unit-'+randomUUID()+'.flac');
beforeEach(async()=>{vi.stubEnv('OPENAI_API_KEY','test-openai-key-not-production');vi.stubEnv('MEETING_TRANSCRIBE_MODEL','');await writeFile(file,'mock-audio-bytes');});
afterEach(async()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();await rm(file,{force:true});});
const response=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});

describe('OpenAI comparison transport',()=>{
 it('uses current model and repeated multipart array fields with the same supplied vocabulary',async()=>{
  const source={text:'금리와 CAPEX, GDP를 논의합니다.',languages:[{code:'ko'}]},events:string[]=[];
  const fetch=vi.fn(async()=>{events.push('paid-response');return response(source);});vi.stubGlobal('fetch',fetch);
  const result=await submitTranscription('openai',file,'job',1,'https://example.com',['CAPEX',' 유로달러 ','GDP','CAPEX'],async(raw)=>{expect(raw).toEqual(source);events.push('durable');});events.push('resolved');
  expect(result).toEqual(source);expect(events).toEqual(['paid-response','durable','resolved']);expect(fetch).toHaveBeenCalledTimes(1);
  const [url,options]=fetch.mock.calls[0] as unknown as [string,RequestInit];expect(url).toBe('https://api.openai.com/v1/audio/transcriptions');
  const form=options.body as FormData;expect(form).toBeInstanceOf(FormData);expect(form.get('model')).toBe('gpt-transcribe');expect(form.getAll('languages[]')).toEqual(['ko','en']);expect(form.getAll('keywords[]')).toEqual(['CAPEX','유로달러','GDP']);
  expect(form.has('languages')).toBe(false);expect(form.has('language')).toBe(false);expect(form.has('keywords')).toBe(false);expect(form.has('timestamp_granularities[]')).toBe(false);expect(form.has('response_format')).toBe(false);
  expect(await (form.get('file') as Blob).text()).toBe('mock-audio-bytes');
 });
 it('keeps text-only speaker/times absent and accepts a silent chunk without inventing content',()=>{
  const source={text:'첫 발언.\n\n다음 발언 2026년.'},segments=normalizeTranscription(source,'openai',600000,2,true);
  expect(transcriptionBody(source,'openai')).toBe(source.text);expect(segments).toHaveLength(2);expect(segments.every(s=>s.speaker===null&&s.start_ms===null&&s.end_ms===null)).toBe(true);
  expect(normalizeTranscription({text:''},'openai',600000,2,true)).toEqual([]);expect(transcriptionBody({text:''},'openai')).toBe('');
  expect(()=>normalizeTranscription({},'openai',0,1,false)).toThrow('EMPTY_TRANSCRIPT_RESULT');
 });
 it('uses the immutable comparison model instead of a different process default',async()=>{
  vi.stubEnv('MEETING_TRANSCRIBE_MODEL','different-explicit-process-default');
  const fetch=vi.fn(async()=>response({text:'비교 전사'}));vi.stubGlobal('fetch',fetch);
  await submitTranscription('openai',file,'job',1,'https://example.com',[],undefined,undefined,'gpt-transcribe');
  const options=(fetch.mock.calls[0] as unknown as [string,RequestInit])[1];expect((options.body as FormData).get('model')).toBe('gpt-transcribe');
 });
 it('never automatically retries a returned paid result when durable storage fails',async()=>{
  const fetch=vi.fn(async()=>response({text:'보관할 발언'}));vi.stubGlobal('fetch',fetch);
  await expect(submitTranscription('openai',file,'job',1,'https://example.com',[],async()=>{throw Error('DB down');})).rejects.toBeInstanceOf(ProviderUncertain);
  expect(fetch).toHaveBeenCalledTimes(1);
 });
 it('stops exhausted billing/quota and only retries transient rate limits',async()=>{
  for(const code of ['insufficient_quota','billing_hard_limit_reached','billing_not_active','usage_limit_reached']){
   vi.stubGlobal('fetch',vi.fn(async()=>response({error:{code,type:code,message:'Do not echo this body'}},429)));
   await expect(submitTranscription('openai',file,'job',1,'https://example.com')).rejects.toThrow('OPENAI_QUOTA_EXHAUSTED');
  }
  vi.stubGlobal('fetch',vi.fn(async()=>response({error:{code:'rate_limit_exceeded'}},429)));
  await expect(submitTranscription('openai',file,'job',1,'https://example.com')).rejects.toBeInstanceOf(ProviderRetry);
 });
 it('treats ambiguous responses as uncertain and rejects bad vocabulary before spending',async()=>{
  const fetch=vi.fn(async()=>response({},503));vi.stubGlobal('fetch',fetch);
  await expect(submitTranscription('openai',file,'job',1,'https://example.com')).rejects.toBeInstanceOf(ProviderUncertain);expect(fetch).toHaveBeenCalledTimes(1);
  fetch.mockClear();await expect(submitTranscription('openai',file,'job',1,'https://example.com',['bad\nword'])).rejects.toThrow('INVALID_TRANSCRIPTION_KEYWORD');expect(fetch).not.toHaveBeenCalled();
 });
});
