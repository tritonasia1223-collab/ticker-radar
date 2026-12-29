import { useState } from "react";
import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, Loader2, Play, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { meetingRequest, meetingQueryOptions } from "@/lib/meetings-api";
import { meetingPageNumber, recordingSize, type MeetingDetail as Detail } from "@shared/meetings";

export default function MeetingDetail() {
  const { id = "", page } = useParams<{ id: string; page?: string }>();
  // The keyed view resets the player when navigating directly between two records.
  return <MeetingDetailView key={id} id={id} page={meetingPageNumber(page)} />;
}
function MeetingDetailView({ id, page }: { id: string; page: number }) {
  const [player, setPlayer] = useState(false);
  const [playError, setPlayError] = useState(false);
  const query = useQuery({ queryKey: ["meetings", "detail", id], queryFn: ({ signal }) => meetingRequest<Detail>(`/${encodeURIComponent(id)}`, { signal }), ...meetingQueryOptions });
  const item = query.data;
  return <article className="mx-auto max-w-4xl space-y-6 p-4 md:p-8" data-testid="meeting-detail-page">
    <Link href={page === 1 ? "/meetings" : `/meetings/page/${page}`} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft size={16} /> 회의 목록</Link>
    {query.isPending ? <p role="status" className="flex items-center gap-2 py-12 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" /> 회의 기록을 불러오는 중입니다.</p>
      : query.isError ? <div role="alert" className="space-y-4 rounded-xl border p-6"><p className="text-sm text-muted-foreground">{query.error.message}</p><Button variant="outline" onClick={() => query.refetch()}><RefreshCw /> 다시 불러오기</Button></div>
      : item && <>
        <header><h1 className="break-words text-2xl font-semibold tracking-tight">{item.title}</h1><div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground"><span>{item.meetingDate ? `회의 날짜 ${item.meetingDate}` : "회의 날짜 미지정"}</span><span>업로드 {new Date(item.uploadedAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}</span></div></header>
        <section className="space-y-5 rounded-xl border bg-card p-5 md:p-6" aria-labelledby="meeting-original">
          <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0 flex-1"><h2 id="meeting-original" className="text-base font-semibold">녹음 원본</h2><p className="mt-2 break-all text-sm text-muted-foreground">{item.originalName}</p><p className="mt-1 text-xs text-muted-foreground">{recordingSize(item.byteSize)}</p></div><Button variant="outline" asChild><a href={`/api/meetings/${item.id}/file?download=1`}><Download /> 다운로드</a></Button></div>
          {!player ? <Button onClick={() => setPlayer(true)}><Play /> 녹음 재생</Button> : <audio controls autoPlay preload="none" className="w-full" src={`/api/meetings/${item.id}/file`} onError={() => setPlayError(true)} aria-label={`${item.title} 녹음`} />}
          {playError && <p role="status" className="text-sm text-muted-foreground">이 브라우저에서 재생하지 못했습니다. 원본을 다운로드해 확인하세요.</p>}
        </section>
        <div className="grid gap-4 sm:grid-cols-2">{["전사문", "AI 분석"].map(title => <section key={title} className="rounded-xl border border-dashed p-5"><div className="flex items-center justify-between gap-3"><h2 className="text-sm font-medium">{title}</h2><span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">준비 중</span></div><p className="mt-3 text-sm leading-6 text-muted-foreground">{title === "전사문" ? "이 회의의 전사문은 추후 이곳에서 확인할 수 있습니다." : "이 회의의 분석 결과는 추후 이곳에 모아둘 예정입니다."}</p></section>)}</div>
      </>}
  </article>;
}
