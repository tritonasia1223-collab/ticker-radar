import type {Segment} from './meeting-workflow.js';
export type TimeRange={start_ms:number;end_ms:number};
export type QualityFinding=TimeRange&{type:'missing_speech'|'speech_in_silence'|'sparse_transcript'|'timestamp'|'semantic'|'boundary_conflict'|'citation_validation';details:Record<string,any>;previous_segment_id?:string;next_segment_id?:string};
export const QUALITY_ALGORITHM='silero-6-coverage-v1';
export const qualityLabels:Record<string,string>={not_checked:'미검사',queued:'품질 검사 대기',checking:'품질 검사 중',passed:'검증 통과',missing_speech:'누락 의심',needs_review:'검토 필요',failed:'품질 검사 실패'};
export function unionRanges(ranges:TimeRange[],padding=0,duration=Infinity){
 const result:TimeRange[]=[];
 for(const r of ranges.filter(r=>Number.isFinite(r.start_ms)&&Number.isFinite(r.end_ms)&&r.end_ms>r.start_ms).map(r=>({start_ms:Math.max(0,r.start_ms-padding),end_ms:Math.min(duration,r.end_ms+padding)})).sort((a,b)=>a.start_ms-b.start_ms)){
  const prior=result.at(-1);if(prior&&r.start_ms<=prior.end_ms)prior.end_ms=Math.max(prior.end_ms,r.end_ms);else result.push({...r});
 }return result;
}
export const rangeOverlap=(a:TimeRange,b:TimeRange)=>Math.max(0,Math.min(a.end_ms,b.end_ms)-Math.max(a.start_ms,b.start_ms));
export const speechIn=(speech:TimeRange[],r:TimeRange)=>speech.reduce((n,s)=>n+rangeOverlap(s,r),0);
export function subtractRanges(source:TimeRange[],covered:TimeRange[]){
 const result:TimeRange[]=[];let index=0;
 for(const sourceRange of source){let at=sourceRange.start_ms;while(index<covered.length&&covered[index].end_ms<=at)index++;
  for(let j=index;j<covered.length&&covered[j].start_ms<sourceRange.end_ms;j++){if(covered[j].start_ms>at)result.push({start_ms:at,end_ms:Math.min(sourceRange.end_ms,covered[j].start_ms)});at=Math.max(at,covered[j].end_ms);if(at>=sourceRange.end_ms)break;}
  if(at<sourceRange.end_ms)result.push({start_ms:at,end_ms:sourceRange.end_ms});
 }return result;
}
export function acousticFindings(speechInput:TimeRange[],segments:Segment[],durationMs:number):QualityFinding[]{
 const speech=unionRanges(speechInput,0,durationMs),timed=segments.filter(s=>s.start_ms!==null&&s.end_ms!==null).map(s=>({...s,start_ms:s.start_ms!,end_ms:s.end_ms!}));
 if(!timed.length&&segments.length)return [{type:'timestamp',start_ms:0,end_ms:durationMs,details:{claim:'transcript_has_no_audio_alignment',audio_coverage_unknown:true}}];
 const covered=unionRanges(timed,350,durationMs),missing=subtractRanges(speech,covered),groups:(TimeRange&{speech_ms:number})[]=[];
 for(const r of missing){const prior=groups.at(-1);if(prior&&!covered.some(c=>c.start_ms<r.start_ms&&c.end_ms>prior.end_ms)){prior.end_ms=r.end_ms;prior.speech_ms+=r.end_ms-r.start_ms;}else groups.push({...r,speech_ms:r.end_ms-r.start_ms});}
 const findings:QualityFinding[]=groups.filter(r=>r.speech_ms>=2000&&r.end_ms-r.start_ms>=2500).map(r=>{
  const previous=timed.filter(s=>s.end_ms<=r.start_ms).sort((a,b)=>b.end_ms-a.end_ms)[0],next=timed.filter(s=>s.start_ms>=r.end_ms).sort((a,b)=>a.start_ms-b.start_ms)[0];
  return {...r,type:'missing_speech',previous_segment_id:previous?.segment_id,next_segment_id:next?.segment_id,details:{detector:'Silero VAD',speech_ms:r.speech_ms,span_ms:r.end_ms-r.start_ms,claim:'suspected_untranscribed_speech',automatically_confirmed_omission:false}};
 });
 let previousStart=-1;
 for(const s of segments){
  if(s.start_ms===null||s.end_ms===null){findings.push({type:'timestamp',start_ms:0,end_ms:0,details:{segment_id:s.segment_id,reason:'untimed_text'}});continue;}
  if(s.start_ms<0||s.end_ms<=s.start_ms||s.end_ms>durationMs+30||s.start_ms<previousStart-300)findings.push({type:'timestamp',start_ms:s.start_ms,end_ms:s.end_ms,details:{segment_id:s.segment_id,reason:s.start_ms<previousStart-300?'time_regression':'invalid_bounds'}});
  previousStart=s.start_ms;
  const voice=speechIn(speech,{start_ms:s.start_ms,end_ms:s.end_ms}),length=s.end_ms-s.start_ms,characters=s.text.replace(/\s/g,'').length;
  if(length>=5000&&voice/length<.15)findings.push({type:'speech_in_silence',start_ms:s.start_ms,end_ms:s.end_ms,details:{segment_id:s.segment_id,speech_ms:voice,ratio:voice/length,claim:'requires_listening_review'}});
  if(voice>=15000&&characters/(voice/1000)<.8)findings.push({type:'sparse_transcript',start_ms:s.start_ms,end_ms:s.end_ms,details:{segment_id:s.segment_id,speech_ms:voice,characters,claim:'possible_compression_or_alignment_error'}});
 }return findings;
}
export function summarizeQuality(issues:{type:string;status?:string}[],completed:boolean){
 const unresolved=issues.filter(i=>!['resolved','normal'].includes(i.status??'unresolved'));
 const count=(type:string)=>unresolved.filter(i=>i.type===type).length;
 return {completed,missing_speech_count:count('missing_speech'),semantic_warning_count:count('semantic'),timestamp_warning_count:count('timestamp')+count('boundary_conflict'),citation_validation_warning_count:count('citation_validation'),other_warning_count:unresolved.filter(i=>['sparse_transcript','speech_in_silence','citation_validation'].includes(i.type)).length,unresolved_issue_count:unresolved.length,status:!completed?'checking':count('missing_speech')?'missing_speech':unresolved.length?'needs_review':'passed'};
}
export function repairWindow(segments:Segment[],requested:TimeRange,durationMs:number,contextMs=15000){
 let start=Math.max(0,requested.start_ms-contextMs),end=Math.min(durationMs,requested.end_ms+contextMs);
 // Replace complete existing utterances, never silently cut their text at an
 // approximate character position. The preview exposes the expanded cost.
 for(let pass=0;pass<segments.length+1;pass++){const before=[start,end];for(const s of segments)if(s.start_ms!==null&&s.end_ms!==null&&s.start_ms<end&&s.end_ms>start){start=Math.min(start,s.start_ms);end=Math.max(end,s.end_ms);}if(before[0]===start&&before[1]===end)break;}
 if(end-start>8*60000)throw Error('REPAIR_WINDOW_TOO_WIDE');
 return {start_ms:start,end_ms:end,requested,context_ms:contextMs};
}
export function mergeRepair(base:Segment[],replacement:Segment[],window:TimeRange):Segment[]{
 if(base.some(s=>s.start_ms===null||s.end_ms===null))throw Error('UNTIMED_BASE_REQUIRES_MANUAL_MERGE');
 const before=base.filter(s=>s.end_ms!<=window.start_ms),after=base.filter(s=>s.start_ms!>=window.end_ms);
 if(base.some(s=>s.start_ms!<window.start_ms&&s.end_ms!>window.start_ms||s.start_ms!<window.end_ms&&s.end_ms!>window.end_ms))throw Error('REPAIR_BOUNDARY_CUTS_UTTERANCE');
 if(replacement.some(s=>s.start_ms===null||s.end_ms===null||s.start_ms<window.start_ms||s.end_ms>window.end_ms+30))throw Error('REPAIR_ALIGNMENT_OUTSIDE_WINDOW');
 // Repeated words/sentences are retained. The disjoint audio windows, rather
 // than a global text de-duplicator, establish which utterances to replace.
 const ids=new Set(before.concat(after).map(s=>s.segment_id));for(const s of replacement){if(ids.has(s.segment_id))throw Error('REPAIR_SEGMENT_ID_COLLISION');ids.add(s.segment_id);}
 return before.concat(replacement,after).map((s,i)=>({...s,seq:i+1}));
}
