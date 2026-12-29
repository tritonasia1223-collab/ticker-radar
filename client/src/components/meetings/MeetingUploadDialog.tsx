import { useEffect, useState } from "react";
import { Check, FileAudio, Loader2, Plus, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { meetingPost, uploadLocalRecording } from "@/lib/meetings-api";
import { RECORDING_ACCEPT, recordingSize, recordingType, titleFromRecording, type UploadTicket } from "@shared/meetings";
import { meetingUploadSchema } from "@shared/meeting-upload";

type Job = { id: string; file: File; title: string; date: string; state: "waiting" | "uploading" | "done" | "failed"; attempted: boolean; progress: number; error: string };
export default function MeetingUploadDialog({ onClose, onUploaded }: { onClose: () => void; onUploaded: () => void }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState(false);
  const patch = (id: string, changes: Partial<Job>) => setJobs(rows => rows.map(row => row.id === id ? { ...row, ...changes } : row));
  const unfinished = jobs.some(row => row.state !== "done");
  useEffect(() => {
    if (!busy) return;
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    // Keep the upload form and selected files mounted while a batch is running.
    const navigation = (event: MouseEvent) => {
      if ((event.target as Element).closest?.('a[href*="#/"]')) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", navigation, true);
    return () => { window.removeEventListener("beforeunload", unload); document.removeEventListener("click", navigation, true); };
  }, [busy]);
  const close = () => { if (!busy && (!unfinished || window.confirm("아직 올리지 않은 파일이 있습니다. 업로드 창을 닫을까요?"))) onClose(); };
  async function start() {
    if (busy) return;
    setBusy(true);
    let uploaded = false;
    try {
      for (const job of jobs.filter(row => row.state !== "done")) {
        patch(job.id, { state: "uploading", error: "", progress: 0 });
        try {
          const input = meetingUploadSchema.parse({ id: job.id, title: job.title, meetingDate: job.date || null, originalName: job.file.name, byteSize: job.file.size });
          const ticket = await meetingPost<UploadTicket>("/uploads", input);
          patch(job.id, { attempted: true });
          let complete = false;
          if (job.attempted) {
            // The previous attempt might have saved the file but lost its response.
            try { await meetingPost(`/${job.id}/complete`); complete = true; } catch { /* File needs (re)upload. */ }
          }
          if (!complete) {
            const progress = (value: number) => patch(job.id, { progress: Math.min(99, Math.round(value)) });
            try {
              if (ticket.mode === "blob") {
                const { upload } = await import("@vercel/blob/client");
                await upload(ticket.objectPath, job.file, { access: "private", handleUploadUrl: "/api/meetings/blob-upload", clientPayload: JSON.stringify({ id: job.id }), contentType: recordingType(job.file.name), multipart: true, onUploadProgress: event => progress(event.percentage) });
              } else await uploadLocalRecording(job.id, job.file, recordingType(job.file.name)!, progress);
            } catch (error) {
              try { await meetingPost(`/${job.id}/complete`); complete = true; } catch { throw error; }
            }
            if (!complete) await meetingPost(`/${job.id}/complete`);
          }
          patch(job.id, { state: "done", progress: 100 });
          uploaded = true;
        } catch (error: any) {
          patch(job.id, { state: "failed", error: error?.issues?.[0]?.message || error?.message || "업로드하지 못했습니다. 다시 시도하세요." });
        }
      }
    } finally { setBusy(false); if (uploaded) onUploaded(); }
  }
  return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto" onEscapeKeyDown={event => { if (busy) event.preventDefault(); }} onPointerDownOutside={event => event.preventDefault()}>
    <DialogHeader><DialogTitle>녹음 업로드</DialogTitle><DialogDescription>녹음 원본을 보관합니다. 여러 파일을 한 번에 선택할 수 있습니다.</DialogDescription></DialogHeader>
    <label className={`flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed px-5 py-7 text-center transition-colors hover:bg-muted/50 ${busy ? "pointer-events-none opacity-50" : ""}`}>
      <Plus size={22} className="text-muted-foreground" /><span className="text-sm font-medium">녹음파일 선택</span><span className="text-xs text-muted-foreground">MP3, M4A, WAV, OGG, FLAC, WEBM, AAC · 파일당 최대 1GB</span>
      <input type="file" multiple accept={RECORDING_ACCEPT} className="sr-only" disabled={busy} aria-label="녹음파일 선택" onChange={event => {
        const files = Array.from(event.target.files ?? []);
        setJobs(rows => [...rows, ...files.map(file => ({ id: crypto.randomUUID(), file, title: titleFromRecording(file.name), date: "", state: "waiting" as const, attempted: false, progress: 0, error: "" }))]);
        event.target.value = "";
      }} />
    </label>
    {jobs.length > 0 && <ul className="space-y-3">{jobs.map(job => <li key={job.id} className="space-y-3 rounded-lg border p-3">
      <div className="flex items-start gap-2"><FileAudio size={16} className="mt-0.5 shrink-0 text-muted-foreground" /><div className="min-w-0 flex-1"><p className="break-all text-xs font-medium">{job.file.name}</p><p className="mt-1 text-xs text-muted-foreground">{recordingSize(job.file.size)}</p></div>{job.state === "done" ? <Check size={17} className="text-emerald-600" aria-label="업로드 완료" /> : <button type="button" disabled={busy || job.attempted} onClick={() => setJobs(rows => rows.filter(row => row.id !== job.id))} aria-label={`${job.file.name} 선택 취소`} className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-40"><Trash2 size={14} /></button>}</div>
      <div className="grid gap-3 sm:grid-cols-[1fr_150px]"><label className="space-y-1 text-xs text-muted-foreground"><span>회의 제목</span><input aria-label={`${job.file.name} 회의 제목`} value={job.title} onChange={event => patch(job.id, { title: event.target.value })} disabled={busy || job.attempted} maxLength={200} className="h-9 w-full rounded-md border bg-background px-2 text-sm text-foreground disabled:opacity-70" /></label><label className="space-y-1 text-xs text-muted-foreground"><span>회의 날짜 (선택)</span><input type="date" aria-label={`${job.file.name} 회의 날짜`} value={job.date} onChange={event => patch(job.id, { date: event.target.value })} disabled={busy || job.attempted} className="h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm text-foreground disabled:opacity-70" /></label></div>
      {job.state === "uploading" && <div role="status" className="space-y-1"><div className="flex justify-between text-xs text-muted-foreground"><span>{job.progress >= 99 ? "저장 확인 중" : "업로드 중"}</span><span>{job.progress}%</span></div><progress className="h-1.5 w-full accent-primary" max={100} value={job.progress} aria-label={`${job.file.name} 업로드 진행률`} /></div>}
      {job.state === "done" && <p role="status" className="text-xs text-emerald-600">업로드 완료</p>}{job.error && <p role="alert" className="text-xs leading-5 text-destructive">{job.error}</p>}
    </li>)}</ul>}
    <div className="flex items-center justify-between gap-3"><p className="text-xs text-muted-foreground">{busy ? "업로드가 끝날 때까지 이 창을 열어두세요." : jobs.length ? `${jobs.filter(job => job.state === "done").length} / ${jobs.length}개 완료` : "선택한 파일이 없습니다."}</p><Button disabled={busy || !unfinished} onClick={() => void start()}>{busy ? <Loader2 className="animate-spin" /> : <Upload />}{busy ? "업로드 중" : jobs.some(job => job.state === "failed") ? "실패한 파일 다시 올리기" : "업로드"}</Button></div>
  </DialogContent></Dialog>;
}
