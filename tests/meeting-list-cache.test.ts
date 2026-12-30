import {afterEach,expect,it} from 'vitest';
import {QueryClient,QueryObserver} from '@tanstack/react-query';
import {meetingListQueryOptions,readMeetingListSnapshot,writeMeetingListSnapshot,clearMeetingTrashCache,MEETING_LIST_SNAPSHOT_KEY} from '../client/src/lib/meetings-api';

const clients:QueryClient[]=[];
const client=()=>{const value=new QueryClient({defaultOptions:{queries:{retry:false}}});clients.push(value);return value;};
afterEach(()=>{for(const value of clients.splice(0))value.clear();});
const id='234bb8fc-f6da-4647-9378-a0137f47602a';
const page=()=>({page:1,pageSize:15,total:1,totalPages:1,uploadEnabled:true,items:[{id,title:'회의',meetingDate:'2026-06-25',uploadedAt:'2026-06-25T03:00:00.000Z',version:1,topics:['경제'],researchEnabled:true,deletedAt:null,fileCount:1,byteSize:72492994,durationMs:4443515,originalName:'회의.m4a',transcriptCount:0,reviewedCount:0,transcriptionJobState:'awaiting_configuration',recordings:[{id,partNo:1,originalName:'회의.m4a',audioStatus:'available',byteSize:72492994,durationMs:4443515,activeVersion:null,transcriptionStatus:'queued',transcriptionBlockedReason:'provider_not_configured',transcriptionJobId:id}]}]});
const memory=()=>{const values=new Map<string,string>();return {getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);},removeItem:(key:string)=>{values.delete(key);}};};

it('shows the previous list immediately on tab return while requesting fresh rows',async()=>{
 const cache=client(),key=['meetings','list',1,{trash:'false'}];let complete!:(value:string[])=>void,calls=0;
 const options={queryKey:key,queryFn:()=>++calls===1?Promise.resolve(['previous row']):new Promise<string[]>(done=>{complete=done;}),...meetingListQueryOptions};
 await cache.fetchQuery(options);
 const observer=new QueryObserver(cache,options),unsubscribe=observer.subscribe(()=>{}),result=observer.getCurrentResult();
 expect(calls).toBe(2);expect(result.data).toEqual(['previous row']);expect(result.isPending).toBe(false);expect(result.isFetching).toBe(true);
 complete(['new row']);await cache.getQueryCache().find({queryKey:key})?.promise;
 expect(observer.getCurrentResult().data).toEqual(['new row']);unsubscribe();
 expect(cache.getQueryData(key)).toEqual(['new row']);
});

it('restores a recent summary on browser refresh and still starts a background read',async()=>{
 const storage=memory(),now=Date.now();writeMeetingListSnapshot('page=1',page(),storage,now-1000);
 const saved=readMeetingListSnapshot('page=1',storage,now)!;expect(saved.savedAt).toBe(now-1000);
 const cache=client();let complete!:(value:ReturnType<typeof page>)=>void;
 const observer=new QueryObserver(cache,{queryKey:['meetings','list',1,{trash:'false'}],queryFn:()=>new Promise<ReturnType<typeof page>>(done=>{complete=done;}),initialData:saved.data,initialDataUpdatedAt:saved.savedAt,...meetingListQueryOptions});
 const unsubscribe=observer.subscribe(()=>{}),result=observer.getCurrentResult();
 expect(result.data?.items[0].title).toBe('회의');expect(result.isPending).toBe(false);expect(result.isFetching).toBe(true);
 complete(page());unsubscribe();
});

it('persists only one exact public page and omits transcript snippets, bodies and file URLs',()=>{
 const storage=memory(),data=page();Object.assign(data.items[0],{notes:'DO_NOT_STORE',body:'DO_NOT_STORE',match:{text:'DO_NOT_STORE'}});Object.assign(data.items[0].recordings[0],{transcript:'DO_NOT_STORE',audio_url:'DO_NOT_STORE'});
 writeMeetingListSnapshot('page=1&q=경제',data,storage,1000);
 expect(storage.getItem(MEETING_LIST_SNAPSHOT_KEY)).not.toContain('DO_NOT_STORE');
 expect(readMeetingListSnapshot('page=1&q=경제',storage,1001)?.data.items).toHaveLength(1);
 expect(readMeetingListSnapshot('page=2&q=경제',storage,1001)).toBeUndefined();
 expect(readMeetingListSnapshot('page=1&q=다른검색',storage,1001)).toBeUndefined();
 writeMeetingListSnapshot('page=1',data,storage,1002);
 expect(readMeetingListSnapshot('page=1&q=경제',storage,1003)).toBeUndefined();
 expect(readMeetingListSnapshot('page=1',storage,301003)).toBeUndefined();
 expect(readMeetingListSnapshot('page=1',storage,1001)).toBeUndefined();
});

it('ignores private, corrupt or oversized snapshots and disabled browser storage',()=>{
 const storage=memory();writeMeetingListSnapshot('page=1&trash=true',page(),storage,1000);expect(storage.getItem(MEETING_LIST_SNAPSHOT_KEY)).toBeNull();
 const data=page();Object.assign(data.items[0],{deletedAt:'2026-06-26T00:00:00Z'});writeMeetingListSnapshot('page=1',data,storage,1000);expect(storage.getItem(MEETING_LIST_SNAPSHOT_KEY)).toBeNull();
 storage.setItem(MEETING_LIST_SNAPSHOT_KEY,'{broken');expect(readMeetingListSnapshot('page=1',storage,1001)).toBeUndefined();
 storage.setItem(MEETING_LIST_SNAPSHOT_KEY,JSON.stringify({version:1,params:'page=1',savedAt:1000,data:{...page(),pageSize:150}}));expect(readMeetingListSnapshot('page=1',storage,1001)).toBeUndefined();
 const large=page();large.items[0].recordings=Array.from({length:500},()=>({...large.items[0].recordings[0],originalName:'가'.repeat(300)}));large.items[0].fileCount=500;
 writeMeetingListSnapshot('page=1',large,storage,1000);expect(storage.getItem(MEETING_LIST_SNAPSHOT_KEY)).toBeNull();
 const disabled={getItem:()=>{throw Error('disabled');},setItem:()=>{throw Error('disabled');},removeItem:()=>{throw Error('disabled');}};
 expect(()=>writeMeetingListSnapshot('page=1',page(),disabled)).not.toThrow();expect(readMeetingListSnapshot('page=1',disabled)).toBeUndefined();
});

it('cancels and removes private lists on loss of admin access without deleting public lists',async()=>{
 const cache=client(),privateKey=['meetings','list',1,{trash:'true'}],publicKey=['meetings','list',1,{trash:'false'}];
 cache.setQueryData(publicKey,['public row']);cache.setQueryData(privateKey,['private row']);let complete!:(value:string[])=>void;
 const pending=cache.fetchQuery({queryKey:privateKey,queryFn:({signal})=>{void signal.aborted;return new Promise<string[]>(done=>{complete=done;});}}).catch(()=>undefined);
 await clearMeetingTrashCache(cache);complete(['late private response']);await pending;
 expect(cache.getQueryData(privateKey)).toBeUndefined();expect(cache.getQueryData(publicKey)).toEqual(['public row']);
});
