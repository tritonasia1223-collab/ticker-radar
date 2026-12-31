import type {QueryClient} from '@tanstack/react-query';
import type {MeetingPage} from '@shared/meetings';

export class MeetingApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function meetingRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/meetings${url}`, options);
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new MeetingApiError(response.status, data?.error || "회의 기록을 불러오지 못했습니다.");
  return data as T;
}
export const meetingPost = <T,>(url: string, data?: unknown) => meetingRequest<T>(url, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data ?? {}),
});
export const meetingQueryOptions = { staleTime: 0, gcTime: 0, refetchOnMount: true, retry: false } as const;
// Keep only list summaries while navigating. Every return still checks the server.
export const meetingListQueryOptions = { ...meetingQueryOptions, gcTime: 5 * 60 * 1000 } as const;
export const MEETING_LIST_SNAPSHOT_KEY='fiscus-meeting-list-summary-v1';
const snapshotTtl=5*60*1000,snapshotLimit=256*1024;
type SnapshotStorage=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
type ListPage=MeetingPage&{items:any[]};
const object=(value:unknown):Record<string,any>=>{if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid summary');return value;};
const text=(value:unknown,max=200)=>{if(typeof value!=='string'||value.length>max)throw Error('Invalid summary text');return value;};
const count=(value:unknown)=>{if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0)throw Error('Invalid summary count');return value;};
const uuid=(value:unknown)=>{const id=text(value,36);if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))throw Error('Invalid summary ID');return id;};
const duration=(value:unknown)=>value===null?null:count(value);
// This whitelist deliberately excludes transcript matches, bodies, notes and file URLs.
function summaryPage(value:unknown):ListPage{
 const page=object(value),total=count(page.total),totalPages=count(page.totalPages),number=count(page.page);
 if(page.pageSize!==15||totalPages!==Math.max(1,Math.ceil(total/15))||number<1||number>totalPages||typeof page.uploadEnabled!=='boolean'||!Array.isArray(page.items)||page.items.length!==Math.min(15,total-(number-1)*15))throw Error('Invalid summary page');
 const items=page.items.map((value:unknown)=>{
  const item=object(value);if(item.deletedAt!=null||typeof item.researchEnabled!=='boolean'||!Array.isArray(item.topics)||item.topics.length>30||!Array.isArray(item.recordings)||item.recordings.length>500)throw Error('Invalid public summary');
  const uploadedAt=text(item.uploadedAt,40),meetingDate=item.meetingDate===null?null:text(item.meetingDate,10);if(!Number.isFinite(Date.parse(uploadedAt))||meetingDate!==null&&!/^\d{4}-\d{2}-\d{2}$/.test(meetingDate))throw Error('Invalid summary date');
  const recordings=item.recordings.map((value:unknown)=>{const r=object(value);if(!['available','missing'].includes(r.audioStatus)||!['none','queued','running','ready','failed'].includes(r.transcriptionStatus)||count(r.partNo)<1)throw Error('Invalid recording summary');return {id:uuid(r.id),partNo:r.partNo,originalName:text(r.originalName,300),audioStatus:r.audioStatus,byteSize:count(r.byteSize),durationMs:duration(r.durationMs),activeVersion:duration(r.activeVersion),qualityStatus:typeof r.qualityStatus==='string'?text(r.qualityStatus,40):'not_checked',qualitySummary:r.qualitySummary&&typeof r.qualitySummary==='object'?{unresolved_issue_count:count(r.qualitySummary.unresolved_issue_count??0)}:null,transcriptionStatus:r.transcriptionStatus,transcriptionBlockedReason:r.transcriptionBlockedReason==null?null:text(r.transcriptionBlockedReason,100),transcriptionJobId:r.transcriptionJobId==null?null:uuid(r.transcriptionJobId)};});
  const fileCount=count(item.fileCount);if(fileCount<1||recordings.length!==fileCount)throw Error('Incomplete recording summary');
  return {id:uuid(item.id),title:text(item.title),meetingDate,uploadedAt,version:count(item.version),topics:item.topics.map((v:unknown)=>text(v,80)),researchEnabled:item.researchEnabled,deletedAt:null,fileCount,byteSize:count(item.byteSize),durationMs:duration(item.durationMs),originalName:text(item.originalName,300),transcriptCount:count(item.transcriptCount),reviewedCount:count(item.reviewedCount),transcriptionJobState:item.transcriptionJobState==null?null:text(item.transcriptionJobState,40),recordings};
 });
 return {items,page:number,pageSize:15,total,totalPages,uploadEnabled:page.uploadEnabled};
}
const publicParams=(params:string)=>params.length<=2000&&new URLSearchParams(params).getAll('trash').every(value=>value==='false');
export function readMeetingListSnapshot(params:string,storage?:SnapshotStorage,now=Date.now()):{data:ListPage;savedAt:number}|undefined{
 try{if(!publicParams(params))return;const raw=(storage??sessionStorage).getItem(MEETING_LIST_SNAPSHOT_KEY);if(!raw||raw.length>snapshotLimit||new TextEncoder().encode(raw).byteLength>snapshotLimit)return;const snapshot=object(JSON.parse(raw));if(snapshot.version!==1||snapshot.params!==params||typeof snapshot.savedAt!=='number'||!Number.isFinite(snapshot.savedAt)||snapshot.savedAt>now||now-snapshot.savedAt>snapshotTtl)return;return {data:summaryPage(snapshot.data),savedAt:snapshot.savedAt};}catch{return;}
}
export function writeMeetingListSnapshot(params:string,data:unknown,storage?:SnapshotStorage,now=Date.now()){
 try{if(!publicParams(params))return;const target=storage??sessionStorage,raw=JSON.stringify({version:1,params,savedAt:now,data:summaryPage(data)});if(new TextEncoder().encode(raw).byteLength>snapshotLimit){target.removeItem(MEETING_LIST_SNAPSHOT_KEY);return;}target.setItem(MEETING_LIST_SNAPSHOT_KEY,raw);}catch{/* A display cache cannot prevent a server read. */}
}
export function clearMeetingListSnapshot(storage?:SnapshotStorage){try{(storage??sessionStorage).removeItem(MEETING_LIST_SNAPSHOT_KEY);}catch{/* Storage can be disabled. */}}
export async function clearMeetingTrashCache(client:QueryClient) {
  const filters={predicate:(query:{queryKey:readonly unknown[]})=>{
    const key=query.queryKey,options=key[3];
    return key[0]==='meetings'&&key[1]==='list'&&!!options&&typeof options==='object'&&(options as {trash?:string}).trash==='true';
  }};
  await client.cancelQueries(filters);
  client.removeQueries(filters);
}
export function uploadLocalRecording(id: string, file: File, contentType: string, progress: (n: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", `/api/meetings/${id}/file`);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = event => { if (event.lengthComputable) progress(Math.round(event.loaded / event.total * 100)); };
    xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("파일을 전송하지 못했습니다. 다시 시도하세요."));
    xhr.onerror = () => reject(new Error("연결이 끊겼습니다. 다시 시도하세요."));
    xhr.send(file);
  });
}
