import {describe,it,expect,afterEach,vi} from 'vitest';
import {inferRecordingPart} from '../shared/meeting-upload';
import {dateOnly,transcriptDocumentSchema} from '../shared/meeting-workflow';
import {normalizeTranscription,analyzeText} from '../server/meetings/providers';
const segment={segment_id:'one',seq:1,speaker:null,start_ms:null,end_ms:null,text:'원문'};
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('meeting transcript provenance',()=>{
 it('suggests numbered splits without merging unrelated files',()=>{expect(inferRecordingPart('260702_미국경제-2.m4a')).toEqual({groupCandidate:'260702_미국경제',partNo:2});expect(inferRecordingPart('260827_대표님 질문.m4a')).toBe(null);});
 it('preserves genuine speaker alignment and original offsets',()=>{const [s]=normalizeTranscription({segments:[{start:10,end:100,text:'발언',diarization:{label:'A'}}]},'clova',590000,2,true);expect(s).toMatchObject({start_ms:590010,end_ms:590100,speaker:'조각 2 · 화자 A',segment_id:'part2_seg1'});});
 it('never fabricates OpenAI speaker/time fields',()=>{expect(normalizeTranscription({text:'발언\n\n반론'},'openai',10000,2,true)).toHaveLength(2);expect(normalizeTranscription({text:'발언'},'openai',10000,2,true)[0]).toMatchObject({speaker:null,start_ms:null,end_ms:null});});
 it('rejects invalid provider times instead of shifting them silently',()=>expect(()=>normalizeTranscription({segments:[{start:100,end:0,text:'발언'}]},'clova',0,1,false)).toThrow());
 it('rejects JSON pages with missing sequence ranges',()=>expect(transcriptDocumentSchema.safeParse({segments:[{...segment,seq:101}]}).success).toBe(false));
 it('rejects duplicate segment IDs',()=>expect(transcriptDocumentSchema.safeParse({segments:[segment,{...segment,seq:2}]}).success).toBe(false));
 it('rejects NUL and asymmetric timestamps',()=>{expect(transcriptDocumentSchema.safeParse({segments:[{...segment,text:'a\0b'}]}).success).toBe(false);expect(transcriptDocumentSchema.safeParse({segments:[{...segment,start_ms:0}]}).success).toBe(false);});
 it('accepts leap day and rejects invalid calendars',()=>{expect(dateOnly.safeParse('2028-02-29').success).toBe(true);expect(dateOnly.safeParse('2026-02-29').success).toBe(false);});
 it('keeps text-only transcript alignment unknown',()=>expect(transcriptDocumentSchema.parse({segments:[segment]}).segments[0].start_ms).toBe(null));
});

describe('grounded analysis boundaries',()=>{
 const recordingId='173db865-68eb-4a01-b75f-2fc147a6d169',sources=[{recordingId,version:1,segment:{...segment,text:'새 근거로 기존 가설을 확인한다.'}}];
 function provider(quote:string){vi.stubEnv('OPENAI_API_KEY','isolated-test-key');vi.stubEnv('MEETING_ANALYSIS_MODEL','isolated-model');vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({summary:'검토할 제안',candidates:[{kind:'methodology',claim:'기존 가설을 근거와 대조한다.',sources:[{recordingId,version:1,segmentId:'one',quote}]}]})}]}],usage:{input_tokens:10}}),{status:200})));}
 it('accepts exact source citations as proposals',async()=>{provider('기존 가설을 확인한다.');const result=await analyzeText(sources);expect(result.data.candidates[0].kind).toBe('methodology');expect(result.usage.input_tokens).toBe(10);});
 it('rejects invented quotes instead of publishing them',async()=>{provider('존재하지 않는 인용');await expect(analyzeText(sources)).rejects.toThrow('ANALYSIS_CITATION_INVALID');});
});
