import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { meetingPost, meetingRequest, meetingQueryOptions, MeetingApiError } from "@/lib/meetings-api";
import { archiveJson } from "@/lib/archive-api";
import { MAX_TRANSCRIPT_BYTES, transcriptUploadSchema } from "@shared/transcript-upload";
import { transcriptTime, type TranscriptPage } from "@shared/archive";

export default function MeetingTranscript({ id, title, date, initialVersion, initialSegment }: { id:string;title:string;date:string|null;initialVersion?:number;initialSegment?:string }) {
  const [selected,setSelected] = useState(initialVersion ?? 0);
  const initialSeq = Number(/^seg_(\d+)$/.exec(initialSegment ?? "")?.[1] ?? 1);
  const [offset,setOffset] = useState(Math.floor((initialSeq-1)/100)*100);
  const [importOpen,setImportOpen] = useState(false), [text,setText] = useState(""), [fileName,setFileName] = useState("");
  const [requestId,setRequestId] = useState(crypto.randomUUID()), [busy,setBusy] = useState(false), [error,setError] = useState(""), [notice,setNotice] = useState("");
  const [conflict,setConflict] = useState(false);
  const versions = useQuery({queryKey:["meetings","transcript-versions",id],queryFn:({signal})=>meetingRequest<{version:number;source:string;createdAt:string}[]>(`/${id}/transcripts`,{signal}),...meetingQueryOptions});
  const version = selected || versions.data?.[0]?.version || 0;
  useEffect(()=>{if(!selected && versions.data?.[0])setSelected(versions.data[0].version);},[selected,versions.data]);
  const transcript = useQuery({queryKey:["meetings","transcript",id,version,offset],queryFn:({signal})=>archiveJson<TranscriptPage>(`/api/v1/recordings/${id}/transcript?version=${version}&cursor=${offset}&limit=100`,signal),enabled:version>0,...meetingQueryOptions});
  useEffect(()=> { if (transcript.data && initialSegment) document.getElementById(`transcript-${initialSegment}`)?.scrollIntoView({block:"center"}); },[transcript.data,initialSegment]);
  const copySource = async (segmentId:string) => {
    const source = `${title} | 회의일 ${date ?? "미상"} | 자료 ${id} | 전사 v${version} | ${segmentId} | 외부 제공 · 미검수\n${window.location.origin}/#/meetings/${id}/transcript/${version}/${encodeURIComponent(segmentId)}\n원본 ${window.location.origin}/api/v1/recordings/${id}/audio`;
    try { await navigator.clipboard.writeText(source); setNotice("버전과 구간이 고정된 출처를 복사했습니다."); } catch { setNotice("출처를 복사하지 못했습니다. 전사문을 Markdown으로 내려받아 확인하세요."); }
  };
  const save = async () => {
    setError(""); setBusy(true);
    try {
      const data = transcriptUploadSchema.parse({id:requestId,baseVersion:versions.data?.[0]?.version ?? 0,text});
      const saved = await meetingPost<{version:number;duplicate:boolean}>(`/${id}/transcripts`,data);
      setSelected(saved.version); setOffset(0); setImportOpen(false); setText(""); setFileName(""); setRequestId(crypto.randomUUID());
      setNotice(saved.duplicate ? "이미 보관된 동일한 전사문을 열었습니다." : "외부 전사문을 새 버전으로 보관했습니다. 원음 자동 대조나 AI 분석은 수행하지 않았습니다.");
      await versions.refetch();
    } catch (cause:any) {
      setError(cause?.issues?.[0]?.message || cause.message || "전사문을 저장하지 못했습니다.");
      if (cause instanceof MeetingApiError && cause.status===409) { setConflict(true); await versions.refetch(); }
    } finally {setBusy(false);}
  };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" onClick={()=>{setImportOpen(true);setError("");}}>전사문 가져오기</Button>{versions.isError && <Button size="sm" variant="outline" onClick={()=>versions.refetch()}>다시 불러오기</Button>}{!!versions.data?.length && <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">전사 버전<select aria-label="전사 버전" value={version} onChange={event=>{setSelected(Number(event.target.value));setOffset(0);}} className="h-8 rounded-md border bg-background px-2 text-foreground">{versions.data.map(item=><option key={item.version} value={item.version}>v{item.version} · 외부 제공</option>)}</select></label>}</div>
    {notice && <p role="status" className="text-xs leading-5 text-muted-foreground">{notice}</p>}
    {versions.isPending ? <p role="status" className="text-sm text-muted-foreground">전사문을 확인하는 중입니다.</p> : versions.isError ? <p role="alert" className="text-sm text-destructive">{versions.error.message}</p> : !version ? <p className="text-sm leading-6 text-muted-foreground">등록된 전사문이 없습니다. 갖고 있는 TXT 파일을 가져올 수 있습니다. 자동 전사는 추후 연결할 예정입니다.</p> : <>
      <div className="flex flex-wrap items-center gap-3 text-xs"><span className="text-muted-foreground">외부 제공 · 미검수 · 화자와 시각은 임의로 만들지 않습니다.</span>{["txt","md","json"].map(format=><a key={format} className="text-primary underline underline-offset-2" href={`/api/v1/recordings/${id}/transcript?version=${version}&format=${format}&download=true`}>{format.toUpperCase()} 받기</a>)}</div>
      {transcript.isPending ? <p role="status" className="text-sm text-muted-foreground">구간을 불러오는 중입니다.</p> : transcript.isError ? <p role="alert" className="text-sm text-destructive">{transcript.error.message}</p> : <div className="divide-y rounded-lg border">{transcript.data?.segments.map(segment=><section key={segment.segment_id} id={`transcript-${segment.segment_id}`} className={`space-y-2 p-4 ${initialSegment===segment.segment_id?"bg-primary/5":""}`}><div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>{segment.seq}. {segment.speaker ?? "화자 미지정"} · {transcriptTime(segment.start_ms)}</span><button type="button" onClick={()=>void copySource(segment.segment_id)} className="text-primary underline underline-offset-2">출처 복사</button></div><p className="whitespace-pre-wrap break-words text-sm leading-7">{segment.text}</p></section>)}</div>}
      <div className="flex items-center justify-between gap-2"><Button size="sm" variant="outline" disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-100))}>이전 구간</Button><span className="text-xs text-muted-foreground">{offset+1}번째 구간부터</span><Button size="sm" variant="outline" disabled={!transcript.data?.next_cursor} onClick={()=>setOffset(Number(transcript.data!.next_cursor))}>다음 구간</Button></div>
    </>}
    <Dialog open={importOpen} onOpenChange={open=>{if(!busy)setImportOpen(open);}}><DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto" onPointerDownOutside={event=>event.preventDefault()} onEscapeKeyDown={event=>{if(busy)event.preventDefault();}}><DialogHeader><DialogTitle>외부 전사문 가져오기</DialogTitle><DialogDescription>UTF-8 TXT 파일을 새 버전으로 보관합니다. 기존 버전은 바꾸지 않으며, 이 작업은 자동 전사나 원음 검증이 아닙니다.</DialogDescription></DialogHeader>
      <label className="space-y-2 text-sm"><span>전사문 파일 · 최대 1MB</span><input type="file" accept=".txt,text/plain" disabled={busy} aria-label="전사문 파일" className="block w-full text-sm" onChange={async event=>{const file=event.target.files?.[0];if(!file)return;setError("");setConflict(false);try{if(file.size>MAX_TRANSCRIPT_BYTES)throw new Error("전사문은 1MB 이하여야 합니다.");const body=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());transcriptUploadSchema.parse({id:requestId,baseVersion:0,text:body});setText(body);setFileName(file.name);setRequestId(crypto.randomUUID());}catch(cause:any){setText("");setError(cause?.issues?.[0]?.message||"올바른 UTF-8 TXT 파일을 선택하세요.");}}}/></label>
      {text && <div className="space-y-2"><p className="break-all text-xs text-muted-foreground">{fileName} · 앞 2,000자 미리보기</p><pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border p-3 text-xs leading-6">{text.slice(0,2000)}</pre></div>}
      {error && <p role="alert" className="text-sm leading-6 text-destructive">{error}</p>}{conflict && <Button variant="outline" onClick={()=>{setSelected(versions.data?.[0]?.version??0);setOffset(0);setConflict(false);setImportOpen(false);}}>최신 버전 먼저 확인</Button>}
      <Button disabled={busy||!text||conflict} onClick={()=>void save()}>{busy?"전사문 저장 중":"새 버전으로 보관"}</Button>
    </DialogContent></Dialog>
  </div>;
}
