import {useEffect,useSyncExternalStore} from 'react';
import {CollaborationEngine,indexedDraftStore,RemoteConflict,SaveRejected} from './cap-collab-engine';
import {SyncLifecycle} from './sync-lifecycle';
import {meetingApi,WorkflowError} from './meeting-client';
import type {Resource} from '@shared/cap-collaboration';
import type {MeetingView,MeetingDocument} from '@shared/meeting-workflow';
import {queryClient} from './queryClient';
const session=crypto.randomUUID();
const transport={read:(key:string)=>meetingApi<Resource>(`/${key.slice(8)}/resource`),send:async(op:any)=>{try{return await meetingApi<any>(`/${op.resource.slice(8)}/resource`,'PATCH',op);}catch(error){if(error instanceof WorkflowError){if(error.status===409&&error.detail?.current&&error.detail?.conflicts)throw new RemoteConflict(error.detail.current,error.detail.conflicts);if([400,413,410].includes(error.status))throw new SaveRejected(error.message);}throw error;}}};
export const meetingEngine=new CollaborationEngine(session,'회의창-'+session.slice(0,8),transport,indexedDraftStore('fiscus-meeting-collaboration'),resource=>{try{if(!meetingEngine.drafts.has(resource.key))localStorage.setItem('meeting-confirmed:'+resource.key,JSON.stringify(resource));}catch{}if(resource.doc)queryClient.setQueriesData<MeetingView>({queryKey:['meetings','detail']},old=>{if(!old||'meeting:'+old.id!==resource.key)return old;const doc=resource.doc as unknown as MeetingDocument;return {...old,doc,version:resource.version,recordings:[...old.recordings].sort((a,b)=>doc.recordingOrder.indexOf(a.id)-doc.recordingOrder.indexOf(b.id)).map((r,index)=>({...r,partNo:index+1}))};});},700);
const lifecycle=new SyncLifecycle(async(scopes,current)=>{for(const key of scopes){if(!meetingEngine.canReceive(key))continue;try{const resource=await transport.read(key);if(current()&&resource.version!==(meetingEngine.confirmed.get(key)?.version??-1))await meetingEngine.receive(resource);}catch{}}});
let initialized=false;
function start(){if(initialized)return;initialized=true;void meetingEngine.loadDrafts();const environment=()=>{lifecycle.setEnvironment(document.visibilityState!=='hidden',navigator.onLine);if(navigator.onLine)void meetingEngine.flushAll();};document.addEventListener('visibilitychange',()=>{environment();if(document.hidden)void meetingEngine.flushAll();});window.addEventListener('online',environment);window.addEventListener('offline',environment);window.addEventListener('beforeunload',event=>{if(meetingEngine.drafts.size){event.preventDefault();event.returnValue='';}});environment();}
export function useMeetingResource(view:MeetingView){useSyncExternalStore(meetingEngine.subscribe,meetingEngine.snapshot);const key='meeting:'+view.id;
  useEffect(()=>{start();const resource={key,version:view.version,doc:view.doc as any};try{const cached=JSON.parse(localStorage.getItem('meeting-confirmed:'+key)??'null');if(cached?.key===key&&typeof cached.version==='number')meetingEngine.seed(cached);}catch{}meetingEngine.seed(resource);void meetingEngine.receive(resource);return lifecycle.acquire(key);},[key,view.version]);
  return {key,doc:(meetingEngine.get(key)??view.doc) as unknown as MeetingDocument,draft:meetingEngine.drafts.get(key),recoverable:meetingEngine.recoverable.filter(d=>d.base.key===key),edit:(doc:MeetingDocument)=>meetingEngine.edit(key,doc as any),flush:()=>meetingEngine.flush(key)};
}
