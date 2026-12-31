import {describe,it,expect} from 'vitest';
import {mergeOwnedParts} from '../shared/transcript-overlap';
import type {Segment} from '../shared/meeting-workflow';
const word=(id:string,start:number,end:number,text:string):Segment=>({segment_id:id,seq:1,speaker:'조각 '+id[0]+' · 화자 0',start_ms:start,end_ms:end,text});
describe('timed overlap ownership',()=>{
 it('keeps genuine identical speech at different times',()=>{
  const merged=mergeOwnedParts([{partNo:1,coreStartMs:0,coreEndMs:10000,words:[word('1a',1000,2000,' 반복'),word('1b',6000,7000,' 반복')]},{partNo:2,coreStartMs:10000,coreEndMs:20000,words:[word('2a',11000,12000,' 반복')]}]);
  expect(merged.body).toBe(' 반복 반복 반복');expect(merged.wordCount).toBe(3);
 });
 it('uses neighboring overlap context when the owning chunk omits its final words',()=>{
  const merged=mergeOwnedParts([{partNo:1,coreStartMs:0,coreEndMs:10000,words:[word('1a',1000,2000,' 앞말')]},{partNo:2,coreStartMs:10000,coreEndMs:20000,words:[word('2a',8000,9000,' 복원'),word('2b',11000,12000,' 뒷말')]}]);
  expect(merged.body).toBe(' 앞말 복원 뒷말');expect(merged.warnings.some(w=>w.kind==='overlap_context_recovered')).toBe(true);
 });
 it('does not treat one repeated token as a certified duplicate',()=>{
  const merged=mergeOwnedParts([{partNo:1,coreStartMs:0,coreEndMs:10000,words:[word('1a',9000,10500,' 네')]},{partNo:2,coreStartMs:10000,coreEndMs:20000,words:[word('2a',9800,10800,' 네')]}]);
  expect(merged.wordCount).toBe(2);expect(merged.warnings.some(w=>w.kind==='unresolved_boundary_overlap')).toBe(true);
 });
});
