import { lazy, Suspense, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Loader2, Mic, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { meetingRequest, meetingQueryOptions } from "@/lib/meetings-api";
import { meetingPageNumber, recordingSize, visibleMeetingPages, type MeetingPage } from "@shared/meetings";

const MeetingUploadDialog = lazy(() => import("@/components/meetings/MeetingUploadDialog"));
const ArchiveExportDialog = lazy(() => import("@/components/meetings/ArchiveExportDialog"));
const pageHref = (page: number) => page === 1 ? "/meetings" : `/meetings/page/${page}`;
const uploadDate = (value: string) => new Intl.DateTimeFormat("ko-KR", { month: "2-digit", day: "2-digit", year: "numeric", timeZone: "Asia/Seoul" }).format(new Date(value));

export default function Meetings() {
  const params = useParams<{ page?: string }>();
  const requestedPage = meetingPageNumber(params.page);
  const [, navigate] = useLocation();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploaded, setUploaded] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const query = useQuery({
    queryKey: ["meetings", "list", requestedPage],
    queryFn: ({ signal }) => meetingRequest<MeetingPage>(`?page=${requestedPage}`, { signal }),
    ...meetingQueryOptions,
  });
  const data = query.data;
  const openUpload = () => setUploadOpen(true);
  return <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8" data-testid="meetings-list-page">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-xl font-semibold tracking-tight">회의 기록</h1><p className="mt-1.5 text-sm text-muted-foreground">함께 나눈 대화와 녹음을 모아둡니다.</p></div>
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setExportOpen(true)}>AI 자료 받기</Button><Button onClick={openUpload} disabled={data?.uploadEnabled === false} data-testid="meeting-upload"><Plus /> 녹음 업로드</Button></div>
    </header>
    <section className="overflow-hidden rounded-xl border bg-card" aria-label="회의 목록" aria-busy={query.isFetching}>
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3 text-xs text-muted-foreground md:px-5">
        <span>{data ? `전체 ${data.total.toLocaleString()}개` : "회의 목록"}</span><span>최신 업로드순 · 페이지당 15개</span>
      </div>
      {query.isPending ? <div role="status" className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" /> 목록을 불러오는 중입니다.</div>
        : query.isError ? <div role="alert" className="space-y-4 p-8 text-center"><p className="text-sm text-muted-foreground">{query.error.message}</p><Button variant="outline" onClick={() => query.refetch()}><RefreshCw /> 다시 불러오기</Button></div>
        : data && data.total === 0 ? <div className="space-y-3 px-6 py-20 text-center"><Mic className="mx-auto h-8 w-8 text-muted-foreground/50" /><h2 className="text-base font-medium">아직 회의 기록이 없습니다.</h2><p className="text-sm text-muted-foreground">첫 녹음파일을 올려 회의 기록을 시작하세요.</p><Button variant="outline" className="mt-2" onClick={openUpload} disabled={!data.uploadEnabled}><Plus /> 녹음 업로드</Button></div>
        : data && <ol className="divide-y" data-testid="meeting-rows">{data.items.map(item => <li key={item.id}>
          <Link href={`/meetings/${item.id}/from/${data.page}`} className="group flex items-center gap-3 px-4 py-4 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:gap-4 md:px-5" data-testid="meeting-row">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><Mic size={18} /></span>
            <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-medium group-hover:text-primary">{item.title}</h2><div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground"><span>{item.meetingDate ? `회의 ${item.meetingDate}` : "회의 날짜 미지정"}</span><span>{recordingSize(item.byteSize)}</span><span className="hidden sm:inline">업로드 {uploadDate(item.uploadedAt)}</span></div></div>
            <ChevronRight size={16} className="shrink-0 text-muted-foreground" />
          </Link>
        </li>)}</ol>}
    </section>
    {data && !query.isError && data.total > 0 && <nav className="flex flex-wrap items-center justify-center gap-1.5" aria-label="회의 목록 페이지">
      {data.page > 1 ? <Link href={pageHref(data.page - 1)} className="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-sm hover:bg-muted" aria-label="이전 페이지"><ChevronLeft size={14} /> 이전</Link> : <Button variant="outline" size="sm" disabled aria-label="이전 페이지"><ChevronLeft /> 이전</Button>}
      {visibleMeetingPages(data.page, data.totalPages).map((page, index) => page === "gap" ? <span key={`gap-${index}`} className="px-1 text-muted-foreground" aria-hidden="true">…</span> : <Link key={page} href={pageHref(page)} aria-label={`${page}페이지`} aria-current={page === data.page ? "page" : undefined} className={`inline-flex h-9 min-w-9 items-center justify-center rounded-md border px-2 text-sm ${page === data.page ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{page}</Link>)}
      {data.page < data.totalPages ? <Link href={pageHref(data.page + 1)} className="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-sm hover:bg-muted" aria-label="다음 페이지">다음 <ChevronRight size={14} /></Link> : <Button variant="outline" size="sm" disabled aria-label="다음 페이지">다음 <ChevronRight /></Button>}
    </nav>}
    {data?.uploadEnabled === false && <p role="status" className="text-center text-sm text-muted-foreground">녹음파일 저장소를 연결한 뒤 업로드할 수 있습니다.</p>}
    {exportOpen && <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">내보내기 창을 여는 중입니다.</p>}><ArchiveExportDialog onClose={() => setExportOpen(false)} /></Suspense>}
    {uploadOpen && <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">업로드 창을 여는 중입니다.</p>}><MeetingUploadDialog onClose={() => { setUploadOpen(false); if (uploaded && requestedPage !== 1) navigate("/meetings"); }} onUploaded={() => { setUploaded(true); void query.refetch(); }} /></Suspense>}
  </div>;
}
