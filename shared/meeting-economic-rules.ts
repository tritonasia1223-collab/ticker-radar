// Cheap, flag-only checks complement the probabilistic AI verifier. They never
// determine what was actually spoken and never rewrite any source text.
import type {Segment} from './meeting-workflow.js';
import type {QualityFinding} from './meeting-quality.js';
export function economicDirectionWarnings(segments:Segment[]):QualityFinding[]{const findings:QualityFinding[]=[];
 for(let i=0;i<segments.length;i++){const s=segments[i];if(!/적자/.test(s.text))continue;const up=/적자[^.!?\n]{0,35}(?:늘어|늘었|증가|확대|악화)/.test(s.text),down=/적자[^.!?\n]{0,35}(?:줄어|줄었|감소|축소|개선)/.test(s.text);if(up===down)continue;
 const context=segments.slice(i,i+4).filter(t=>s.start_ms===null||t.start_ms===null||t.start_ms-s.start_ms<90000),text=context.map(t=>t.text).join(' '),matches=[...text.matchAll(/마이너스\s*([\d,]+(?:\.\d+)?)\s*(억|조|만|천)?\s*(달러|원|%|퍼센트)/g)];if(matches.length<2)continue;const [a,b]=matches;if(a[2]!==b[2]||a[3]!==b[3])continue;const first=Number(a[1].replaceAll(',','')),next=Number(b[1].replaceAll(',',''));if(!Number.isFinite(first)||!Number.isFinite(next)||first===next)continue;
 if(up&&next<first||down&&next>first)findings.push({type:'semantic',start_ms:s.start_ms??0,end_ms:s.end_ms??1,previous_segment_id:s.segment_id,details:{claim:'suspected_semantic_anomaly',rule:'deficit_magnitude_direction_v1',category:'direction',quote:s.text,context_segment_ids:context.map(t=>t.segment_id),number_evidence:[a[0],b[0]],reason:'적자 규모를 설명하는 증감 표현과 뒤따르는 동일 단위 음수의 절댓값 변화가 충돌할 가능성이 있습니다. 실제 발언 또는 수치가 잘못됐을 수도 있으므로 원음을 확인하세요.',audio_verified:false,automatic_correction:false}});
 }return findings;
}
