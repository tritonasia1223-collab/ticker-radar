import {describe,it,expect} from 'vitest';
import {acousticFindings,summarizeQuality,repairWindow,mergeRepair} from '../shared/meeting-quality';
import type {Segment} from '../shared/meeting-workflow';
const segment=(id:string,start:number,end:number,text='증가와 감소를 원음으로 확인한다.'):Segment=>({segment_id:id,seq:1,speaker:'화자 A',start_ms:start,end_ms:end,text});
describe('acoustic evidence and immutable partial repairs',()=>{
 it('distinguishes the same two-minute blank containing speech from actual silence',()=>{
  const segments=[segment('a',0,10000),segment('b',140000,150000)];
  const silence=acousticFindings([{start_ms:0,end_ms:10000},{start_ms:140000,end_ms:150000}],segments,150000);
  expect(silence.filter(x=>x.type==='missing_speech')).toHaveLength(0);
  const missing=acousticFindings([{start_ms:0,end_ms:10000},{start_ms:20000,end_ms:50000},{start_ms:55000,end_ms:120000},{start_ms:140000,end_ms:150000}],segments,150000).filter(x=>x.type==='missing_speech');
  expect(missing).toHaveLength(1);expect(missing[0].details.speech_ms).toBe(95000);expect(missing[0].previous_segment_id).toBe('a');expect(missing[0].next_segment_id).toBe('b');
 });
 it('checks recording start/end and retains timestamp problems as findings',()=>{
  const findings=acousticFindings([{start_ms:0,end_ms:30000}],[segment('a',10000,15000),segment('b',5000,9000)],30000);
  expect(findings.filter(x=>x.type==='missing_speech').length).toBeGreaterThanOrEqual(2);expect(findings.some(x=>x.type==='timestamp')).toBe(true);
 });
 it('automatic pass and human review are independent; deferred issues remain unresolved',()=>{
  expect(summarizeQuality([{type:'missing_speech',status:'normal'}],true).status).toBe('passed');
  expect(summarizeQuality([{type:'semantic',status:'deferred'}],true).status).toBe('needs_review');
  expect(summarizeQuality([],false).completed).toBe(false);
 });
 it('expands repair to whole utterances and keeps every repeated genuine utterance outside the replacement',()=>{
  const old=[segment('a',0,10000,'반복'),segment('b',10000,20000,'반복'),segment('c',30000,40000,'반복')];
  const window=repairWindow(old,{start_ms:12000,end_ms:15000},40000,0);expect(window.start_ms).toBe(10000);expect(window.end_ms).toBe(20000);
  const replacement=segment('repair_job_1',10000,20000,'복구한 원음 발언');const result=mergeRepair(old,[replacement],window);
  expect(result.map(x=>x.text)).toEqual(['반복','복구한 원음 발언','반복']);expect(old[1].text).toBe('반복');expect(result[2].segment_id).toBe('c');
 });
 it('rejects approximate text cuts and invalid/already used replacement IDs',()=>{
  const old=[segment('a',0,10000),segment('b',10000,20000)];
  expect(()=>mergeRepair(old,[],{start_ms:5000,end_ms:10000})).toThrow('REPAIR_BOUNDARY_CUTS_UTTERANCE');
  expect(()=>mergeRepair(old,[segment('b',0,10000)],{start_ms:0,end_ms:10000})).toThrow('REPAIR_SEGMENT_ID_COLLISION');
 });
});
