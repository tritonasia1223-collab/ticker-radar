import { lazy, Suspense, useRef, useState } from "react";
import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, Loader2, Play, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { meetingRequest, meetingQueryOptions } from "@/lib/meetings-api";
import { meetingPageNumber, recordingSize, type MeetingDetail as Detail } from "@shared/meetings";
const MeetingTranscript = lazy(() => import("@/components/meetings/MeetingTranscript"));

export default function MeetingDetail() {
  const { id = "", page, version, segment } = useParams<{ id: string; page?: string; version?: string; segment?: string }>();
  // The keyed view resets the player when navigating directly between two records.
  return <MeetingDetailView key={`${id}:${version ?? ""}:${segment ?? ""}`} id={id} page={meetingPageNumber(page)} initialVersion={version && /^[1-9]\d{0,8}$/.test(version) ? Number(version) : undefined} initialSegment={segment} />;
}
function MeetingDetailView({ id, page, initialVersion, initialSegment }: { id: string; page: number; initialVersion?: number; initialSegment?: string }) {
  const [transcriptOpen, setTranscriptOpen] = useState(initialVersion != null);
  const [player, setPlayer] = useState(false);
  const [playError, setPlayError] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [rate, setRate] = useState(1);
  const [copyState, setCopyState] = useState("");
  const query = useQuery({ queryKey: ["meetings", "detail", id], queryFn: ({ signal }) => meetingRequest<Detail>(`/${encodeURIComponent(id)}`, { signal }), ...meetingQueryOptions });
  const item = query.data;
  const seek = (seconds: number) => {
    const audio = audioRef.current;
    if (audio && Number.isFinite(audio.duration)) audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + seconds));
  };
  const copyLinks = async () => {
    if (!item) return;
    const origin = window.location.origin;
    const text = `${item.title}\n회의 날짜: ${item.meetingDate ?? "미지정"}\n회의 상세: ${origin}/#/meetings/${item.id}\n회의 정보 JSON: ${origin}/api/v1/meetings/${item.id}\n녹음 원본: ${origin}/api/v1/recordings/${item.id}/audio\n원본 다운로드: ${origin}/api/v1/recordings/${item.id}/audio?download=true\n전체 자료 수집 안내: ${origin}/api/v1/readme`;
    try { await navigator.clipboard.writeText(text); setCopyState("자료 링크를 복사했습니다."); }
    catch { setCopyState("링크를 복사하지 못했습니다. 주소창의 회의 링크를 복사해 주세요."); }
  };
  return <article className="mx-auto max-w-4xl space-y-6 p-4 md:p-8" data-testid="meeting-detail-page">
    <Link href={page === 1 ? "/meetings" : `/meetings/page/${page}`} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft size={16} /> 회의 목록</Link>
    {query.isPending ? <p role="status" className="flex items-center gap-2 py-12 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" /> 회의 기록을 불러오는 중입니다.</p>
      : query.isError ? <div role="alert" className="space-y-4 rounded-xl border p-6"><p className="text-sm text-muted-foreground">{query.error.message}</p><Button variant="outline" onClick={() => query.refetch()}><RefreshCw /> 다시 불러오기</Button></div>
      : item && <>
        <header><h1 className="break-words text-2xl font-semibold tracking-tight">{item.title}</h1><div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground"><span>{item.meetingDate ? `회의 날짜 ${item.meetingDate}` : "회의 날짜 미지정"}</span><span>업로드 {new Date(item.uploadedAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}</span></div></header>
        <section className="space-y-5 rounded-xl border bg-card p-5 md:p-6" aria-labelledby="meeting-original">
          <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0 flex-1"><h2 id="meeting-original" className="text-base font-semibold">녹음 원본</h2><p className="mt-2 break-all text-sm text-muted-foreground">{item.originalName}</p><p className="mt-1 text-xs text-muted-foreground">{recordingSize(item.byteSize)}</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => void copyLinks()}>자료 링크 복사</Button><Button variant="outline" size="sm" asChild><a href={`/api/meetings/${item.id}/file?download=1`}><Download /> 다운로드</a></Button></div></div>
          {copyState && <p role="status" className="text-xs text-muted-foreground">{copyState}</p>}
          {!player ? <Button onClick={() => setPlayer(true)}><Play /> 녹음 재생</Button> : <audio ref={audioRef} controls autoPlay preload="none" className="w-full" src={`/api/meetings/${item.id}/file`} onLoadedMetadata={() => { if (audioRef.current) audioRef.current.playbackRate = rate; }} onError={() => setPlayError(true)} aria-label={`${item.title} 녹음`} />}
          {player && !playError && <div className="flex flex-wrap items-center gap-2"><Button variant="outline" size="sm" aria-label="10초 뒤로" onClick={() => seek(-10)}>−10초</Button><Button variant="outline" size="sm" aria-label="10초 앞으로" onClick={() => seek(10)}>+10초</Button><label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">재생 속도<select aria-label="재생 속도" value={rate} onChange={event => { const next = Number(event.target.value); setRate(next); if (audioRef.current) audioRef.current.playbackRate = next; }} className="h-8 rounded-md border bg-background px-2 text-foreground">{[0.75, 1, 1.25, 1.5, 2].map(value => <option key={value} value={value}>{value}배</option>)}</select></label></div>}
          {playError && <p role="status" className="text-sm text-muted-foreground">이 브라우저에서 재생하지 못했습니다. 원본을 다운로드해 확인하세요.</p>}
        </section>
        <section className="space-y-4 rounded-xl border p-5" aria-labelledby="meeting-transcript"><h2 id="meeting-transcript" className="text-base font-semibold">전사문</h2>{transcriptOpen ? <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">전사문 화면을 여는 중입니다.</p>}><MeetingTranscript id={id} title={item.title} date={item.meetingDate} initialVersion={initialVersion} initialSegment={initialSegment} /></Suspense> : <div className="space-y-3"><p className="text-sm leading-6 text-muted-foreground">보관된 전사문을 열거나 외부 TXT 파일을 가져올 수 있습니다.</p><Button variant="outline" size="sm" onClick={() => setTranscriptOpen(true)}>전사문 열기</Button></div>}</section>
        <section className="rounded-xl border border-dashed p-5"><div className="flex items-center justify-between gap-3"><h2 className="text-sm font-medium">AI 분석</h2><span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">준비 중</span></div><p className="mt-3 text-sm leading-6 text-muted-foreground">이 회의의 분석 결과는 추후 이곳에 모아둘 예정입니다.</p></section>
      </>}
  </article>;
}
