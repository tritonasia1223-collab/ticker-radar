import type {Segment} from './meeting-workflow.js';
export type OwnedPart={partNo:number;coreStartMs:number;coreEndMs:number;words:Segment[]};
const normalized=(text:string)=>text.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,'').toLowerCase();
export function mergeOwnedParts(parts:OwnedPart[]){
 const result:Segment[]=[],warnings:any[]=[];
 for(const [index,part] of parts.entries()){
  let owned=part.words.filter(w=>w.start_ms===null||w.end_ms===null||((w.start_ms+w.end_ms)/2>=part.coreStartMs&&(w.start_ms+w.end_ms)/2<part.coreEndMs));
  const timed=owned.filter(w=>w.start_ms!==null&&w.end_ms!==null),firstTime=timed.length?Math.min(...timed.map(w=>w.start_ms!)):part.coreEndMs,lastTime=timed.length?Math.max(...timed.map(w=>w.end_ms!)):part.coreStartMs;
  const prefix:Segment[]=[],suffix:Segment[]=[];
  for(const neighbor of [parts[index-1],parts[index+1]].filter(Boolean)){
   const recovered=neighbor.words.filter(w=>w.start_ms!==null&&w.end_ms!==null&&(w.start_ms+w.end_ms)/2>=part.coreStartMs&&(w.start_ms+w.end_ms)/2<part.coreEndMs&&(w.end_ms<=firstTime||w.start_ms>=lastTime));
   for(const word of recovered)(word.end_ms!<=firstTime?prefix:suffix).push(word);
   if(recovered.length)warnings.push({kind:'overlap_context_recovered',ownerPartNo:part.partNo,sourcePartNo:neighbor.partNo,wordIds:recovered.map(w=>w.segment_id)});
  }
  owned=prefix.concat(owned,suffix);
  let duplicates=0;
  // Only a matching timed suffix/prefix of >=3 words may be removed. Repeated
  // sentences elsewhere in the meeting or repetitions within one part survive.
  for(let n=Math.min(30,result.length,owned.length);n>=3;n--){const left=result.slice(-n),right=owned.slice(0,n);if(left.every((a,i)=>a.start_ms!==null&&right[i].start_ms!==null&&a.end_ms!==null&&right[i].end_ms!==null&&normalized(a.text)!==''&&normalized(a.text)===normalized(right[i].text)&&Math.abs(a.start_ms-right[i].start_ms!)<=800&&Math.min(a.end_ms,right[i].end_ms!)>Math.max(a.start_ms,right[i].start_ms!))){duplicates=n;break;}}
  if(duplicates)warnings.push({kind:'overlap_duplicate_words',partNo:part.partNo,removed:duplicates,rule:'at_least_three_matching_overlapping_timed_words'});
  const next=owned.slice(duplicates),last=result.at(-1),first=next[0];
  if(last?.end_ms!==null&&first?.start_ms!==null&&last?.end_ms!==undefined&&first?.start_ms!==undefined&&first.start_ms<last.end_ms-200)warnings.push({kind:'unresolved_boundary_overlap',partNo:part.partNo,previousSegmentId:last.segment_id,nextSegmentId:first.segment_id,startMs:first.start_ms,endMs:last.end_ms,textPreserved:true});
  result.push(...next);
 }
 const grouped:Segment[]=[];
 for(const word of result){const prior=grouped.at(-1);if(prior&&word.speaker===prior.speaker&&word.start_ms!==null&&prior.start_ms!==null&&prior.end_ms!==null&&word.end_ms!==null&&word.start_ms>=prior.start_ms&&word.start_ms-prior.end_ms<=800&&word.end_ms-prior.start_ms<=30000&&prior.text.length+word.text.length<=6000){prior.text+=word.text;prior.end_ms=Math.max(prior.end_ms,word.end_ms);}else grouped.push({...word});}
 return {segments:grouped.map((s,i)=>({...s,seq:i+1})),body:result.map(s=>s.text).join(''),warnings,wordCount:result.length};
}
